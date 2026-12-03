"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, getToken, setToken } from "./api";
import { forgetDevice, registerServiceWorker, syncPush } from "./push";
import type { User } from "./types";

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (data: { name: string; email: string; password: string; invite_code?: string }) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (u: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const token = getToken();
    const done = (u: User | null) => {
      if (!alive) return;
      setUser(u);
      setLoading(false);
    };
    registerServiceWorker();
    if (!token) {
      queueMicrotask(() => done(null));
    } else {
      api<{ user: User }>("auth.php?action=me")
        .then((r) => {
          done(r.user);
          void syncPush(); // refresca este dispositivo y su zona horaria
        })
        .catch(() => done(null));
    }
    const onUnauthorized = () => setUser(null);
    window.addEventListener("bt:unauthorized", onUnauthorized);
    return () => {
      alive = false;
      window.removeEventListener("bt:unauthorized", onUnauthorized);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ token: string; user: User }>("auth.php?action=login", {
      method: "POST",
      body: { email, password },
    });
    setToken(r.token);
    setUser(r.user);
    void syncPush();
    return r.user;
  }, []);

  const register = useCallback(
    async (data: { name: string; email: string; password: string; invite_code?: string }) => {
      const r = await api<{ token: string; user: User }>("auth.php?action=register", {
        method: "POST",
        body: data,
      });
      setToken(r.token);
      setUser(r.user);
      return r.user;
    },
    []
  );

  const logout = useCallback(async () => {
    await forgetDevice().catch(() => {});
    try {
      await api("auth.php?action=logout", { method: "POST" });
    } catch {
      /* da igual: borramos el token local */
    }
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, setUser }),
    [user, loading, login, register, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return ctx;
}
