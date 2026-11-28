import Link from "next/link";
import { requireWorkspace } from "@/lib/auth";
import { logoutAction } from "../actions";
import { Logo } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ws = await requireWorkspace();
  return (
    <div>
      <header className="border-b-[3px] border-ink bg-paper/90 backdrop-blur sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-5 py-3 flex flex-wrap items-center gap-3 justify-between">
          <div className="flex items-center gap-5">
            <Logo href="/dashboard" />
            <nav className="flex items-center gap-2">
              <Link className="chip" href="/dashboard">Invoices</Link>
              <Link className="chip" href="/dashboard/new">+ New</Link>
              <Link className="chip bg-pista" href="/dashboard/connect">🔌 Connect Claude</Link>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden sm:block text-sm font-bold">{ws.name}</span>
            <form action={logoutAction}>
              <button className="btn btn-sm btn-paper">Log out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-5 py-9">{children}</main>
    </div>
  );
}
