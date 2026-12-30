-- Hide users.email from other users.
-- Run only after the app code stops doing select(*) on users (see PROFILE_COLUMNS in lib/supabase.js):
-- older builds would fail to load the profile.
begin;

revoke select on public.users from anon, authenticated;
grant select (id, username, avatar, city, language, genres, bio) on public.users to anon;
grant select (id, username, avatar, city, language, genres, bio, wishlist, created_at)
  on public.users to authenticated;

commit;
