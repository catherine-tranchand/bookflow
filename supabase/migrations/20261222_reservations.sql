-- BookFlow: reservations (request → owner accepts → both confirm the handover)
-- Safe to run more than once. Run it in Supabase → SQL Editor.

-- 1. Book availability
alter table public.books
  add column if not exists status text not null default 'available';

do $$ begin
  alter table public.books
    add constraint books_status_check
    check (status in ('available', 'reserved', 'given', 'sold'));
exception when duplicate_object then null; end $$;

-- 2. Reservations
create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  requester_id uuid not null references public.users(id) on delete cascade,
  owner_id uuid not null references public.users(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  status text not null default 'pending',
  requester_confirmed boolean not null default false,
  owner_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> owner_id)
);

-- Only one live reservation per book
create unique index if not exists one_active_reservation_per_book
  on public.reservations(book_id)
  where status in ('pending', 'accepted');

alter table public.reservations enable row level security;

-- Participants can read; nobody writes directly — all changes go through the functions below
drop policy if exists "participants can read" on public.reservations;
drop policy if exists "requester can create" on public.reservations;
drop policy if exists "participants can update" on public.reservations;

create policy "participants can read"
  on public.reservations for select
  using (auth.uid() in (requester_id, owner_id));

-- 3. Functions (security definer: they update books.status, which requesters can't do themselves)

-- Ask to reserve a book
create or replace function public.request_reservation(p_book_id uuid, p_conversation_id uuid default null)
returns public.reservations
language plpgsql security definer set search_path = public as $$
declare
  b public.books;
  r public.reservations;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;

  select * into b from public.books where id = p_book_id;
  if not found then raise exception 'Livre introuvable'; end if;
  if b.creator_id = auth.uid() then raise exception 'Tu ne peux pas réserver ton propre livre'; end if;
  if b.status <> 'available' then raise exception 'Ce livre n''est plus disponible'; end if;

  insert into public.reservations (book_id, requester_id, owner_id, conversation_id)
  values (p_book_id, auth.uid(), b.creator_id, p_conversation_id)
  returning * into r;
  return r;
exception when unique_violation then
  raise exception 'Ce livre a déjà une demande de réservation en cours';
end $$;

-- Owner accepts or declines a pending request
create or replace function public.respond_reservation(p_reservation_id uuid, p_accept boolean)
returns public.reservations
language plpgsql security definer set search_path = public as $$
declare r public.reservations;
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  if not found or r.owner_id <> auth.uid() then raise exception 'Action non autorisée'; end if;
  if r.status <> 'pending' then raise exception 'Cette demande a déjà été traitée'; end if;

  update public.reservations
    set status = case when p_accept then 'accepted' else 'declined' end, updated_at = now()
    where id = r.id returning * into r;

  if p_accept then
    update public.books set status = 'reserved' where id = r.book_id;
  end if;
  return r;
end $$;

-- Either side cancels a pending or accepted reservation; the book becomes available again
create or replace function public.cancel_reservation(p_reservation_id uuid)
returns public.reservations
language plpgsql security definer set search_path = public as $$
declare r public.reservations;
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  if not found or auth.uid() not in (r.requester_id, r.owner_id) then raise exception 'Action non autorisée'; end if;
  if r.status not in ('pending', 'accepted') then raise exception 'Cette réservation est déjà terminée'; end if;

  update public.reservations set status = 'cancelled', updated_at = now()
    where id = r.id returning * into r;
  update public.books set status = 'available' where id = r.book_id and status = 'reserved';
  return r;
end $$;

-- Each side confirms the book was handed over; when both have, the deal is completed
create or replace function public.confirm_handover(p_reservation_id uuid)
returns public.reservations
language plpgsql security definer set search_path = public as $$
declare r public.reservations;
begin
  select * into r from public.reservations where id = p_reservation_id for update;
  if not found or auth.uid() not in (r.requester_id, r.owner_id) then raise exception 'Action non autorisée'; end if;
  if r.status <> 'accepted' then raise exception 'La réservation doit d''abord être acceptée'; end if;

  update public.reservations set
    requester_confirmed = requester_confirmed or auth.uid() = r.requester_id,
    owner_confirmed     = owner_confirmed     or auth.uid() = r.owner_id,
    updated_at = now()
  where id = r.id returning * into r;

  if r.requester_confirmed and r.owner_confirmed then
    update public.reservations set status = 'completed', updated_at = now()
      where id = r.id returning * into r;
    update public.books
      set status = case when offer_type = 'vente' then 'sold' else 'given' end
      where id = r.book_id;
  end if;
  return r;
end $$;

revoke all on function public.request_reservation(uuid, uuid) from public, anon;
revoke all on function public.respond_reservation(uuid, boolean) from public, anon;
revoke all on function public.cancel_reservation(uuid) from public, anon;
revoke all on function public.confirm_handover(uuid) from public, anon;
grant execute on function public.request_reservation(uuid, uuid) to authenticated;
grant execute on function public.respond_reservation(uuid, boolean) to authenticated;
grant execute on function public.cancel_reservation(uuid) to authenticated;
grant execute on function public.confirm_handover(uuid) to authenticated;
