"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Activity, Archive, ArchiveRestore, HardDrive, LoaderCircle, RefreshCw, RotateCcw, Search, Trash2, Upload, Users, Wifi } from "lucide-react";
import { api, errorMessage } from "@/lib/client";
import { UsersTable } from "../users/users-table";

type Overview = {
  storage: { ok: boolean; message: string | null; totalBytes?: number; freeBytes?: number; percentUsed?: number };
  users: { total: number; byRole: Record<string, number> };
  pendingUsers: { id: number; displayName: string; email: string | null; username: string; createdAt: string }[];
  media: { count: number; bytes: number; trashed: number; videos: number; analysed: number };
  jobs: Record<string, number>;
  failedJobs: { id: number; jobType: string; errorMessage: string | null; attempts: number; media: { id: string; title: string } }[];
  lastBackup: { createdAt: string; filename: string } | null;
  sessions: { lastSeenAt: string; createdAt: string; ipAddress: string | null; device: string; user: { username: string; displayName: string; role: string } }[];
  wifi: { guestEnabled: boolean; links: { url: string; kind: string }[] };
};
type Upload = {
  id: string; title: string; originalFilename: string; mediaType: string; fileSize: number; duration: number | null; category: string | null;
  processingStatus: string; createdAt: string; deletedAt: string | null; thumbnailUrl: string | null; analysed: boolean;
  uploadedBy: { id: number; username: string; displayName: string } | null; folder: { name: string } | null;
};
type UploadPage = { total: number; page: number; pageSize: number; items: Upload[]; uploaders: { id: number; username: string; displayName: string }[] };

const TABS = [
  { key: "overview", label: "Overview", icon: Activity },
  { key: "uploads", label: "All uploads", icon: Upload },
  { key: "trash", label: "Trash", icon: Archive },
  { key: "people", label: "People & access", icon: Users },
] as const;
type Tab = (typeof TABS)[number]["key"];

