-- Baseline: the schema that was first created in the Supabase dashboard, before migrations were kept in git.
-- Reconstructed from the live database catalogs on 2026-12-30. Safe to run more than once.
-- Not included: books.status and reservations (see 20261222_reservations.sql), and the dashboard-managed
-- rls_auto_enable() event trigger (RLS is enabled explicitly below). The live project also has the
-- "vector" and "unaccent" extensions, which nothing here uses.

create extension if not exists pg_trgm with schema public;

-- ─── Functions used by generated columns ────────────────────────────────────

-- Reduces Cyrillic and Latin transliterations to one comparable key ("Война и мир" ≈ "voina i mir")
create or replace function public.translit_key(input text)
returns text
language sql immutable as $function$
  select regexp_replace(
    regexp_replace(
      -- 5. lettres latines restantes : y/j → i, w → v, q → k, x → ks
      translate(
        -- 4. digraphes latins
        replace(replace(replace(replace(replace(replace(replace(replace(replace(
          -- 3. cyrillique → squelette latin
          translate(
            -- 2. ъ et ь supprimés (translate ne peut pas le faire en ligne)
            replace(replace(
              -- 1. minuscules + accents latins aplatis
              translate(lower(coalesce(input, '')),
                        'àâäéèêëïîôöùûüç',
                        'aaaeeeeiioouuuc'),
            'ъ',''), 'ь',''),
            'абвгдеёжзийклмнопрстуфхцчшщыэюя',
            'abvgdeezziiklmnoprstufhccssieua'
          ),
        'shch','s'),'sch','s'),'sh','s'),'ch','c'),'zh','z'),'kh','h'),'ts','c'),'ya','a'),'yu','u'),
        'yjwqx', 'iivks'
      ),
      '(.)\1+', '\1', 'g'          -- 6. doublons écrasés (nn → n, ee → e)
    ),
    '[^a-z0-9 ]', '', 'g'          -- 7. ponctuation dégagée
  );
$function$;

-- ─── Tables ─────────────────────────────────────────────────────────────────

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  email text not null,
  avatar text,
  city text,
  language text default 'fr',
  genres text[] default '{}',
  bio text,
  wishlist text[] default '{}',
  created_at timestamptz default timezone('utc', now())
);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text,
  image text,
  description text,
  genre text,
  state text,
  type text,
  city text,
  creator_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz default timezone('utc', now()),
  offer_type text,
  delivery text,
  price numeric,
  canonical text,
  match_key text generated always as (public.translit_key(coalesce(canonical, title))) stored
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  book_id uuid references public.books(id) on delete cascade,
  buyer_id uuid not null references public.users(id) on delete cascade,
  seller_id uuid not null references public.users(id) on delete cascade,
  status text default 'active' check (status in ('active', 'completed', 'cancelled')),
  last_message text,
  last_message_at timestamptz default now(),
  created_at timestamptz default now(),
  unique (book_id, buyer_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete cascade,
  content text not null,
  read_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  raw_text text not null,
  title text,
  author text,
  canonical text,
  created_at timestamptz default now(),
  match_key text generated always as (public.translit_key(coalesce(canonical, raw_text))) stored
);

-- Not used by the app yet
create table if not exists public.push_tokens (
  user_id uuid primary key references public.users(id) on delete cascade,
  token text not null,
  platform text check (platform in ('ios', 'android')),
  updated_at timestamptz default now()
);

create table if not exists public.typing_indicators (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  is_typing boolean default false,
  updated_at timestamptz default now(),
  primary key (conversation_id, user_id)
);

create index if not exists books_match_key_trgm_idx on public.books using gin (match_key gin_trgm_ops);
create index if not exists idx_conversations_buyer on public.conversations (buyer_id, last_message_at desc);
create index if not exists idx_conversations_seller on public.conversations (seller_id, last_message_at desc);
create index if not exists idx_messages_conversation on public.messages (conversation_id, created_at desc);
create index if not exists wishlist_items_user_idx on public.wishlist_items (user_id);
create index if not exists wishlist_match_key_trgm_idx on public.wishlist_items using gin (match_key gin_trgm_ops);

-- ─── Functions and triggers ─────────────────────────────────────────────────

create or replace function public.update_conversation_on_message()
returns trigger
language plpgsql security definer as $function$
BEGIN
  UPDATE conversations
  SET
    last_message = NEW.content,
    last_message_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$function$;

drop trigger if exists trigger_update_conversation on public.messages;
create trigger trigger_update_conversation
  after insert on public.messages
  for each row execute function public.update_conversation_on_message();

-- Books matching the current user's wishlist
create or replace function public.match_wishlist(p_threshold double precision default 0.42, p_limit integer default 40)
returns table (book_id uuid, wishlist_item_id uuid, wishlist_label text, score double precision)
language sql stable set search_path to 'public', 'extensions' as $function$
  select * from (
    select distinct on (b.id)
      b.id as book_id,
      w.id as wishlist_item_id,
      coalesce(w.title, w.raw_text) as wishlist_label,
      greatest(
        similarity(b.match_key, w.match_key),
        case
          when length(w.match_key) >= 5
           and (b.match_key like '%' || w.match_key || '%'
             or w.match_key like '%' || b.match_key || '%')
          then 0.85
          else 0
        end
      )::float as score
    from wishlist_items w
    join books b
      on b.creator_id is distinct from w.user_id
     and b.match_key <> ''
    where w.user_id = auth.uid()
      and w.match_key <> ''
    order by b.id, score desc
  ) m
  where m.score > p_threshold
  order by m.score desc
  limit p_limit;
