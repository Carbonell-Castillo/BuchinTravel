"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { Eye, EyeOff, Lock, Mail, Plane, User as UserIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useMounted } from "@/components/ui/hooks";
import { useAuth } from "@/lib/auth";
import { ApiError } from "@/lib/api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import { Logo } from "@/components/Logo";

export function safeNext(fallback = "/trips/"): string {
  if (typeof window === "undefined") return fallback;
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : fallback;
}

function inviteFromNext(): string | undefined {
  const n = safeNext("");
  const m = n.match(/[?&]code=([a-z0-9]+)/);
  return m?.[1];
}

// Fotos de Wikimedia Commons (licencias libres)
const POSTCARDS = [
  { photo: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/La_Tour_Eiffel_vue_de_la_Tour_Saint-Jacques%2C_Paris_ao%C3%BBt_2014_(2).jpg/500px-La_Tour_Eiffel_vue_de_la_Tour_Saint-Jacques%2C_Paris_ao%C3%BBt_2014_(2).jpg", place: "París", x: "8%", y: "16%", r: -8, d: 0 },
  { photo: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/ae/Kiyomizu-dera%2C_Kyoto%2C_November_2016_-02.jpg/500px-Kiyomizu-dera%2C_Kyoto%2C_November_2016_-02.jpg", place: "Kioto", x: "62%", y: "10%", r: 7, d: 0.4 },
  { photo: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/4f/Sobrevuelos_CDMX_HJ2A4913_(25514321687)_(cropped).jpg/500px-Sobrevuelos_CDMX_HJ2A4913_(25514321687)_(cropped).jpg", place: "CDMX", x: "14%", y: "62%", r: 5, d: 0.8 },
  { photo: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d8/Cancun_Strand_Luftbild_(22143397586).jpg/500px-Cancun_Strand_Luftbild_(22143397586).jpg", place: "Cancún", x: "64%", y: "58%", r: -6, d: 1.2 },
];

export function Hero() {
  return (
    <div className="relative hidden overflow-hidden bg-[linear-gradient(150deg,#ff7a55_0%,#f95d35_40%,#9d174d_100%)] lg:block">
      <div className="absolute inset-0 opacity-30 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:28px_28px]" />
      {/* Ruta punteada con avión */}
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 600 800" preserveAspectRatio="none" fill="none">
        <motion.path
          d="M40 700 C 160 520, 120 380, 300 360 S 520 220, 560 60"
          stroke="white"
          strokeOpacity="0.55"
          strokeWidth="2.5"
          strokeDasharray="2 12"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 2.4, ease: "easeInOut" }}
        />
      </svg>
      <motion.div
        className="absolute -translate-x-1/2 -translate-y-1/2 text-4xl"
        initial={{ left: "7%", top: "88%", rotate: 10 }}
        animate={{
          left: ["7%", "22%", "50%", "78%", "94%"],
          top: ["88%", "62%", "45%", "30%", "7%"],
          rotate: [10, 0, 20, 0, 10],
        }}
        transition={{ duration: 9, repeat: Infinity, ease: "easeInOut", repeatDelay: 1 }}
      >
        <Plane className="h-9 w-9 fill-white text-white drop-shadow-lg" />
      </motion.div>
      {POSTCARDS.map((p) => (
        <motion.div
          key={p.place}
          className="absolute rounded-2xl bg-white/95 p-3 pb-2 shadow-lift"
          style={{ left: p.x, top: p.y, rotate: p.r }}
          initial={{ opacity: 0, y: 30, scale: 0.9 }}
          animate={{ opacity: 1, y: [0, -10, 0], scale: 1 }}
          transition={{
            opacity: { delay: p.d, duration: 0.5 },
            scale: { delay: p.d, duration: 0.5 },
            y: { delay: p.d, duration: 5, repeat: Infinity, ease: "easeInOut" },
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.photo} alt={p.place} className="h-24 w-28 rounded-xl bg-sand-100 object-cover" />
          <p className="mt-1.5 text-center font-display text-sm font-semibold text-ink-700">{p.place}</p>
        </motion.div>
      ))}
      <div className="absolute inset-x-0 bottom-0 p-12 text-white">
        <h2 className="max-w-md text-4xl font-bold leading-tight">Todo tu viaje, en orden y en un solo lugar.</h2>
        <p className="mt-3 max-w-md text-white/80">
          Vuelos, boletos, hospedaje, el plan de cada día y los lugares para comer, en tu mapa. Compártelo con tu acompañante y vivan el viaje día a día.
        </p>
      </div>
    </div>
  );
}

export function AuthScreen({ mode }: { mode: "login" | "register" }) {
  const { user, loading, login, register } = useAuth();
  const mounted = useMounted();
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace(safeNext());
  }, [loading, user, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await login(email, password);
      else await register({ name, email, password, invite_code: inviteFromNext() });
      router.replace(safeNext());
    } catch (err) {
      const a = err as ApiError;
      setError({ msg: a.message, field: a.field });
      setBusy(false);
    }
  };

  const otherHref = (mode === "login" ? "/register/" : "/login/") + (mounted ? window.location.search : "");

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <Hero />
      <div className="relative flex flex-col">
        {/* Encabezado móvil */}
        <div className="relative overflow-hidden bg-[linear-gradient(150deg,#ff7a55_0%,#f95d35_45%,#9d174d_100%)] px-6 pb-16 pt-10 text-white lg:hidden">
          <div className="absolute inset-0 opacity-25 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]" />
          <motion.div className="absolute right-6 top-8" animate={{ x: [0, 12, 0], y: [0, -8, 0], rotate: [0, 6, 0] }} transition={{ duration: 6, repeat: Infinity }}>
            <Plane className="h-11 w-11 fill-white/90 text-white drop-shadow-lg" />
          </motion.div>
          <Logo light />
          <h1 className="relative mt-8 text-3xl font-bold leading-tight">
            {mode === "login" ? "¡Hola de nuevo, viajero!" : "Empieza a planear tu viaje"}
          </h1>
        </div>

        <div className="-mt-8 flex flex-1 items-start justify-center px-4 pb-10 lg:mt-0 lg:items-center lg:px-10">
          <motion.form
            onSubmit={submit}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="card relative w-full max-w-md p-6 sm:p-8 lg:shadow-none lg:ring-0 lg:bg-transparent"
          >
            <div className="mb-7 hidden lg:block">
              <Logo />
              <h1 className="mt-8 text-3xl font-bold text-ink-900">
                {mode === "login" ? "¡Hola de nuevo, viajero!" : "Crea tu cuenta"}
              </h1>
              <p className="mt-1.5 text-ink-400">
                {mode === "login" ? "Inicia sesión para ver tu viaje." : "Gratis y en menos de un minuto."}
              </p>
            </div>

            <div className="flex flex-col gap-4">
              {mode === "register" ? (
                <Input
                  label="Tu nombre"
                  icon={<UserIcon className="h-4.5 w-4.5" />}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="¿Cómo te llamas?"
                  autoComplete="name"
                  required
                  error={error?.field === "name" ? error.msg : null}
                />
              ) : null}
              <Input
                label="Correo"
                type="email"
                icon={<Mail className="h-4.5 w-4.5" />}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@correo.com"
                autoComplete="email"
                inputMode="email"
                required
                error={error?.field === "email" ? error.msg : null}
              />
              <div className="relative">
                <Input
                  label="Contraseña"
                  type={show ? "text" : "password"}
                  icon={<Lock className="h-4.5 w-4.5" />}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Mínimo 8 caracteres" : "••••••••"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  minLength={mode === "register" ? 8 : undefined}
                  required
                  error={error?.field === "password" ? error.msg : null}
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

              {mode === "login" ? (
                <Link
                  href={`/forgot/${email ? `?email=${encodeURIComponent(email)}` : ""}`}
                  className="-mt-2 self-end text-sm font-semibold text-brand-600 hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </Link>
              ) : null}

              {error && !["name", "email", "password"].includes(error.field ?? "") ? (
                <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {error.msg}
                </motion.p>
              ) : null}

              <Button type="submit" size="lg" loading={busy} className="mt-2 w-full">
                {mode === "login" ? "Entrar" : "Crear cuenta"}
              </Button>
            </div>

            <p className="mt-6 text-center text-sm text-ink-400">
              {mode === "login" ? "¿Aún no tienes cuenta? " : "¿Ya tienes cuenta? "}
              <Link href={otherHref} className="font-semibold text-brand-600 hover:underline">
                {mode === "login" ? "Regístrate" : "Inicia sesión"}
              </Link>
            </p>
          </motion.form>
        </div>
      </div>
    </div>
  );
}
