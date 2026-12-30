-- 20261222_reservations.sql relied on Supabase granting table access by default, which newer
-- versions no longer do: in a rebuilt database, participants could not read their reservations.
-- No effect on the live project, which already has these grants. RLS still limits which rows are visible.
grant select on public.reservations to authenticated;
grant all on public.reservations to service_role;
