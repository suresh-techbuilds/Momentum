import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { SupabaseSession } from './supabaseClient';
import { completeGoogleCallback, isSupabaseConfigured, restoreSession, signOutSession, startGoogleSignIn } from './supabaseClient';

interface AuthValue {
  session: SupabaseSession | null; loading: boolean; configured: boolean; error: string | null;
  signIn: () => Promise<void>; signOut: () => Promise<void>; clearError: () => void;
}
const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<SupabaseSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleCallback = useCallback(async (url: string) => {
    try { setSession(await completeGoogleCallback(url)); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : 'Google sign-in failed.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void restoreSession().then((value) => { if (active) setSession(value); })
      .finally(() => { if (active) setLoading(false); });

    const deepLink = window.__TAURI__?.deepLink;
    if (deepLink) {
      void deepLink.getCurrent().then((urls) => {
        const callback = urls?.find((url) => url.startsWith('momentum://auth/callback'));
        if (active && callback) void handleCallback(callback);
      }).catch(() => undefined);
      void deepLink.onOpenUrl((urls) => {
        const callback = urls.find((url) => url.startsWith('momentum://auth/callback'));
        if (callback) void handleCallback(callback);
      }).then((stop) => { unlisten = stop; if (!active) stop(); }).catch(() => undefined);
    } else if (window.location.search.includes('code=')) {
      void handleCallback(window.location.href);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    return () => { active = false; unlisten?.(); };
  }, [handleCallback]);

  const signIn = useCallback(async () => {
    setError(null); setLoading(true);
    try { await startGoogleSignIn(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not start Google sign-in.'); setLoading(false); }
  }, []);
  const signOut = useCallback(async () => {
    if (session) await signOutSession(session);
    setSession(null); setError(null);
  }, [session]);
  const clearError = useCallback(() => setError(null), []);
  const value = useMemo(() => ({ session, loading, configured: isSupabaseConfigured(), error, signIn, signOut, clearError }),
    [session, loading, error, signIn, signOut, clearError]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider.');
  return value;
}
