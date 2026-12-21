drop policy "anyone can read data" on public.data;

create policy "owner can read own data" on public.data
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "owner can update own data" on public.data
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
