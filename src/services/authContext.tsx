import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseSession } from './supabaseClient';
import { getCurrent, onOpenUrl } from '@tauri-apps/plugin-deep-link';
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
  const authOperationRef = useRef(0);
  const callbackInFlightRef = useRef<{ url: string; operation: number; promise: Promise<void> } | null>(null);
  const handledCallbackUrlsRef = useRef(new Set<string>());

  const handleCallback = useCallback((url: string): Promise<void> => {
    // Tauri may deliver a cold-start callback through both getCurrent() and
    // onOpenUrl(). Never exchange the same one-time PKCE code twice.
    if (handledCallbackUrlsRef.current.has(url)) {
      return callbackInFlightRef.current?.url === url
        ? callbackInFlightRef.current.promise
        : Promise.resolve();
    }
    handledCallbackUrlsRef.current.add(url);

    const operation = ++authOperationRef.current;
    setLoading(true);
    const pending = (async () => {
      try {
        const nextSession = await completeGoogleCallback(url);
        if (operation === authOperationRef.current) {
          setSession(nextSession);
          setError(null);
        }
      } catch (e) {
        if (operation === authOperationRef.current) {
          setError(e instanceof Error ? e.message : 'Google sign-in failed.');
        }
      } finally {
        if (operation === authOperationRef.current) setLoading(false);
        if (callbackInFlightRef.current?.operation === operation) callbackInFlightRef.current = null;
      }
    })();
    callbackInFlightRef.current = { url, operation, promise: pending };
    return pending;
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    const restoreOperation = authOperationRef.current;

    void restoreSession().then((value) => {
      // A newer OAuth callback owns the auth state if it began during restore.
      if (active && authOperationRef.current === restoreOperation) setSession(value);
    }).finally(() => {
      if (active && authOperationRef.current === restoreOperation) setLoading(false);
    });

    const isNativeTauri = '__TAURI_INTERNALS__' in window;
    if (isNativeTauri) {
      void getCurrent().then((urls) => {
        const callback = urls?.find((url) => url.toString().startsWith('momentum://auth/callback'));
        if (active && callback) void handleCallback(callback.toString());
      }).catch((e) => {
        if (active) setError(e instanceof Error ? `Could not read the Google sign-in callback: ${e.message}` : 'Could not read the Google sign-in callback.');
      });
      void onOpenUrl((urls) => {
        const callback = urls.find((url) => url.toString().startsWith('momentum://auth/callback'));
        if (callback) void handleCallback(callback.toString());
      }).then((stop) => { unlisten = stop; if (!active) stop(); }).catch((e) => {
        if (active) setError(e instanceof Error ? `Could not listen for the Google sign-in callback: ${e.message}` : 'Could not listen for the Google sign-in callback.');
      });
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
