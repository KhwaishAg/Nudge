import Link from "next/link";
import { redirect } from "next/navigation";
import { currentWorkspace } from "@/lib/auth";
import { signupAction } from "../actions";
import { Flash, Logo } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentWorkspace()) redirect("/dashboard");
  const { error } = await searchParams;
  return (
    <main className="min-h-screen grid place-items-center px-5 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <div className="card p-7 tilt-r">
          <h1 className="text-4xl font-extrabold">Start nudging</h1>
          <p className="hint mt-1 mb-5">One workspace per business. Takes 20 seconds.</p>
          {error && <Flash tone="chilli">{error}</Flash>}
          <form action={signupAction} className="space-y-4">
            <div>
              <label className="label" htmlFor="name">Business or your name</label>
              <input id="name" name="name" required className="input" placeholder="Pixel & Co." />
              <p className="hint mt-1">Shown to your clients as the sender.</p>
            </div>
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" name="email" type="email" required className="input" autoComplete="email" />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" name="password" type="password" required minLength={8} className="input" autoComplete="new-password" />
            </div>
            <button className="btn btn-chilli w-full">Create workspace →</button>
          </form>
          <p className="hint mt-5 text-center">
            Already have one? <Link href="/login" className="font-bold underline">Log in</Link>
          </p>
        </div>
      </div>
    </main>
  );
}
