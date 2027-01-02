import { invoke } from '@tauri-apps/api/core';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '');
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
const SESSION_KEY = 'momentum.supabase.session.v1';
const VERIFIER_KEY = 'momentum.supabase.pkce.verifier.v1';

export interface SupabaseSession {
  access_token: string; refresh_token: string; token_type: string;
  expires_in: number; expires_at: number; user: { id: string; email?: string; user_metadata?: { full_name?: string; name?: string } };
}

function configured() { return Boolean(SUPABASE_URL && KEY); }
function requireConfig() {
  if (!configured()) throw new Error('Supabase is not configured in this build. Add the project URL and publishable key to the build environment.');
}
function encode(bytes: Uint8Array) {
  let raw = '';
  bytes.forEach((value) => { raw += String.fromCharCode(value); });
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
async function pkce() {
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: encode(new Uint8Array(digest)) };
}
function persist(session: Omit<SupabaseSession, 'expires_at'> & { expires_at?: number }) {
  const value = { ...session, expires_at: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in };
  localStorage.setItem(SESSION_KEY, JSON.stringify(value));
  return value as SupabaseSession;
}
async function authPost<T>(path: string, body: unknown): Promise<T> {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message ?? data.msg ?? data.error_description ?? 'Supabase authentication failed.');
  return data as T;
}
async function ensureProfile(session: SupabaseSession) {
  const headers = { apikey: KEY, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' };
  const lookup = await fetch(`${SUPABASE_URL}/rest/v1/momentum_profiles?select=id&id=eq.${session.user.id}`, { headers });
  if (!lookup.ok) throw new Error('Could not load the MOMENTUM account profile.');
  if ((await lookup.json() as unknown[]).length) return;
  const username = `momentum_${session.user.id.replace(/-/g, '').slice(0, 12)}`;
  const insert = await fetch(`${SUPABASE_URL}/rest/v1/momentum_profiles`, {
    method: 'POST', headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ id: session.user.id, username }),
  });
  if (!insert.ok && insert.status !== 409) throw new Error('Could not create the MOMENTUM account profile.');
}
export function isSupabaseConfigured() { return configured(); }

export async function startGoogleSignIn() {
  requireConfig();
  const { verifier, challenge } = await pkce();
  localStorage.setItem(VERIFIER_KEY, verifier);
  const native = '__TAURI_INTERNALS__' in window;
  const redirect = native ? 'momentum://auth/callback' : window.location.origin;
  const url = new URL(`${SUPABASE_URL}/auth/v1/authorize`);
  url.searchParams.set('provider', 'google');
  url.searchParams.set('redirect_to', redirect);
  // Ask Google to show the account-consent screen on each explicit sign-in.
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 's256');
  if (native) {
    try {
      await invoke<void>('open_oauth_url', { url: url.toString() });
    } catch (error) {
      if (error instanceof Error) throw error;
      if (typeof error === 'string' && error.trim()) throw new Error(error);
      if (error && typeof error === 'object') {
        const detail = error as Record<string, unknown>;
        const message = detail.message ?? detail.error ?? detail.details;
        if (typeof message === 'string' && message.trim()) throw new Error(message);
        try {
          const serialized = JSON.stringify(error);
          if (serialized && serialized !== '{}') throw new Error(serialized);
        } catch (serializationError) {
          if (serializationError instanceof Error && serializationError.message !== 'Unknown error') {
            throw serializationError;
          }
        }
      }
      throw new Error('The native Android browser launcher returned an unknown error.');
    }
    return;
  }
  window.location.assign(url.toString());
}

export async function completeGoogleCallback(callback: string): Promise<SupabaseSession> {
  requireConfig();
  const url = new URL(callback);
  const error = url.searchParams.get('error_description') ?? url.searchParams.get('error');
  if (error) throw new Error(error);
  const code = url.searchParams.get('code');
  const verifier = localStorage.getItem(VERIFIER_KEY);
  if (!code || !verifier) throw new Error('Sign-in callback is incomplete. Please try Google sign-in again.');
  const result = await authPost<Omit<SupabaseSession, 'expires_at'>>('token?grant_type=pkce', { auth_code: code, code_verifier: verifier });
  localStorage.removeItem(VERIFIER_KEY);
  const session = persist(result);
  await ensureProfile(session);
  return session;
}

export async function restoreSession(): Promise<SupabaseSession | null> {
  let cached: SupabaseSession | null = null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    cached = JSON.parse(raw) as SupabaseSession;
    if (!cached.access_token || !cached.refresh_token || !cached.user?.id) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    if (cached.expires_at > Math.floor(Date.now() / 1000) + 90) return cached;
    const refreshed = await authPost<Omit<SupabaseSession, 'expires_at'>>('token?grant_type=refresh_token', { refresh_token: cached.refresh_token });
    return persist(refreshed);
  } catch {
    return cached;
  }
}
export async function signOutSession(session: SupabaseSession) {
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}` } });
  } finally {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(VERIFIER_KEY);
  }
}