$function$;

-- ─── Grants ─────────────────────────────────────────────────────────────────

grant all on public.users, public.books, public.conversations, public.messages,
  public.wishlist_items, public.push_tokens, public.typing_indicators
  to anon, authenticated, service_role;

-- Participants may only change a conversation's status and a message's read_at
revoke update on public.conversations, public.messages from anon, authenticated;
grant update (status) on public.conversations to authenticated;
grant update (read_at) on public.messages to authenticated;

-- ─── Row-level security ─────────────────────────────────────────────────────

alter table public.users enable row level security;
alter table public.books enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.wishlist_items enable row level security;
alter table public.push_tokens enable row level security;
alter table public.typing_indicators enable row level security;

-- The live project also has duplicates of the users/books policies under other names
-- ("users public read", "users update own", "books public read"…); they are equivalent.
drop policy if exists "Public read users" on public.users;
create policy "Public read users" on public.users for select using (true);
drop policy if exists "Users can insert own profile" on public.users;
create policy "Users can insert own profile" on public.users for insert with check (auth.uid() = id);
drop policy if exists "Users can update own profile" on public.users;
create policy "Users can update own profile" on public.users for update
  using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "Public read books" on public.books;
create policy "Public read books" on public.books for select using (true);
drop policy if exists "Users can insert books" on public.books;
create policy "Users can insert books" on public.books for insert with check (auth.uid() = creator_id);
drop policy if exists "Users can update own books" on public.books;
create policy "Users can update own books" on public.books for update using (auth.uid() = creator_id);
drop policy if exists "Users can delete own books" on public.books;
create policy "Users can delete own books" on public.books for delete using (auth.uid() = creator_id);

drop policy if exists "Users see their own conversations" on public.conversations;
create policy "Users see their own conversations" on public.conversations for select
  using (auth.uid() = buyer_id or auth.uid() = seller_id);
drop policy if exists "Users create conversations as buyer" on public.conversations;
create policy "Users create conversations as buyer" on public.conversations for insert
  with check (auth.uid() = buyer_id);
drop policy if exists "Participants update conversation status" on public.conversations;
create policy "Participants update conversation status" on public.conversations for update
  using (auth.uid() = buyer_id or auth.uid() = seller_id);

drop policy if exists "Users read messages from their conversations" on public.messages;
create policy "Users read messages from their conversations" on public.messages for select
  using (exists (select 1 from public.conversations c
    where c.id = messages.conversation_id and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())));
drop policy if exists "Users send messages in their conversations" on public.messages;
create policy "Users send messages in their conversations" on public.messages for insert
  with check (auth.uid() = sender_id and exists (select 1 from public.conversations c
    where c.id = messages.conversation_id and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())));
drop policy if exists "Users mark messages as read" on public.messages;
create policy "Users mark messages as read" on public.messages for update to authenticated
  using (sender_id <> (select auth.uid()) and exists (select 1 from public.conversations c
    where c.id = messages.conversation_id
      and ((select auth.uid()) = c.buyer_id or (select auth.uid()) = c.seller_id)));

drop policy if exists wishlist_select_own on public.wishlist_items;
create policy wishlist_select_own on public.wishlist_items for select using (auth.uid() = user_id);
drop policy if exists wishlist_insert_own on public.wishlist_items;
create policy wishlist_insert_own on public.wishlist_items for insert with check (auth.uid() = user_id);
drop policy if exists wishlist_update_own on public.wishlist_items;
create policy wishlist_update_own on public.wishlist_items for update using (auth.uid() = user_id);
drop policy if exists wishlist_delete_own on public.wishlist_items;
create policy wishlist_delete_own on public.wishlist_items for delete using (auth.uid() = user_id);

drop policy if exists "Users manage their own push token" on public.push_tokens;
create policy "Users manage their own push token" on public.push_tokens for all using (auth.uid() = user_id);

drop policy if exists "Users see typing in their conversations" on public.typing_indicators;
create policy "Users see typing in their conversations" on public.typing_indicators for select
  using (exists (select 1 from public.conversations c
    where c.id = typing_indicators.conversation_id and (c.buyer_id = auth.uid() or c.seller_id = auth.uid())));
drop policy if exists "Users update their own typing status" on public.typing_indicators;
create policy "Users update their own typing status" on public.typing_indicators for all using (auth.uid() = user_id);

-- ─── Storage ────────────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true), ('books', 'books', true)
on conflict (id) do nothing;

drop policy if exists "avatars: manage own file" on storage.objects;
create policy "avatars: manage own file" on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '.jpg')
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '.jpg');
drop policy if exists "books: manage own files" on storage.objects;
create policy "books: manage own files" on storage.objects for all to authenticated
  using (bucket_id = 'books' and starts_with(name, (select auth.uid())::text || '_'))
  with check (bucket_id = 'books' and starts_with(name, (select auth.uid())::text || '_'));

-- ─── Realtime ───────────────────────────────────────────────────────────────

do $$
declare t text;
begin
  foreach t in array array['conversations', 'messages', 'typing_indicators'] loop
    if not exists (select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
