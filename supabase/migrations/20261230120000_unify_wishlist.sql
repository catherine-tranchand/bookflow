-- One wishlist: books hearted on the book page now live in wishlist_items, next to free-text wishes.
-- Run it BEFORE releasing the app code that uses wishlist_items.book_id. Safe to run more than once.
-- users.wishlist is kept (no longer read) so already-installed builds keep working; drop it later.
begin;

-- If the book is deleted, the wish stays as a plain title
alter table public.wishlist_items
  add column if not exists book_id uuid references public.books(id) on delete set null;

create unique index if not exists wishlist_items_user_book_key
  on public.wishlist_items (user_id, book_id);

-- Copy existing hearts
insert into public.wishlist_items (user_id, book_id, raw_text, title, author, canonical)
select u.id, b.id, b.title, b.title, b.author, b.canonical
from public.users u
join public.books b on b.id::text = any (u.wishlist)
on conflict (user_id, book_id) do nothing;

-- Same matching as before, plus: a hearted book always matches itself
create or replace function public.match_wishlist(p_threshold double precision default 0.42, p_limit integer default 40)
returns table (book_id uuid, wishlist_item_id uuid, wishlist_label text, score double precision)
language sql stable set search_path to 'public', 'extensions' as $function$
  select * from (
    select distinct on (b.id)
      b.id as book_id,
      w.id as wishlist_item_id,
      coalesce(w.title, w.raw_text) as wishlist_label,
      case
        when w.book_id = b.id then 1
        when w.match_key = '' or b.match_key = '' then 0
        else greatest(
          similarity(b.match_key, w.match_key),
          case
            when length(w.match_key) >= 5
             and (b.match_key like '%' || w.match_key || '%'
               or w.match_key like '%' || b.match_key || '%')
            then 0.85
            else 0
          end
        )
      end::float as score
    from wishlist_items w
    join books b on b.creator_id is distinct from w.user_id
    where w.user_id = auth.uid()
    order by b.id, score desc
  ) m
  where m.score > p_threshold
  order by m.score desc
  limit p_limit;
$function$;

commit;
