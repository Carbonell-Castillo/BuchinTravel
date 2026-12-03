"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { FullScreenLoader } from "./ui/Spinner";

/** Muestra el contenido solo con sesión; si no, manda al login y regresa después. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) {
      const next = window.location.pathname + window.location.search;
      router.replace(`/login/?next=${encodeURIComponent(next)}`);
    }
  }, [loading, user, router]);
  if (loading || !user) return <FullScreenLoader label="Verificando tu sesión…" />;
  return <>{children}</>;
}
