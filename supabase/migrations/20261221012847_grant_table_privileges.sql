-- data: logged-in users may read/update (RLS limits to own rows); no truncate for API roles
revoke truncate on public.data from anon, authenticated;
grant select, update on public.data to authenticated;

-- category, text: public read as intended by their existing policies
grant select on public.category to anon, authenticated;
grant select on public.text to anon, authenticated;
