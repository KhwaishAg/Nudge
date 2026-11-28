import Link from "next/link";
import { redirect } from "next/navigation";
import { currentWorkspace } from "@/lib/auth";
import { demoLoginAction } from "./actions";
import { Logo } from "@/components/ui";

export const dynamic = "force-dynamic";

const STRIP = ["Paisa aaya?", "No more awkward follow-ups", "Claude writes it", "Nudge sends it", "Client clicks “I've paid”", "You verify. Done."];

export default async function Home() {
  const ws = await currentWorkspace();
  if (ws) redirect("/dashboard");
  return (
    <main>
      <header className="max-w-6xl mx-auto px-5 py-5 flex items-center justify-between">
        <Logo />
        <nav className="flex items-center gap-3">
          <Link href="/login" className="font-bold underline underline-offset-4 decoration-[3px] decoration-haldi">
            Log in
          </Link>
          <Link href="/signup" className="btn btn-sm btn-ink">
            Get started
          </Link>
        </nav>
      </header>

      <section className="max-w-6xl mx-auto px-5 pt-8 pb-16 grid lg:grid-cols-[1.15fr_1fr] gap-12 items-center">
        <div>
          <span className="chip bg-pista">Works inside your Claude</span>
          <h1 className="mt-5 text-6xl sm:text-7xl font-extrabold leading-[0.9]">
            Chase invoices.
            <br />
            <span className="relative inline-block">
              <span className="relative z-10">Not people.</span>
              <span className="absolute left-0 right-0 bottom-1 h-5 bg-haldi -rotate-1 z-0" />
            </span>
          </h1>
          <p className="mt-6 text-xl max-w-xl text-ink/80">
            Hand Claude an invoice. It reads it, writes a polite-to-firm reminder sequence and drops it into Nudge. Nudge
            then keeps nagging by email, hosts the client&apos;s payment page and tracks the reply,{" "}
            <b>long after you close the chat.</b>
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <form action={demoLoginAction}>
              <button className="btn btn-chilli text-lg">Try the live demo →</button>
            </form>
            <Link href="/signup" className="btn btn-paper text-lg">
              Make my workspace
            </Link>
          </div>
          <p className="mt-4 hint">No AI inside Nudge. Claude does the thinking on your own plan, so there&apos;s nothing extra to pay for.</p>
        </div>

        <div className="relative h-[430px] hidden sm:block">
          <div className="card absolute left-2 top-4 w-[78%] p-5 tilt-l floaty" style={{ ["--r" as string]: "-2deg" }}>
            <div className="flex items-center justify-between">
              <span className="font-display font-extrabold">INV-014 · Acme Studios</span>
              <span className="stamp stamp-overdue">Overdue</span>
            </div>
            <div className="mono text-4xl font-bold mt-3">₹25,000</div>
            <div className="hint mt-1">Due 10 Nov · 3 reminders queued</div>
            <div className="mt-4 flex gap-2">
              <span className="chip bg-pista">Day 0 · friendly ✓</span>
              <span className="chip bg-haldi">Day 3 · gentle</span>
              <span className="chip bg-chilli text-white">Day 7 · firm</span>
            </div>
          </div>
          <div className="card-tint bg-gulab absolute right-0 top-44 w-[62%] p-5 tilt-r floaty" style={{ ["--r" as string]: "2deg", animationDelay: "-1.5s" }}>
            <div className="font-display font-extrabold text-lg">Client page</div>
            <p className="text-sm mt-1">“Hi Acme, a friendly nudge…”</p>
            <div className="mt-3 btn btn-sm btn-paper w-full">I&apos;ve paid ✓</div>
          </div>
          <div className="card-tint bg-pista absolute left-10 bottom-0 w-[56%] p-4 tilt-l floaty" style={{ ["--r" as string]: "-1deg", animationDelay: "-3s" }}>
            <div className="font-display font-extrabold">Claude says:</div>
            <p className="text-sm mt-1 font-medium">“Added to Nudge. Three reminders scheduled.”</p>
          </div>
        </div>
      </section>

      <div className="border-y-[3px] border-ink bg-ink text-paper py-3 overflow-hidden">
        <div className="marquee font-display font-extrabold text-xl">
          {[...STRIP, ...STRIP, ...STRIP, ...STRIP].map((s, i) => (
            <span key={i} className="flex items-center gap-12">
              {s} <span className="text-haldi">✦</span>
            </span>
          ))}
        </div>
      </div>

      <section className="max-w-6xl mx-auto px-5 py-20">
        <h2 className="text-4xl sm:text-5xl font-extrabold">How it works</h2>
        <div className="mt-8 grid md:grid-cols-3 gap-6">
          {[
            { n: "1", t: "Tell Claude", d: "“Here's an invoice. Chase this client until they pay.” Claude reads it and drafts the reminders in your tone.", c: "bg-haldi" },
            { n: "2", t: "Nudge takes over", d: "Everything lands in your dashboard. Edit any message or date. Reminders go out on schedule, no chat open.", c: "bg-pista" },
            { n: "3", t: "Client responds", d: "They open a clean invoice page and tap “I've paid” or ask for more time. You confirm, and the stamp flips to PAID.", c: "bg-gulab" },
          ].map((s) => (
            <div key={s.n} className={`card-tint ${s.c} p-6`}>
              <div className="font-display font-extrabold text-6xl leading-none">{s.n}</div>
              <h3 className="mt-3 text-2xl font-extrabold">{s.t}</h3>
              <p className="mt-2 font-medium">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-5 pb-20">
        <h2 className="text-4xl sm:text-5xl font-extrabold">Why not just Claude?</h2>
        <div className="mt-8 card overflow-hidden">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-ink text-paper font-display">
                <th className="p-4">What you need</th>
                <th className="p-4">Claude alone</th>
                <th className="p-4">Claude + Nudge</th>
              </tr>
            </thead>
            <tbody className="font-medium">
              {[
                ["Read the invoice & write the emails", "✅", "✅ (Claude does it)"],
                ["Email the client on day 3 and day 7", "❌ chat is over", "✅"],
                ["A page the client can open and reply on", "❌", "✅"],
                ["Remember who owes what next month", "⚠️ only inside a chat", "✅ always up to date"],
                ["Tell you when a client says “I've paid”", "❌", "✅ instant email"],
              ].map((r, i) => (
                <tr key={i} className={i % 2 ? "bg-paper" : "bg-white"}>
                  {r.map((c, j) => (
                    <td key={j} className="p-4 border-t-[3px] border-ink">
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="max-w-6xl mx-auto px-5 pb-24">
        <div className="card-tint bg-haldi p-10 text-center">
          <h2 className="text-4xl sm:text-5xl font-extrabold">Stop writing “just following up”.</h2>
          <div className="mt-6 flex justify-center gap-4 flex-wrap">
            <form action={demoLoginAction}>
              <button className="btn btn-ink text-lg">Open the demo workspace →</button>
            </form>
            <Link href="/signup" className="btn btn-paper text-lg">
              Sign up free
            </Link>
          </div>
        </div>
      </section>
      <footer className="border-t-[3px] border-ink py-6 text-center text-sm font-medium">
        Nudge · built for a founder-office assignment · Claude does the thinking, Nudge does the nagging.
      </footer>
    </main>
  );
}
