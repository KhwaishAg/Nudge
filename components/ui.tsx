import Link from "next/link";
import type { DisplayStatus } from "@/lib/invoices";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 no-underline text-ink">
      <span className="sticker text-xl leading-9">Nudge!</span>
    </Link>
  );
}

const STAMP: Record<DisplayStatus, { cls: string; label: string }> = {
  PAID: { cls: "stamp-paid", label: "Paid" },
  OVERDUE: { cls: "stamp-overdue", label: "Overdue" },
  UNPAID: { cls: "stamp-unpaid", label: "Due soon" },
  PAYMENT_REPORTED: { cls: "stamp-reported", label: "Says paid" },
  EXTENSION_REQUESTED: { cls: "stamp-extension", label: "Wants time" },
};

export function StatusStamp({ status, large = false }: { status: DisplayStatus; large?: boolean }) {
  const s = STAMP[status];
  return <span className={`stamp ${s.cls} ${large ? "stamp-lg" : ""}`}>{s.label}</span>;
}

export function PageTitle({
  children,
  sub,
  right,
}: {
  children: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
      <div>
        <h1 className="text-4xl sm:text-5xl font-extrabold leading-[0.95]">{children}</h1>
        {sub && <p className="mt-2 text-muted max-w-xl">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Flash({ children, tone = "haldi" }: { children: React.ReactNode; tone?: "haldi" | "chilli" | "pista" }) {
  const bg = tone === "chilli" ? "bg-chilli text-white" : tone === "pista" ? "bg-pista" : "bg-haldi";
  return (
    <div className={`${bg} border-[3px] border-ink rounded-xl px-4 py-3 font-bold shadow-[4px_4px_0_#16110D] mb-6`}>
      {children}
    </div>
  );
}
