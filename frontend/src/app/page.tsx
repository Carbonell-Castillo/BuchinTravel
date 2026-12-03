"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { FullScreenLoader } from "@/components/ui/Spinner";

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading) router.replace(user ? "/trips/" : "/login/");
  }, [loading, user, router]);
  return <FullScreenLoader label="Preparando tu equipaje…" />;
}
