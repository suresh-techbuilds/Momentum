# MOMENTUM 3.0 — Supabase cloud schema

This migration defines the account profile and per-user workspace snapshot tables.

## Apply the schema

1. Open the Supabase project for MOMENTUM.
2. Open **SQL Editor** and create a new query.
3. Paste the contents of `supabase/migrations/20270101000000_momentum_cloud.sql`.
4. Run it and confirm both tables exist under **Table Editor**:
   - `momentum_profiles`
   - `momentum_workspaces`

## Security model

- Both tables have Row Level Security enabled.
- Every row is scoped to the authenticated Supabase user ID.
- The browser/mobile/desktop client must use only the public publishable key.
- Never put a Supabase secret/service-role key in the app or GitHub build variables.
- Workspace writes should use the revision value for optimistic concurrency. If a revision changes between read and write, the client must pull and reconcile rather than silently replacing another device's newer changes.

## OAuth redirect

The native app callback will use `momentum://auth/callback`. Add this exact URL to **Authentication → URL Configuration → Redirect URLs** after the native callback implementation is in place. Keep the existing Google provider callback URL unchanged; that URL is Google's return endpoint into Supabase, not the app's return URL.

The web preview should use its own deployed origin as an allowed redirect URL.
