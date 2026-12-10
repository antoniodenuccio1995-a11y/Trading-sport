-- Area creatore (v1.15): chi può vedere la control room del creatore.
-- La tabella contiene solo l'id dell'account del proprietario, inserito a mano (mai nel repository).
-- Nessuno può scriverla dall'app: solo il proprietario del database (SQL) la modifica.

create table if not exists public.ta_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.ta_admins enable row level security;

-- ognuno può solo sapere se lui stesso è nell'elenco
create policy ta_admins_self on public.ta_admins for select to authenticated using ((select auth.uid()) = user_id);

-- risposta sì/no per l'account collegato (usata dall'app per mostrare la voce di menu)
create or replace function public.ta_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.ta_admins a where a.user_id = (select auth.uid()));
$$;

revoke all on function public.ta_is_admin() from public, anon;
grant execute on function public.ta_is_admin() to authenticated;
