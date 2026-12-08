import { ShieldCheck } from "lucide-react";
import { AppShell, PageHeading } from "@/components/app-shell";
import { requirePageUser } from "@/server/auth";
import { allowedDomains } from "@/server/google-auth";
import { AdminPanel } from "./admin-panel";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requirePageUser();
  return (
    <AppShell user={user} active="admin" crumb="Admin panel">
      <div className="mx-auto max-w-[1400px] px-4 py-9 md:px-10">
        <PageHeading icon={ShieldCheck} title="Admin panel" subtitle="Control uploads, people, processing, storage and office Wi-Fi access in one place." />
        {user.role === "admin"
          ? <AdminPanel currentUserId={user.id} allowedDomains={allowedDomains()} />
          : <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Only administrators can open the admin panel. {user.guest ? "Sign in with an admin account." : ""}</p>}
      </div>
    </AppShell>
  );
}
