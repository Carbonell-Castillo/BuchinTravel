"use client";

import { motion } from "motion/react";
import { cn, initials } from "@/lib/format";
import { userColor } from "@/lib/theme";
import { countryName } from "@/lib/countries";
import type { LucideIcon } from "lucide-react";
import { createElement } from "react";
import { tripIcon } from "@/lib/icons";

export function Avatar({
  name,
  color,
  size = "md",
  className,
}: {
  name: string;
  color?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const s = { xs: "h-6 w-6 text-[10px]", sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-14 w-14 text-lg" }[size];
  return (
    <span
      title={name}
      className={cn("inline-grid shrink-0 place-items-center rounded-full font-bold text-white ring-2 ring-white", s, userColor(color).bg, className)}
    >
      {initials(name) || "?"}
    </span>
  );
}

export function AvatarStack({ people, size = "sm" }: { people: { name: string; color: string }[]; size?: "xs" | "sm" | "md" }) {
  return (
    <div className="flex -space-x-2">
      {people.map((p, i) => (
        <Avatar key={i} name={p.name} color={p.color} size={size} />
      ))}
    </div>
  );
}

/** Bandera como imagen: los emojis de bandera no se ven en Windows. */
export function Flag({ code, size = 20, className }: { code: string | null | undefined; size?: number; className?: string }) {
  if (!code) return null;
  const c = code.toLowerCase();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://flagcdn.com/${c}.svg`}
      alt={countryName(code)}
      title={countryName(code)}
      width={Math.round(size * 1.4)}
      height={size}
      loading="lazy"
      className={cn("inline-block shrink-0 rounded-[4px] object-cover shadow-[0_0_0_1px_rgb(0_0_0/0.08)]", className)}
      style={{ width: Math.round(size * 1.4), height: size }}
    />
  );
}

const TILE_SIZES = {
  xs: { box: "h-6 w-6 rounded-lg", icon: "h-3.5 w-3.5" },
  sm: { box: "h-8 w-8 rounded-xl", icon: "h-4 w-4" },
  md: { box: "h-10 w-10 rounded-xl", icon: "h-5 w-5" },
  lg: { box: "h-12 w-12 rounded-2xl", icon: "h-6 w-6" },
  xl: { box: "h-14 w-14 rounded-2xl", icon: "h-7 w-7" },
  "2xl": { box: "h-16 w-16 rounded-3xl", icon: "h-8 w-8" },
} as const;

/**
 * Ícono dentro de un mosaico de color.
 * soft: fondo claro del color · solid: fondo del color e ícono blanco · white: tarjeta blanca.
 */
export function IconTile({
  icon: Icon,
  color = "#f95d35",
  size = "md",
  tone = "soft",
  className,
  iconClassName,
}: {
  icon: LucideIcon;
  color?: string;
  size?: keyof typeof TILE_SIZES;
  tone?: "soft" | "solid" | "white";
  className?: string;
  iconClassName?: string;
}) {
  const s = TILE_SIZES[size];
  const style =
    tone === "solid"
      ? { background: color, color: "#fff" }
      : tone === "white"
        ? { background: "#fff", color }
        : { background: `color-mix(in srgb, ${color} 13%, white)`, color };
  return (
    <span className={cn("grid shrink-0 place-items-center", s.box, tone === "white" && "shadow-soft", className)} style={style}>
      <Icon className={cn(s.icon, iconClassName)} strokeWidth={2.1} />
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  text?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("card flex flex-col items-center px-6 py-12 text-center", className)}
    >
      <motion.div
        className="mb-4 grid h-20 w-20 place-items-center rounded-full bg-brand-50 text-brand-500"
        animate={{ y: [0, -6, 0] }}
        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
      >
        <Icon className="h-9 w-9" strokeWidth={1.8} />
      </motion.div>
      <h3 className="text-lg font-bold text-ink-900">{title}</h3>
      {text ? <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-ink-400">{text}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </motion.div>
  );
}

export function Badge({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", className ?? "bg-ink-900/5 text-ink-600")}>
      {children}
    </span>
  );
}

/** Filtro de opciones con indicador animado */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  layoutId,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; count?: number }[];
  layoutId: string;
  className?: string;
}) {
  return (
    <div className={cn("no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cn(
              "relative shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-colors",
              active ? "text-white" : "bg-white text-ink-500 ring-1 ring-ink-900/5 hover:text-ink-900"
            )}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                className="absolute inset-0 rounded-full bg-ink-900"
                transition={{ type: "spring", stiffness: 500, damping: 36 }}
              />
            ) : null}
            <span className="relative flex items-center gap-1.5">
              {o.label}
              {o.count != null ? (
                <span className={cn("rounded-full px-1.5 text-[11px]", active ? "bg-white/20" : "bg-ink-900/5")}>{o.count}</span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-ink-900 sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-ink-400">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex max-w-full flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}

/** Contenedor para listas con aparición escalonada */
export const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.045 } },
};
export const itemVariants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 380, damping: 30 } },
};

/** Ícono del viaje (acepta la clave nueva o el emoji que guardaban los viajes antiguos) */
export function TripIcon({ value, className, strokeWidth = 2 }: { value: string | null | undefined; className?: string; strokeWidth?: number }) {
  return createElement(tripIcon(value), { className, strokeWidth });
}
