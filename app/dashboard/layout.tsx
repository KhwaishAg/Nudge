import Link from "next/link";
import { isDemoEmail, requireWorkspace } from "@/lib/auth";
import { leaveDemoAction, logoutAction } from "../actions";
import { Logo } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ws = await requireWorkspace();
  const demo = isDemoEmail(ws.email);
  return (
    <div>
      {demo && (
        <div className="bg-haldi border-b-[3px] border-ink px-5 py-2 text-sm font-bold">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              🎭 You&apos;re in the shared demo workspace. Sample data, and reminder emails are simulated here (nothing is
              really sent). Want real emails? Make your own workspace.
            </span>
            <form action={leaveDemoAction}>
              <button className="btn btn-sm btn-ink">Sign up for real →</button>
            </form>
          </div>
        </div>
      )}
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
