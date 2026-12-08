import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { ApiError, ok, parseUuid, route } from "@/server/http";

export const runtime = "nodejs";

/** Brings a clip back from the trash (deleting only ever hides it; the files stay on the SSD). Admins only. */
export const POST = route<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  await requireUser(request, "admin");
  const id = parseUuid((await params).id);
  const media = await prisma.mediaFile.findUnique({ where: { id }, select: { deletedAt: true } });
  if (!media) throw new ApiError(404, "Media not found", "not_found");
  if (!media.deletedAt) throw new ApiError(409, "This clip is not in the trash", "not_deleted");
  await prisma.mediaFile.update({ where: { id }, data: { deletedAt: null } });
  return ok({ restored: true });
});