export function bytes(value: number | undefined | null) {
  if (value == null) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let n = value, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${units[i]}`;
}
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<string, string> = { ready: "bg-emerald-50 text-emerald-800", processing: "bg-blue-50 text-blue-800", pending: "bg-slate-100 text-slate-700", failed: "bg-red-50 text-red-800" };

export function AdminPanel({ currentUserId, allowedDomains }: { currentUserId: number; allowedDomains: string[] }) {
  const [tab, setTab] = useState<Tab>("overview");
  useEffect(() => {
    const saved = new URLSearchParams(window.location.search).get("tab");
    if (TABS.some((t) => t.key === saved)) setTab(saved as Tab);
  }, []);
  function choose(next: Tab) {
    setTab(next);
    window.history.replaceState(null, "", `?tab=${next}`);
  }
  return (
    <div>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map((item) => (
          <button key={item.key} type="button" onClick={() => choose(item.key)}
            className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium ${tab === item.key ? "border-[#182230] text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            <item.icon size={15} />{item.label}
          </button>
        ))}
      </div>
      {tab === "overview" && <OverviewTab onOpen={choose} />}
      {tab === "uploads" && <UploadsTab trash={false} />}
      {tab === "trash" && <UploadsTab trash />}
      {tab === "people" && <UsersTable currentUserId={currentUserId} allowedDomains={allowedDomains} />}
    </div>
  );
}

function OverviewTab({ onOpen }: { onOpen: (tab: Tab) => void }) {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try { setData(await api<Overview>("/api/admin/overview")); setError(""); }
    catch (cause) { setError(errorMessage(cause, "Could not load the overview")); }
  }, []);
  useEffect(() => { void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 15_000); return () => clearInterval(timer); }, [load]);

  async function toggleWifi() {
    if (!data) return;
    setBusy("wifi");
    try { await api("/api/settings/lan-access", { method: "POST", json: { enabled: !data.wifi.guestEnabled } }); await load(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(""); }
  }
  async function approve(id: number) {
    setBusy(`user${id}`);
    try { await api(`/api/users/${id}`, { method: "PATCH", json: { approved: true } }); await load(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(""); }
  }
  async function retry(id: number) {
    setBusy(`job${id}`);
    try { await api(`/api/jobs/${id}/retry`, { method: "POST" }); await load(); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(""); }
  }

  if (!data) return <p className="text-sm text-slate-500">{error || <span className="inline-flex items-center gap-2"><LoaderCircle size={15} className="animate-spin" />Loading…</span>}</p>;
  const queued = (data.jobs.queued ?? 0) + (data.jobs.running ?? 0);
  const cards = [
    { label: "People", value: String(data.users.total), sub: Object.entries(data.users.byRole).map(([role, n]) => `${n} ${role}${n === 1 ? "" : "s"}`).join(" · "), icon: Users, tab: "people" as Tab },
    { label: "Clips in library", value: String(data.media.count), sub: `${bytes(data.media.bytes)} · ${data.media.trashed} in trash`, icon: Upload, tab: "uploads" as Tab },
    { label: "AI analysed", value: `${data.media.analysed}/${data.media.videos}`, sub: queued ? `${queued} job(s) running or queued` : "Nothing waiting", icon: RefreshCw },
    { label: "SSD free", value: bytes(data.storage.freeBytes), sub: data.storage.ok ? `${data.storage.percentUsed ?? "—"}% used of ${bytes(data.storage.totalBytes)}` : data.storage.message ?? "Drive not available", icon: HardDrive, warn: !data.storage.ok || (data.storage.percentUsed ?? 0) > 90 },
  ];

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {data.pendingUsers.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <h2 className="text-sm font-semibold text-amber-900">{data.pendingUsers.length} {data.pendingUsers.length === 1 ? "person is" : "people are"} waiting for approval</h2>
          <p className="mt-0.5 text-xs text-amber-800">They created an account. Approve them and they can sign in right away as viewers (you can change the role under People & access).</p>
          <ul className="mt-3 divide-y divide-amber-200/70">
            {data.pendingUsers.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span><b className="font-medium">{person.displayName || person.username}</b> <span className="text-slate-600">{person.email}</span> <span className="text-xs text-slate-500">· signed up {when(person.createdAt)}</span></span>
                <button type="button" disabled={busy === `user${person.id}`} onClick={() => void approve(person.id)} style={{ color: "#fff" }} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium disabled:opacity-50">Approve</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <button key={card.label} type="button" disabled={!card.tab} onClick={() => card.tab && onOpen(card.tab)}
            className={`rounded-2xl border bg-white p-5 text-left ${card.warn ? "border-amber-300" : "border-slate-200"} ${card.tab ? "hover:border-slate-300" : "cursor-default"}`}>
            <span className="flex items-center justify-between text-xs font-medium text-slate-500">{card.label}<card.icon size={16} /></span>
            <b className="mt-2 block text-2xl font-semibold tracking-tight">{card.value}</b>
            <span className="mt-1 block text-xs text-slate-500">{card.sub}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold"><Wifi size={15} />Office Wi-Fi access</h2>
              <p className="mt-1 text-xs leading-5 text-slate-600">{data.wifi.guestEnabled ? "On: anyone on the office Wi-Fi can browse and download without signing in (view only). Signing in still works for everyone." : "Off: everyone must sign in, even on the office Wi-Fi."}</p>
            </div>
            <button type="button" role="switch" aria-checked={data.wifi.guestEnabled} disabled={busy === "wifi"} onClick={() => void toggleWifi()}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${data.wifi.guestEnabled ? "bg-emerald-600" : "bg-slate-300"} disabled:opacity-50`}>
              <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${data.wifi.guestEnabled ? "left-[22px]" : "left-0.5"}`} />
              <span className="sr-only">Office Wi-Fi access</span>
            </button>
          </div>
          <p className="mt-4 text-xs font-medium text-slate-500">Team link{data.wifi.links.length > 1 ? "s" : ""}</p>
          <ul className="mt-1 space-y-1">{data.wifi.links.map((link) => <li key={link.url} className="font-mono text-sm">{link.url}</li>)}</ul>
          <Link href="/share" className="mt-3 inline-block text-xs font-medium text-slate-700 underline">Share / invite page</Link>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold">Signed in now ({data.sessions.length})</h2>
          <ul className="mt-3 max-h-[220px] divide-y divide-slate-100 overflow-y-auto text-xs">
            {data.sessions.map((session, index) => (
              <li key={index} className="flex items-center justify-between gap-3 py-2">
                <span><b className="font-medium text-slate-800">{session.user.displayName || session.user.username}</b> <span className="capitalize text-slate-500">· {session.user.role}</span><br /><span className="text-slate-500">{session.device}{session.ipAddress ? ` · ${session.ipAddress.replace(/^::ffff:/, "")}` : ""}</span></span>
                <span className="shrink-0 text-slate-400">active {when(session.lastSeenAt)}</span>
              </li>
            ))}
            {data.sessions.length === 0 && <li className="py-2 text-slate-500">Nobody is signed in.</li>}
          </ul>
          <p className="mt-2 text-[11px] text-slate-400">Wi-Fi guests who browse without signing in are not listed.</p>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold">Processing</h2>
          <dl className="mt-3 grid grid-cols-4 gap-3 text-xs">
            {["queued", "running", "completed", "failed"].map((status) => <div key={status}><dt className="capitalize text-slate-500">{status}</dt><dd className={`mt-0.5 text-lg font-semibold ${status === "failed" && data.jobs.failed ? "text-red-700" : ""}`}>{data.jobs[status] ?? 0}</dd></div>)}
          </dl>
          {data.failedJobs.length > 0 && (
            <ul className="mt-4 divide-y divide-slate-100 text-xs">
              {data.failedJobs.map((job) => (
                <li key={job.id} className="flex items-start justify-between gap-3 py-2">
                  <span className="min-w-0"><Link href={`/library?media=${job.media.id}`} className="font-medium text-slate-800 hover:underline">{job.media.title}</Link> <span className="text-slate-500">· {job.jobType}</span><br /><span className="text-red-700">{job.errorMessage?.slice(0, 160)}</span></span>
                  <button type="button" disabled={busy === `job${job.id}`} onClick={() => void retry(job.id)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 font-medium text-slate-700"><RotateCcw size={12} />Retry</button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold">Backups</h2>
          <p className="mt-2 text-xs text-slate-600">{data.lastBackup ? <>Last database backup: <b className="font-medium text-slate-800">{when(data.lastBackup.createdAt)}</b> ({data.lastBackup.filename})</> : "No backup yet."}</p>
          <p className="mt-1 text-xs text-slate-500">A database backup runs automatically every day. Original footage is never changed or deleted by the app.</p>
          <Link href="/storage" className="mt-3 inline-block text-xs font-medium text-slate-700 underline">Storage & backups page</Link>
        </section>
      </div>
    </div>
  );
}

function UploadsTab({ trash }: { trash: boolean }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [uploader, setUploader] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<UploadPage | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), ...(trash ? { trash: "1" } : {}), ...(query ? { q: query } : {}), ...(status ? { status } : {}), ...(uploader ? { uploader } : {}) });
    try { setData(await api<UploadPage>(`/api/admin/uploads?${params}`)); setError(""); }
    catch (cause) { setError(errorMessage(cause, "Could not load uploads")); }
  }, [page, trash, query, status, uploader]);
  useEffect(() => { const timer = setTimeout(() => void load(), 250); return () => clearTimeout(timer); }, [load]);

  async function act(item: Upload) {
    if (!trash && !window.confirm(`Move “${item.title}” to the trash?\n\nIt disappears from the library for everyone. The file stays on the SSD and you can restore it from the Trash tab.`)) return;
    setBusy(item.id);
    try {
      await api(trash ? `/api/media/${item.id}/restore` : `/api/media/${item.id}`, { method: trash ? "POST" : "DELETE" });
      await load();
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(""); }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Search name, file or category" aria-label="Search uploads" className="w-64 rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-slate-400" />
        </label>
        <select value={uploader} onChange={(e) => { setUploader(e.target.value); setPage(1); }} aria-label="Uploaded by" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
          <option value="">Everyone</option>
          {data?.uploaders.map((user) => <option key={user.id} value={user.id}>{user.displayName || user.username}</option>)}
        </select>
        {!trash && (
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status" className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
            <option value="">Any status</option><option value="ready">Ready</option><option value="processing">Processing</option><option value="pending">Waiting</option><option value="failed">Failed</option>
          </select>
        )}
        <span className="ml-auto text-xs text-slate-500">{data ? `${data.total} ${trash ? "in trash" : "upload(s)"}` : ""}</span>
      </div>
      {trash && <p className="text-xs text-slate-500">Clips in the trash are hidden from everyone. Their files are still on the SSD; Restore brings them back exactly as they were.</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="border-b border-slate-100 text-xs text-slate-500">
            <tr><th className="px-4 py-3 font-medium">Clip</th><th className="px-3 py-3 font-medium">Uploaded by</th><th className="px-3 py-3 font-medium">{trash ? "Deleted" : "Uploaded"}</th><th className="px-3 py-3 font-medium">Size</th><th className="px-3 py-3 font-medium">Status</th><th className="px-4 py-3" /></tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {data?.items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <span className="h-10 w-16 shrink-0 overflow-hidden rounded-md bg-slate-100">{item.thumbnailUrl && <img src={item.thumbnailUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}</span>
                    <span className="min-w-0">
                      {trash ? <b className="block truncate font-medium">{item.title}</b> : <Link href={`/library?media=${item.id}`} className="block truncate font-medium hover:underline">{item.title}</Link>}
                      <span className="block truncate text-xs text-slate-500">{item.originalFilename}{item.category ? ` · ${item.category}` : ""}{item.folder ? ` · ${item.folder.name}` : ""}</span>
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-xs">{item.uploadedBy ? item.uploadedBy.displayName || item.uploadedBy.username : "—"}</td>
                <td className="px-3 py-2.5 text-xs text-slate-600">{when(trash && item.deletedAt ? item.deletedAt : item.createdAt)}</td>
                <td className="px-3 py-2.5 text-xs text-slate-600">{bytes(item.fileSize)}</td>
                <td className="px-3 py-2.5 text-xs"><span className={`rounded-md px-1.5 py-0.5 capitalize ${STATUS[item.processingStatus] ?? STATUS.pending}`}>{item.processingStatus}</span>{item.mediaType === "video" && <span className="ml-1 text-slate-400">{item.analysed ? "· AI ✓" : "· no AI yet"}</span>}</td>
                <td className="px-4 py-2.5 text-right">
                  <button type="button" disabled={busy === item.id} onClick={() => void act(item)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${trash ? "border-slate-200 text-slate-700" : "border-red-200 text-red-700 hover:bg-red-50"}`}>
                    {trash ? <><ArchiveRestore size={13} />Restore</> : <><Trash2 size={13} />Trash</>}
                  </button>
                </td>
              </tr>
            ))}
            {data && data.items.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">{trash ? "The trash is empty." : "No uploads match."}</td></tr>}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Previous</button>
          <span className="text-slate-500">Page {page} of {pages}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}
