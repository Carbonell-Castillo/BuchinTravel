"use client";

import { useCallback, useState } from "react";

/**
 * Estado de un formulario en hoja: qué registro se edita (o valores por
 * defecto para uno nuevo) y una `key` que cambia en cada apertura para
 * reiniciar el formulario sin romper la animación de cierre.
 */
export function useEditor<T>() {
  const [state, setState] = useState<{ open: boolean; item: Partial<T> | null; key: number }>({ open: false, item: null, key: 0 });

  const openNew = useCallback((defaults?: Partial<T>) => setState((s) => ({ open: true, item: defaults ?? null, key: s.key + 1 })), []);
  const openEdit = useCallback((item: T) => setState((s) => ({ open: true, item: item as Partial<T>, key: s.key + 1 })), []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);

  return { ...state, openNew, openEdit, close };
}
