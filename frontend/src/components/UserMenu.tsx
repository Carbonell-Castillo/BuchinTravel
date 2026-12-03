"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { LogOut, UserRound, Luggage } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { Avatar } from "./ui/Bits";

export function UserMenu() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (!user) return null;

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-full p-0.5 transition hover:ring-4 hover:ring-ink-900/5" aria-label="Menú de cuenta">
        <Avatar name={user.name} color={user.color} size="sm" />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-12 z-50 w-60 origin-top-right rounded-2xl bg-white p-2 shadow-lift ring-1 ring-ink-900/5"
          >
            <div className="px-3 py-2">
              <p className="truncate font-semibold text-ink-900">{user.name}</p>
              <p className="truncate text-xs text-ink-400">{user.email}</p>
            </div>
            <div className="my-1 h-px bg-ink-900/5" />
            <Link href="/trips/" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-sand-100" onClick={() => setOpen(false)}>
              <Luggage className="h-4 w-4" /> Mis viajes
            </Link>
            <Link href="/account/" className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-700 hover:bg-sand-100" onClick={() => setOpen(false)}>
              <UserRound className="h-4 w-4" /> Mi cuenta
            </Link>
            <button
              onClick={async () => {
                await logout();
                router.replace("/login/");
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50"
            >
              <LogOut className="h-4 w-4" /> Cerrar sesión
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
