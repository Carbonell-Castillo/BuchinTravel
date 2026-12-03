"use client";

import { motion } from "motion/react";
import { forwardRef, useId } from "react";
import { cn } from "@/lib/format";
import type { LucideIcon } from "lucide-react";

export function Field({
  label,
  hint,
  error,
  children,
  className,
  htmlFor,
}: {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | null;
  children: React.ReactNode;
  className?: string;
  htmlFor?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={htmlFor} className="px-1 text-[13px] font-semibold text-ink-600">
          {label}
        </label>
      ) : null}
      {children}
      {error ? (
        <p className="px-1 text-[13px] font-medium text-rose-600">{error}</p>
      ) : hint ? (
        <p className="px-1 text-xs text-ink-400">{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { label?: React.ReactNode; hint?: React.ReactNode; error?: string | null; icon?: React.ReactNode };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, className, icon, id, ...rest },
  ref
) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={inputId}>
      <div className="relative">
        {icon ? <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-300">{icon}</span> : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={!!error}
          className={cn("field", icon ? "pl-11" : "", error ? "border-rose-300 focus:border-rose-400 focus:ring-rose-100" : "")}
          {...rest}
        />
      </div>
    </Field>
  );
});

type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: React.ReactNode; hint?: React.ReactNode; error?: string | null };

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, className, id, rows = 3, ...rest },
  ref
) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={inputId}>
      <textarea ref={ref} id={inputId} rows={rows} className="field resize-y leading-relaxed" {...rest} />
    </Field>
  );
});

type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & { label?: React.ReactNode; hint?: React.ReactNode; error?: string | null };

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, className, id, children, ...rest },
  ref
) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <Field label={label} hint={hint} error={error} className={className} htmlFor={inputId}>
      <div className="relative">
        <select ref={ref} id={inputId} className="field appearance-none pr-10" {...rest}>
          {children}
        </select>
        <svg className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" viewBox="0 0 20 20" fill="currentColor">
          <path d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" />
        </svg>
      </div>
    </Field>
  );
});

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-2xl bg-sand-50 px-4 py-3 text-left ring-1 ring-ink-100 transition hover:bg-white disabled:opacity-60"
    >
      <span>
        <span className="block text-[15px] font-semibold text-ink-800">{label}</span>
        {description ? <span className="block text-xs text-ink-400">{description}</span> : null}
      </span>
      <span className={cn("relative h-7 w-12 shrink-0 rounded-full transition-colors", checked ? "bg-brand-500" : "bg-ink-200")}>
        <motion.span
          layout
          transition={{ type: "spring", stiffness: 500, damping: 32 }}
          className={cn("absolute top-1 h-5 w-5 rounded-full bg-white shadow", checked ? "right-1" : "left-1")}
        />
      </span>
    </button>
  );
}

/** Selector de opciones en forma de chips */
export function ChipSelect<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: LucideIcon }[];
  label?: string;
}) {
  return (
    <Field label={label}>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => onChange(o.value)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold transition",
                active ? "bg-ink-900 text-white shadow-soft" : "bg-sand-50 text-ink-600 ring-1 ring-ink-100 hover:bg-white"
              )}
            >
              {o.icon ? <o.icon className="h-4 w-4" /> : null}
              {o.label}
            </button>
          );
        })}
      </div>
    </Field>
  );
}
