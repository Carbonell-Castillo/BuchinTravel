import Link from "next/link";
import { cn } from "@/lib/format";

export function Logo({ light, compact, className }: { light?: boolean; compact?: boolean; className?: string }) {
  return (
    <Link href="/trips/" className={cn("relative inline-flex items-center gap-2.5", className)}>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-[linear-gradient(135deg,#ff7a55,#e3441c)] shadow-[0_6px_16px_-6px_rgb(249_93_53/0.8)] ring-2 ring-white/70">
        <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="currentColor" aria-hidden>
          <path d="M21.4 3.6c.8-.8.8-1.8.3-2.3s-1.5-.5-2.3.3l-3.6 3.6-8.5-2.6L5.5 4.4l6.9 4.3-3.6 3.6-2.7-.5L4.6 13.2l3.7 1.7 1.7 3.7 1.4-1.4-.5-2.7 3.6-3.6 4.3 6.9 1.8-1.8-2.6-8.5z" />
        </svg>
      </span>
      {!compact ? (
        <span className={cn("font-display text-xl font-bold tracking-tight", light ? "text-white" : "text-ink-900")}>
          Buchin<span className={light ? "text-white/80" : "text-brand-500"}>Travel</span>
        </span>
      ) : null}
    </Link>
  );
}
