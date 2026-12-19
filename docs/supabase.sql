-- Pace accounts: one backup row per user, readable and writable only by that user.
-- Run this once in Supabase → SQL Editor → New query → Run.

create table if not exists public.pace_state (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb       not null,
  updated_at timestamptz not null default now()
);

alter table public.pace_state enable row level security;

drop policy if exists "own row: read"   on public.pace_state;
drop policy if exists "own row: insert" on public.pace_state;
drop policy if exists "own row: update" on public.pace_state;
drop policy if exists "own row: delete" on public.pace_state;

create policy "own row: read"   on public.pace_state for select using (auth.uid() = user_id);
create policy "own row: insert" on public.pace_state for insert with check (auth.uid() = user_id);
create policy "own row: update" on public.pace_state for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own row: delete" on public.pace_state for delete using (auth.uid() = user_id);
