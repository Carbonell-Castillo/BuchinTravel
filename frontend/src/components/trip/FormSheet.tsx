"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { ApiError } from "@/lib/api";
import type { ResourceType } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { useToast } from "@/components/ui/Toast";
import { useTrip } from "./TripContext";

/**
 * Hoja de formulario para crear/editar cualquier registro del viaje.
 * `build` convierte el estado del formulario en el cuerpo para la API.
 */
export function FormSheet({
  open,
  onClose,
  type,
  id,
  title,
  subtitle,
  what,
  build,
  children,
  onSaved,
  size,
  submitLabel,
}: {
  open: boolean;
  onClose: () => void;
  type: ResourceType;
  id?: number | null;
  title: string;
  subtitle?: React.ReactNode;
  /** Texto para la confirmación de borrado, p. ej. "el vuelo AM 58" */
  what: string;
  build: () => Record<string, unknown>;
  children: (err: ApiError | null) => React.ReactNode;
  onSaved?: (row: unknown) => void | Promise<unknown>;
  size?: "sm" | "md" | "lg";
  submitLabel?: string;
}) {
  const { save, remove } = useTrip();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const row = await save(type, build(), id ?? undefined);
      toast.success(id ? "Cambios guardados" : "¡Agregado!");
      await onSaved?.(row);
      onClose();
    } catch (e2) {
      setErr(e2 as ApiError);
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!id) return;
    if (await remove(type, id, what)) onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      size={size}
      footer={
        <div className="flex items-center gap-2">
          {id ? (
            <Button variant="ghost" size="icon" onClick={del} aria-label="Eliminar" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700">
              <Trash2 className="h-5 w-5" />
            </Button>
          ) : null}
          <div className="flex-1" />
          <Button variant="secondary" onClick={onClose} className="hidden sm:inline-flex">
            Cancelar
          </Button>
          <Button type="submit" form={`form-${type}`} loading={busy} className="flex-1 sm:flex-none">
            {submitLabel ?? (id ? "Guardar cambios" : "Agregar")}
          </Button>
        </div>
      }
    >
      <form id={`form-${type}`} onSubmit={submit} className="flex flex-col gap-4 pt-1">
        {children(err)}
        {err ? <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{err.message}</p> : null}
      </form>
    </Sheet>
  );
}

/** Devuelve el mensaje de error si corresponde a ese campo */
export const fieldErr = (err: ApiError | null, field: string) => (err?.field === field ? err.message : null);
