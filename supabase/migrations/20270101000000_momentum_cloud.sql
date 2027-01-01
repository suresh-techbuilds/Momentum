-- MOMENTUM 3.0 cloud identity and workspace snapshot storage.
-- Apply once in the Supabase SQL Editor. RLS ensures each account can access
-- only its own profile and workspace snapshot.

create table if not exists public.momentum_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint momentum_profiles_username_length check (char_length(username) between 3 and 24),
  constraint momentum_profiles_username_format check (username ~ '^[a-zA-Z0-9_]+$')
);

create unique index if not exists momentum_profiles_username_lower_unique
  on public.momentum_profiles (lower(username));

create table if not exists public.momentum_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  constraint momentum_workspaces_payload_object check (jsonb_typeof(payload) = 'object')
);

alter table public.momentum_profiles enable row level security;
alter table public.momentum_workspaces enable row level security;

drop policy if exists "Users can read their own MOMENTUM profile" on public.momentum_profiles;
create policy "Users can read their own MOMENTUM profile"
  on public.momentum_profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can create their own MOMENTUM profile" on public.momentum_profiles;
create policy "Users can create their own MOMENTUM profile"
  on public.momentum_profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own MOMENTUM profile" on public.momentum_profiles;
create policy "Users can update their own MOMENTUM profile"
  on public.momentum_profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can read their own MOMENTUM workspace" on public.momentum_workspaces;
create policy "Users can read their own MOMENTUM workspace"
  on public.momentum_workspaces for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own MOMENTUM workspace" on public.momentum_workspaces;
create policy "Users can create their own MOMENTUM workspace"
  on public.momentum_workspaces for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own MOMENTUM workspace" on public.momentum_workspaces;
create policy "Users can update their own MOMENTUM workspace"
  on public.momentum_workspaces for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update on public.momentum_profiles to authenticated;
grant select, insert, update on public.momentum_workspaces to authenticated;

create or replace function public.set_momentum_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists momentum_profiles_updated_at on public.momentum_profiles;
create trigger momentum_profiles_updated_at
  before update on public.momentum_profiles
  for each row execute function public.set_momentum_updated_at();

drop trigger if exists momentum_workspaces_updated_at on public.momentum_workspaces;
create trigger momentum_workspaces_updated_at
  before update on public.momentum_workspaces
  for each row execute function public.set_momentum_updated_at();
