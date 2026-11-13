"use client";
import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from "react";
import { api, getToken, setToken } from "@/lib/api";
import type { Me } from "@/lib/types";

interface Ctx { me: Me | null; ready: boolean; login: (email: string, password: string) => Promise<Me>; register: (b: { email: string; password: string; full_name: string }) => Promise<Me>; logout: () => void }
const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);

  const load = useCallback(async () => {
    if (!getToken()) { setMe(null); setReady(true); return null; }
    try { const m = await api<Me>("/me"); setMe(m); return m; }
    catch { setToken(null); setMe(null); return null; }
    finally { setReady(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const login = async (email: string, password: string) => {
    const r = await api<{ token: string }>("/auth/login", { method: "POST", json: { email, password } });
    setToken(r.token);
    return (await load())!;
  };
  const register = async (b: { email: string; password: string; full_name: string }) => {
    const r = await api<{ token: string }>("/auth/register", { method: "POST", json: b });
    setToken(r.token);
    return (await load())!;
  };
  const logout = () => { setToken(null); setMe(null); };
  return <AuthCtx.Provider value={{ me, ready, login, register, logout }}>{children}</AuthCtx.Provider>;
}
