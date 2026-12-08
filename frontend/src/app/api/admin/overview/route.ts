import { adminOverview } from "@/server/admin";
import { requireUser } from "@/server/auth";
import { ok, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin panel overview: users, sessions, library, jobs, storage, backups, Wi-Fi access. Admins only. */
export const GET = route(async (request) => {
  await requireUser(request, "admin");
  return ok(await adminOverview(request.headers.get("host")));
});
