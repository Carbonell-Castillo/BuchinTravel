"use client";

/** Recuperar contraseña: pedir el enlace (/forgot/) y elegir la nueva (/reset/?token=…). */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, MailCheck, Plane } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError, setToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User } from "@/lib/types";
import { Button, buttonClass } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Spinner } from "@/components/ui/Spinner";
import { Logo } from "@/components/Logo";
import { Hero } from "./AuthScreen";

function Shell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <Hero />
      <div className="relative flex flex-col">
        <div className="relative overflow-hidden bg-[linear-gradient(150deg,#ff7a55_0%,#f95d35_45%,#9d174d_100%)] px-6 pb-16 pt-10 text-white lg:hidden">
          <div className="absolute inset-0 opacity-25 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]" />
          <motion.div className="absolute right-6 top-8" animate={{ x: [0, 12, 0], y: [0, -8, 0], rotate: [0, 6, 0] }} transition={{ duration: 6, repeat: Infinity }}>
            <Plane className="h-11 w-11 fill-white/90 text-white drop-shadow-lg" />
          </motion.div>
          <Logo light />
          <h1 className="relative mt-8 text-3xl font-bold leading-tight">{title}</h1>
        </div>
        <div className="-mt-8 flex flex-1 items-start justify-center px-4 pb-10 lg:mt-0 lg:items-center lg:px-10">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="card relative w-full max-w-md p-6 sm:p-8 lg:bg-transparent lg:shadow-none lg:ring-0"
          >
            <div className="mb-6">
              <div className="hidden lg:block">
                <Logo />
                <h1 className="mt-8 text-3xl font-bold text-ink-900">{title}</h1>
              </div>
              <p className="mt-1.5 text-ink-500">{subtitle}</p>
            </div>
            {children}
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export function ForgotScreen() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get("email");
    if (e) queueMicrotask(() => setEmail(e));
  }, []);

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("auth.php?action=forgot", { method: "POST", body: { email } });
      setSent(true);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="¿Olvidaste tu contraseña?" subtitle="Te enviamos un enlace a tu correo para elegir una nueva.">
      {sent ? (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-4">
          <div className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 ring-1 ring-emerald-100">
            <MailCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
            <div className="text-sm text-emerald-900">
              <p className="font-bold">Revisa tu correo</p>
              <p className="mt-0.5">
                Si <b>{email}</b> tiene una cuenta, en unos minutos te llega un enlace para elegir tu nueva contraseña. Vence en 60 minutos.
              </p>
            </div>
          </div>
          <p className="text-xs text-ink-400">¿No llega? Revisa la carpeta de spam o promociones, o vuelve a intentarlo en unos minutos.</p>
          <Button variant="secondary" onClick={() => setSent(false)}>
            Enviar de nuevo
          </Button>
          <Link href="/login/" className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline">
            <ArrowLeft className="h-4 w-4" /> Volver a iniciar sesión
          </Link>
        </motion.div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Input
            label="Correo de tu cuenta"
            type="email"
            icon={<Mail className="h-4.5 w-4.5" />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@correo.com"
            autoComplete="email"
            inputMode="email"
            autoFocus
            required
            error={error?.field === "email" ? error.message : null}
          />
          {error && error.field !== "email" ? <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error.message}</p> : null}
          <Button type="submit" size="lg" loading={busy} className="w-full">
            <KeyRound className="h-4.5 w-4.5" /> Enviarme el enlace
          </Button>
          <Link href="/login/" className="inline-flex items-center justify-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-ink-800">
            <ArrowLeft className="h-4 w-4" /> Volver a iniciar sesión
          </Link>
        </form>
      )}
    </Shell>
  );
}

export function ResetScreen() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [token, setTok] = useState("");
  const [check, setCheck] = useState<{ email: string; name: string } | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("token") ?? "";
    queueMicrotask(() => setTok(t));
    if (!t) {
      queueMicrotask(() => setInvalid("Falta el enlace. Pide uno nuevo."));
      return;
    }
    api<{ email: string; name: string }>(`auth.php?action=reset_check&token=${encodeURIComponent(t)}`)
      .then(setCheck)
      .catch((e) => setInvalid((e as ApiError).message));
  }, []);

  const strength = pw.length >= 12 && /\d/.test(pw) && /[A-ZÁÉÍÓÚÑ]/.test(pw) ? 3 : pw.length >= 10 ? 2 : pw.length >= 8 ? 1 : 0;

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    if (pw !== pw2) {
      setError("Las contraseñas no coinciden");
      return;
    }
    setBusy(true);
    try {
      const r = await api<{ token: string; user: User }>("auth.php?action=reset", { method: "POST", body: { token, password: pw } });
      setToken(r.token);
      setUser(r.user);
      setDone(true);
      window.setTimeout(() => router.replace("/trips/"), 1600);
    } catch (e) {
      const a = e as ApiError;
      if (a.status === 410) setInvalid(a.message);
      else setError(a.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Nueva contraseña" subtitle={check ? `Hola, ${check.name}. Elige la nueva contraseña de ${check.email}.` : "Elige una contraseña que no uses en otro lado."}>
      {done ? (
        <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-3 py-4 text-center">
          <CheckCircle2 className="h-14 w-14 text-emerald-500" />
          <p className="text-lg font-bold text-ink-900">¡Contraseña cambiada!</p>
          <p className="text-sm text-ink-500">Cerramos la sesión en tus otros dispositivos. Entrando a tus viajes…</p>
        </motion.div>
      ) : invalid ? (
        <div className="flex flex-col gap-4">
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">{invalid}</p>
          <Link href="/forgot/" className={buttonClass("primary", "lg", "w-full")}>
            Pedir un enlace nuevo
          </Link>
          <Link href="/login/" className="text-center text-sm font-semibold text-ink-500 hover:text-ink-800">
            Volver a iniciar sesión
          </Link>
        </div>
      ) : !check ? (
        <div className="grid place-items-center py-10">
          <Spinner className="h-7 w-7 text-brand-500" />
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="relative">
            <Input
              label="Nueva contraseña"
              type={show ? "text" : "password"}
              icon={<Lock className="h-4.5 w-4.5" />}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              autoComplete="new-password"
              minLength={8}
              autoFocus
              required
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              className="absolute right-3 top-[34px] grid h-9 w-9 place-items-center rounded-xl text-ink-300 hover:text-ink-600"
              aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
            >
              {show ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
            </button>
          </div>
          {pw ? (
            <div className="-mt-2 flex items-center gap-2 px-1">
              <div className="flex flex-1 gap-1">
                {[1, 2, 3].map((n) => (
                  <span key={n} className={"h-1.5 flex-1 rounded-full " + (strength >= n ? (strength === 3 ? "bg-emerald-500" : strength === 2 ? "bg-amber-400" : "bg-rose-400") : "bg-ink-100")} />
                ))}
              </div>
              <span className="text-[11px] font-semibold text-ink-400">{["Muy corta", "Aceptable", "Buena", "Fuerte"][strength]}</span>
            </div>
          ) : null}
          <Input
            label="Repítela"
            type={show ? "text" : "password"}
            icon={<Lock className="h-4.5 w-4.5" />}
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            autoComplete="new-password"
            required
            error={pw2 && pw !== pw2 ? "No coinciden" : null}
          />
          {error ? <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</p> : null}
          <Button type="submit" size="lg" loading={busy} className="w-full" disabled={pw.length < 8 || pw !== pw2}>
            Guardar y entrar
          </Button>
        </form>
      )}
    </Shell>
  );
}
