"use client";

import { motion } from "motion/react";
import { Pin, Plus, StickyNote } from "lucide-react";
import { useEffect } from "react";
import { parseUTC, relativeTime } from "@/lib/dates";
import { NOTE_COLORS } from "@/lib/theme";
import { cn, firstName } from "@/lib/format";
import type { Note } from "@/lib/types";
import { EmptyState, SectionHeader } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { NoteForm } from "../forms";
import { useEditor } from "../useEditor";
import { useTrip } from "../TripContext";

export function NotesView() {
  const { data, canEdit, param, toggle } = useTrip();
  const ed = useEditor<Note>();
  const focus = param("note");

  useEffect(() => {
    if (!focus) return;
    const n = data.notes.find((x) => String(x.id) === focus);
    if (n) queueMicrotask(() => ed.openEdit(n));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  return (
    <div className="flex flex-col gap-6">
      <SectionHeader
        title="Notas"
        subtitle="Lo importante que no se puede olvidar"
        action={
          canEdit ? (
            <Button onClick={() => ed.openNew()}>
              <Plus className="h-4.5 w-4.5" /> Nota
            </Button>
          ) : null
        }
      />

      {data.notes.length ? (
        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
          {data.notes.map((n, i) => {
            const author = data.members.find((m) => m.id === n.created_by);
            return (
              <motion.div
                key={n.id}
                initial={{ opacity: 0, y: 10, rotate: i % 2 ? 0.6 : -0.6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                whileHover={{ y: -3, rotate: 0 }}
                onClick={() => canEdit && ed.openEdit(n)}
                className={cn("mb-4 cursor-pointer break-inside-avoid rounded-3xl p-5 shadow-soft ring-1 ring-ink-900/5", NOTE_COLORS[n.color ?? "yellow"] ?? "bg-white")}
              >
                <div className="flex items-start justify-between gap-2">
                  {n.title ? <h3 className="text-base font-bold text-ink-900">{n.title}</h3> : <span />}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canEdit) toggle("notes", n.id, "pinned", !n.pinned);
                    }}
                    className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full transition", n.pinned ? "bg-ink-900 text-white" : "text-ink-300 hover:bg-ink-900/5")}
                    aria-label={n.pinned ? "Desfijar" : "Fijar"}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                </div>
                {n.content ? <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-600">{n.content}</p> : null}
                <p className="mt-3 text-[11px] font-medium text-ink-400">
                  {author ? firstName(author.name) : ""} · {relativeTime(parseUTC(n.updated_at))}
                </p>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={StickyNote}
          title="Notas importantes"
          text="Números de emergencia, dirección de la embajada, alergias, frases útiles, contraseñas del wifi… Fija las más importantes para verlas en Hoy."
          action={
            canEdit ? (
              <Button onClick={() => ed.openNew()}>
                <Plus className="h-4.5 w-4.5" /> Escribir nota
              </Button>
            ) : null
          }
        />
      )}
      <NoteForm key={ed.key} open={ed.open} onClose={ed.close} item={ed.item} />
    </div>
  );
}
