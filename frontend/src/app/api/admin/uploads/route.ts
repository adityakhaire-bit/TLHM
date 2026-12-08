import { adminUploads } from "@/server/admin";
import { requireUser } from "@/server/auth";
import { ok, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = ["pending", "processing", "ready", "failed"];

/** All uploads (or the trash) with uploader and status. Admins only. */
export const GET = route(async (request) => {
  await requireUser(request, "admin");
  const params = new URL(request.url).searchParams;
  const status = params.get("status") ?? "";
  const uploader = Number(params.get("uploader"));
  return ok(await adminUploads({
    q: (params.get("q") ?? "").slice(0, 200),
    status: STATUSES.includes(status) ? status : undefined,
    uploader: Number.isInteger(uploader) && uploader > 0 ? uploader : undefined,
    trash: params.get("trash") === "1",
    page: Number(params.get("page")) || 1,
  }));
});
