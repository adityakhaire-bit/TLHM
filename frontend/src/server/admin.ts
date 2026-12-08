import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";
import { lanGuestEnabled, shareLinks } from "./lan-access";
import { checkStorage, diskUsage } from "./storage";

/** Everything the admin panel's overview shows, in one call. */
export async function adminOverview(requestHost: string | null) {
  const storage = await checkStorage();
  const [disk, users, roles, media, trashed, jobs, failedJobs, analysed, lastBackup, sessions, guest] = await Promise.all([
    storage.ok ? diskUsage(storage.root).catch(() => null) : Promise.resolve(null),
    prisma.user.count(),
    prisma.user.groupBy({ by: ["role"], where: { isActive: true }, _count: { _all: true } }),
    prisma.mediaFile.aggregate({ where: { deletedAt: null }, _count: { _all: true }, _sum: { fileSize: true } }),
    prisma.mediaFile.count({ where: { deletedAt: { not: null } } }),
    prisma.processingJob.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.processingJob.findMany({
      where: { status: "failed" }, orderBy: { id: "desc" }, take: 20,
      select: { id: true, jobType: true, errorMessage: true, attempts: true, media: { select: { id: true, title: true } } },
    }),
    prisma.mediaAnalysis.count({ where: { media: { deletedAt: null } } }),
    prisma.backup.findFirst({ where: { status: "succeeded" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, filename: true } }).catch(() => null),
    prisma.session.findMany({
      where: { expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, take: 30,
      select: { lastSeenAt: true, createdAt: true, ipAddress: true, userAgent: true, user: { select: { username: true, displayName: true, role: true } } },
    }),
    lanGuestEnabled(),
  ]);
  const [videos, pendingUsers] = await Promise.all([
    prisma.mediaFile.count({ where: { deletedAt: null, mediaType: "video" } }),
    prisma.user.findMany({ where: { approvedAt: null, isActive: true }, orderBy: { createdAt: "asc" }, select: { id: true, displayName: true, email: true, username: true, createdAt: true } }),
  ]);
  return {
    storage: { ok: storage.ok, message: storage.ok ? null : storage.message, ...(disk ?? {}) },
    pendingUsers,
    users: { total: users, byRole: Object.fromEntries(roles.map((row) => [row.role, row._count._all])) },
    media: { count: media._count._all, bytes: Number(media._sum.fileSize ?? 0), trashed, videos, analysed },
    jobs: Object.fromEntries(jobs.map((row) => [row.status, row._count._all])),
    failedJobs,
    lastBackup,
    sessions: sessions.map((session) => ({ ...session, device: device(session.userAgent) })),
    wifi: { guestEnabled: guest, links: shareLinks(requestHost) },
  };
}

function device(agent: string | null) {
  if (!agent) return "Unknown";
  const os = /iPhone|iPad/.test(agent) ? "iPhone/iPad" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Mac OS X/.test(agent) ? "Mac" : "Other";
  const browser = /Edg\//.test(agent) ? "Edge" : /Chrome\//.test(agent) ? "Chrome" : /Firefox\//.test(agent) ? "Firefox" : /Safari\//.test(agent) ? "Safari" : "";
  return [browser, os].filter(Boolean).join(" on ");
}

export type UploadFilter = { q?: string; status?: string; uploader?: number; trash?: boolean; page?: number };

/** Every upload (or the trash) for the admin panel, newest first, 50 per page. */
export async function adminUploads(filter: UploadFilter) {
  const pageSize = 50;
  const page = Math.max(1, Math.min(filter.page ?? 1, 10_000));
  const words = (filter.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const where: Prisma.MediaFileWhereInput = {
    deletedAt: filter.trash ? { not: null } : null,
    ...(filter.status ? { processingStatus: filter.status as Prisma.MediaFileWhereInput["processingStatus"] } : {}),
    ...(filter.uploader ? { uploadedById: filter.uploader } : {}),
    AND: words.map((word) => ({ OR: [{ title: { contains: word } }, { originalFilename: { contains: word } }, { category: { contains: word } }] })),
  };
  const [total, rows, uploaders] = await Promise.all([
    prisma.mediaFile.count({ where }),
    prisma.mediaFile.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, title: true, originalFilename: true, mediaType: true, fileSize: true, duration: true, category: true,
        processingStatus: true, createdAt: true, deletedAt: true, thumbnailPath: true,
        uploadedBy: { select: { id: true, username: true, displayName: true } },
        folder: { select: { name: true } },
        analysis: { select: { id: true } },
      },
    }),
    prisma.user.findMany({ where: { uploads: { some: {} } }, select: { id: true, username: true, displayName: true }, orderBy: { username: "asc" } }),
  ]);
  return {
    total, page, pageSize, uploaders,
    items: rows.map(({ fileSize, thumbnailPath, analysis, ...row }) => ({
      ...row, fileSize: Number(fileSize), analysed: Boolean(analysis), thumbnailUrl: thumbnailPath && !row.deletedAt ? `/api/media/${row.id}/thumbnail` : null,
    })),
  };
}
