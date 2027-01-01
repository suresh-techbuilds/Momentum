import { BrandMark } from '@/components/BrandMark';
import { useAuth } from '@/services/authContext';

export function AuthPage() {
  const { loading, configured, error, signIn, clearError } = useAuth();
  return (
    <main className="welcome-screen">
      <section className="welcome-content" aria-labelledby="auth-title">
        <div className="welcome-brand-lockup"><div className="welcome-brand-icon"><BrandMark size={38} /></div><span>MOMENTUM</span></div>
        <p className="welcome-eyebrow">Your workspace, across devices</p>
        <h1 id="auth-title">One account.<br /><span>One direction.</span></h1>
        <p className="welcome-copy">Sign in to connect your tasks and goals across your devices. Your workspace stays available locally, and changes can sync when you are online.</p>
        {!configured && <p className="notice-banner champagne" role="alert">Cloud sign-in is not configured in this build. Add the Supabase URL and publishable key to the build environment.</p>}
        {error && <div className="notice-banner champagne" role="alert"><p>{error}</p><button type="button" className="btn btn-ghost" onClick={clearError}>Dismiss</button></div>}
        <button type="button" className="welcome-cta" disabled={!configured || loading} onClick={() => void signIn()}>
          {loading ? 'Connecting…' : 'Continue with Google'}
        </button>
        <p className="welcome-footnote">Sign-in is handled by Google through Supabase. MOMENTUM does not ask for your Google password.</p>
      </section>
    </main>
  );
}
