import Link from "next/link";
import { redirect } from "next/navigation";
import { currentWorkspace } from "@/lib/auth";
import { demoLoginAction, loginAction } from "../actions";
import { Flash, Logo } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentWorkspace()) redirect("/dashboard");
  const { error } = await searchParams;
  return (
    <main className="min-h-screen grid place-items-center px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <div className="card p-7 tilt-l">
          <h1 className="text-4xl font-extrabold">Welcome back</h1>
          <p className="hint mt-1 mb-5">Let&apos;s see who still owes you.</p>
          {error && <Flash tone="chilli">{error}</Flash>}
          <form action={loginAction} className="space-y-4">
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required className="input" autoComplete="email" />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" name="password" type="password" required className="input" autoComplete="current-password" />
            </div>
            <button className="btn btn-chilli w-full">Log in</button>
          </form>
          <div className="my-5 flex items-center gap-3 hint">
            <span className="h-[3px] flex-1 bg-ink/15" /> or <span className="h-[3px] flex-1 bg-ink/15" />
          </div>
          <form action={demoLoginAction}>
            <button className="btn btn-haldi w-full">Enter the demo workspace</button>
          </form>
          <p className="hint mt-5 text-center">
            New here? <Link href="/signup" className="font-bold underline">Create a workspace</Link>
          </p>
        </div>
      </div>
    </main>
  );
}
