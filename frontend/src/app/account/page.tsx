"use client";

import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { USER_COLORS } from "@/lib/theme";
import type { User } from "@/lib/types";
import { cn } from "@/lib/format";
import { RequireAuth } from "@/components/RequireAuth";
import { Avatar } from "@/components/ui/Bits";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { UserMenu } from "@/components/UserMenu";
import { AiKeySettings } from "@/components/AiKeySettings";
import { NotificationSettings } from "@/components/NotificationSettings";

function AccountInner() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user!.name);
  const [color, setColor] = useState(user!.color);
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const body: Record<string, string> = { name, color };
      if (pw) {
        body.current_password = cur;
        body.new_password = pw;
      }
      const r = await api<{ user: User }>("auth.php?action=update", { method: "POST", body });
      setUser(r.user);
      setCur("");
      setPw("");
      toast.success(pw ? "Datos y contraseña actualizados" : "Perfil actualizado");
    } catch (e2) {
      setErr(e2 as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-ink-900/5 bg-sand-100/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
          <Link href="/trips/" className="flex items-center gap-2 text-sm font-semibold text-ink-600 hover:text-ink-900">
            <ArrowLeft className="h-4 w-4" /> Mis viajes
          </Link>
          <UserMenu />
        </div>
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
        <form onSubmit={save} className="card flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex items-center gap-4">
            <Avatar name={name || "?"} color={color} size="lg" />
            <div>
              <h1 className="text-2xl font-bold">Mi cuenta</h1>
              <p className="text-sm text-ink-400">{user!.email}</p>
            </div>
          </div>
          <Input label="Nombre" value={name} onChange={(e) => setName(e.target.value)} error={err?.field === "name" ? err.message : null} />
          <Field label="Tu color" hint="Así te identifican en el viaje (gastos, pendientes, historial).">
            <div className="flex flex-wrap gap-2">
              {Object.entries(USER_COLORS).map(([key, c]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setColor(key)}
                  className={cn("grid h-10 w-10 place-items-center rounded-full transition", c.bg, color === key ? "ring-4 ring-offset-2 " + c.ring : "")}
                  aria-label={key}
                >
                  {color === key ? <Check className="h-5 w-5 text-white" /> : null}
                </button>
              ))}
            </div>
          </Field>
          <div className="h-px bg-ink-900/5" />
          <div>
            <h2 className="text-lg font-bold">Cambiar contraseña</h2>
            <p className="text-sm text-ink-400">Al cambiarla se cerrará tu sesión en otros dispositivos.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Contraseña actual"
              type="password"
              value={cur}
              onChange={(e) => setCur(e.target.value)}
              autoComplete="current-password"
              error={err?.field === "current_password" ? err.message : null}
            />
            <Input
              label="Nueva contraseña"
              type="password"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              error={err?.field === "password" ? err.message : null}
            />
          </div>
          {err && !["name", "current_password", "password"].includes(err.field ?? "") ? (
            <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{err.message}</p>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Guardar
            </Button>
          </div>
        </form>
        <NotificationSettings />
        <AiKeySettings />
      </main>
    </div>
  );
}

export default function AccountPage() {
  return (
    <RequireAuth>
      <AccountInner />
    </RequireAuth>
  );
}
