"use client";

import { Check, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/format";
import { FieldButton, PickerField, Popover } from "./Popover";
import { useMediaQuery } from "./hooks";

export interface PickerOption<T extends string | number> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  group?: string;
  /** Texto extra para la búsqueda */
  keywords?: string;
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/**
 * Selector con búsqueda, grupos, íconos y teclado.
 * Escritorio: lista flotante. Móvil: hoja inferior con buscador.
 */
export function Picker<T extends string | number>({
  label,
  value,
  onChange,
  options,
  placeholder = "Elegir…",
  searchable,
  clearable,
  hint,
  error,
  icon,
  emptyText = "Sin resultados",
  className,
  disabled,
  width,
}: {
  label?: React.ReactNode;
  value: T | null | "";
  onChange: (v: T | null) => void;
  options: PickerOption<T>[];
  placeholder?: string;
  searchable?: boolean;
  clearable?: boolean;
  hint?: React.ReactNode;
  error?: string | null;
  icon?: React.ReactNode;
  emptyText?: string;
  className?: string;
  disabled?: boolean;
  width?: number;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const desktop = useMediaQuery("(min-width: 640px)");
  const id = useId();
  const withSearch = searchable ?? options.length > 8;
  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const s = normalize(q.trim());
    if (!s) return options;
    // Al buscar, cada opción aparece una sola vez aunque esté en varios grupos
    const seen = new Set<T>();
    return options.filter((o) => {
      if (seen.has(o.value) || !normalize(`${o.label} ${o.hint ?? ""} ${o.keywords ?? ""} ${o.value}`).includes(s)) return false;
      seen.add(o.value);
      return true;
    });
  }, [options, q]);

  const openPicker = () => {
    setQ("");
    const idx = options.findIndex((o) => o.value === value);
    setActive(idx >= 0 ? idx : 0);
    setOpen(true);
  };

  const choose = (o: PickerOption<T>) => {
    onChange(o.value);
    setOpen(false);
    anchor.current?.focus();
  };

  // El panel se monta oculto mientras se posiciona: el foco se da cuando ya es visible
  useEffect(() => {
    if (!open || !desktop) return;
    const t = window.setTimeout(() => searchRef.current?.focus(), 60);
    return () => window.clearTimeout(t);
  }, [open, desktop]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(filtered.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (filtered[active]) choose(filtered[active]);
    }
  };

  return (
    <PickerField label={label} hint={hint} error={error} className={className}>
      <FieldButton
        ref={anchor}
        id={id}
        icon={selected?.icon ?? icon}
        placeholder={placeholder}
        open={open}
        error={!!error}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPicker())}
        onClear={clearable ? () => onChange(null) : undefined}
      >
        {selected?.label}
      </FieldButton>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} mobileTitle={label} width={width}>
        <div onKeyDown={onKey}>
          {withSearch ? (
            <div className="sticky top-0 z-10 border-b border-ink-900/5 bg-white p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
                <input
                  ref={searchRef}
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setActive(0);
                  }}
                  placeholder="Buscar…"
                  className="w-full rounded-xl bg-sand-100 py-2.5 pl-9 pr-3 text-[15px] outline-none placeholder:text-ink-300 focus:bg-sand-50 focus:ring-2 focus:ring-brand-200"
                />
              </div>
            </div>
          ) : null}
          <div ref={listRef} role="listbox" tabIndex={-1} onKeyDown={onKey} className={cn("overflow-y-auto overscroll-contain p-1.5", desktop ? "max-h-72" : "max-h-[60dvh]")}>
            {filtered.length === 0 ? <p className="px-3 py-6 text-center text-sm text-ink-400">{emptyText}</p> : null}
            {filtered.map((o, i) => {
              const header = o.group && (i === 0 || filtered[i - 1].group !== o.group) ? o.group : null;
              const isSel = o.value === value;
              return (
                <div key={`${o.group ?? ""}-${String(o.value)}-${i}`}>
                  {header ? <p className="px-3 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-ink-300">{header}</p> : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSel}
                    data-idx={i}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(o)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 text-left transition-colors",
                      desktop ? "py-2.5" : "py-3.5",
                      i === active ? "bg-sand-100" : "",
                      isSel ? "font-semibold text-ink-900" : "text-ink-700"
                    )}
                  >
                    {o.icon ? <span className="flex w-6 shrink-0 justify-center">{o.icon}</span> : null}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{o.label}</span>
                      {o.hint ? <span className="block truncate text-xs font-normal text-ink-400">{o.hint}</span> : null}
                    </span>
                    {isSel ? <Check className="h-4.5 w-4.5 shrink-0 text-brand-500" /> : null}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </Popover>
    </PickerField>
  );
}
