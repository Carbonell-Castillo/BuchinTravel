"use client";

import { Backpack, Compass } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { Suspense, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtRange } from "@/lib/dates";
import { useCoverStyle } from "@/lib/covers";
import { Button, buttonClass } from "@/components/ui/Button";
import { Flag, TripIcon } from "@/components/ui/Bits";
import { FullScreenLoader } from "@/components/ui/Spinner";
import { Logo } from "@/components/Logo";

interface Preview {
  id: number;
  name: string;
  start_date: string | null;
  end_date: string | null;
  cover: string | null;
  cover_photo: string | null;
  emoji: string | null;
  owner_name: string;
  destinations: { country_code: string; city: string | null }[];
  role: "editor" | "viewer";
  full: boolean;
  already_member: boolean;
}

function JoinInner() {
  const params = useSearchParams();
  const code = (params.get("code") ?? "").toLowerCase();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const cover = useCoverStyle(preview, "card");

  useEffect(() => {
    if (loading) return;
    if (!code) {
      queueMicrotask(() => setError("Falta el código de invitación en el enlace."));
      return;
    }
    api<Preview>(`members.php?action=preview&code=${encodeURIComponent(code)}`)
      .then(setPreview)
      .catch((e: ApiError) => setError(e.message));
  }, [code, loading, user]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await api<{ trip_id: number }>("members.php?action=join", { method: "POST", body: { code } });
      router.replace(`/trip/?id=${r.trip_id}`);
    } catch (e) {
      setError((e as ApiError).message);
      setBusy(false);
    }
  };

  if (loading || (!preview && !error)) return <FullScreenLoader label="Abriendo invitación…" />;

  const next = encodeURIComponent(`/join/?code=${code}`);
  const countries = Array.from(new Set(preview?.destinations.map((d) => d.country_code) ?? []));

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <Logo className="mb-8" />
      <motion.div initial={{ opacity: 0, y: 20, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="card w-full max-w-md overflow-hidden">
        {preview ? (
          <>
            <div className="relative h-52 p-5" style={cover.style}>
              {cover.photo ? null : <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:18px_18px]" />}
              <motion.div className="absolute right-5 top-5 grid h-14 w-14 place-items-center rounded-2xl bg-white/20 text-white ring-1 ring-white/30 backdrop-blur-md" animate={{ rotate: [0, 8, 0], y: [0, -6, 0] }} transition={{ duration: 4, repeat: Infinity }}>
                <TripIcon value={preview.emoji} className="h-7 w-7" />
              </motion.div>
              <div className="absolute bottom-5 left-5 right-5 text-white">
                <p className="text-sm font-semibold text-white/80">{preview.owner_name} te invita a</p>
                <h1 className="truncate text-3xl font-bold drop-shadow">{preview.name}</h1>
              </div>
            </div>
            <div className="p-6">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-ink-700">{fmtRange(preview.start_date, preview.end_date)}</span>
                <span className="flex gap-1">
                  {countries.map((c) => (
                    <Flag key={c} code={c} size={14} />
                  ))}
                </span>
              </div>
              <p className="mt-3 text-sm text-ink-400">
                Podrás {preview.role === "editor" ? "ver y editar" : "ver"} vuelos, boletos, itinerario, lugares y notas del viaje.
              </p>

              {error ? <p className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}

              <div className="mt-6">
                {preview.already_member ? (
                  <Link href={`/trip/?id=${preview.id}`} className={buttonClass("primary", "lg", "w-full")}>
                    Ya estás dentro · Abrir viaje
                  </Link>
                ) : preview.full ? (
                  <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Este viaje ya está completo.</p>
                ) : user ? (
                  <Button size="lg" className="w-full" loading={busy} onClick={join}>
                    <Backpack className="h-5 w-5" /> Unirme como {user.name.split(" ")[0]}
                  </Button>
                ) : (
                  <div className="flex flex-col gap-2">
                    <Link href={`/register/?next=${next}`} className={buttonClass("primary", "lg", "w-full")}>
                      Crear cuenta y unirme
                    </Link>
                    <Link href={`/login/?next=${next}`} className={buttonClass("secondary", "lg", "w-full")}>
                      Ya tengo cuenta
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="p-8 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-brand-50 text-brand-500">
              <Compass className="h-8 w-8" strokeWidth={1.8} />
            </div>
            <h1 className="mt-3 text-xl font-bold">Invitación no disponible</h1>
            <p className="mt-2 text-sm text-ink-400">{error}</p>
            <Link href="/trips/" className={buttonClass("secondary", "md", "mt-6")}>
              Ir a mis viajes
            </Link>
          </div>
        )}
      </motion.div>
    </div>
  );
}

export default function JoinPage() {
  return (
    <Suspense fallback={<FullScreenLoader label="Abriendo invitación…" />}>
      <JoinInner />
    </Suspense>
  );
}
