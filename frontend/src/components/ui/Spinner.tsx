import { Plane } from "lucide-react";
import { cn } from "@/lib/format";

export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cn("animate-spin", className ?? "h-5 w-5")} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function FullScreenLoader({ label = "Cargando tu viaje…" }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-sand-100">
      <div className="flex flex-col items-center gap-4 text-ink-400">
        <div className="relative h-14 w-14">
          <div className="absolute inset-0 animate-ping rounded-full bg-brand-200 opacity-60" />
          <div className="relative grid h-14 w-14 place-items-center rounded-full bg-white text-brand-500 shadow-soft">
            <Plane className="h-6 w-6" />
          </div>
        </div>
        <p className="text-sm font-medium">{label}</p>
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-ink-900/[0.06]", className)} />;
}
