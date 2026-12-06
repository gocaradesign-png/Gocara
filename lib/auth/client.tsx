"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import type { User, UserSession } from "./types.ts";

export interface SessionContextValue {
  user: User | null;
  session: UserSession | null;
  isLoading: boolean;
  signIn: (credentials: { email?: string; password?: string; isGuest?: boolean }) => Promise<{ ok: boolean; error?: string }>;
  signUp: (credentials: { email: string; password: string; name?: string }) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | undefined>(undefined);

export function AuthClientProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<UserSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
        setSession(data.session ?? null);
      } else {
        setUser(null);
        setSession(null);
      }
    } catch {
      setUser(null);
      setSession(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initSession() {
      try {
        const res = await fetch("/api/auth/session", {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json();
          if (cancelled) return;
          setUser(data.user ?? null);
          setSession(data.session ?? null);
        } else {
          setUser(null);
          setSession(null);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
          setSession(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void initSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(
    async (credentials: { email?: string; password?: string; isGuest?: boolean }) => {
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(credentials),
        });

        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || "Failed to sign in" };
        }

        setUser(data.user);
        await fetchSession();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Network error" };
      }
    },
    [fetchSession],
  );

  const signUp = useCallback(
    async (credentials: { email: string; password: string; name?: string }) => {
      try {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(credentials),
        });

        const data = await res.json();
        if (!res.ok) {
          return { ok: false, error: data.error || "Failed to sign up" };
        }

        setUser(data.user);
        await fetchSession();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : "Network error" };
      }
    },
    [fetchSession],
  );

  const signOut = useCallback(async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setSession(null);
    }
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      user,
      session,
      isLoading,
      signIn,
      signUp,
      signOut,
      refresh: fetchSession,
    }),
    [user, session, isLoading, signIn, signUp, signOut, fetchSession],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used within an AuthClientProvider");
  }
  return context;
}
