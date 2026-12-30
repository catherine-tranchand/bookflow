-- Search by title or author in either alphabet: "Tolstoy" finds "Толстой", and the reverse.
-- Every word typed must appear in the title or author, exactly or nearly ("Dostoyevsky" / "Достоевский").
create or replace function public.search_books(p_query text, p_limit integer default 50)
returns setof public.books
language sql stable set search_path to 'public', 'extensions' as $function$
  with typed as (
    select n, lower(word) as word
    from regexp_split_to_table(p_query, '\s+') with ordinality as t(word, n)
    where translit_key(word) <> ''
  ),
  -- Each word as typed, and read as a French spelling: "Pouchkine" = "Pushkine", "Tchekhov" = "Chekhov"
  words as (
    select n, translit_key(word) as word from typed
    union
    select n, translit_key(replace(replace(replace(replace(word, 'tch', '#'), 'ch', 'sh'), '#', 'ch'), 'ou', 'u'))
    from typed
  ),
  candidates as (
    select b.id, translit_key(concat_ws(' ', b.title, b.author, b.canonical)) as key
    from books b
    where b.status in ('available', 'reserved')
  ),
  word_scores as (
    select c.id, w.n,
      max(case
        when c.key like '%' || w.word || '%' then 1
        -- Short words are too easy to confuse: exact only
        when length(w.word) >= 5 then word_similarity(w.word, c.key)
        else 0
      end) as score
    from candidates c cross join words w
    group by c.id, w.n
  ),
  scored as (
    select id, min(score) as score from word_scores group by id
  )
  select b.*
  from scored s join books b on b.id = s.id
  where s.score >= 0.5
  order by s.score desc, b.created_at desc
  limit p_limit;
$function$;

revoke all on function public.search_books(text, integer) from public;
grant execute on function public.search_books(text, integer) to anon, authenticated;

-- Guests and members browse the catalogue
grant select on public.books to anon, authenticated;
