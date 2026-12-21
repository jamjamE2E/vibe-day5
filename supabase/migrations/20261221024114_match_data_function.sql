create or replace function public.match_data(query_embedding extensions.vector(768), match_count int default 3)
returns table (id bigint, title text, content text, category text, similarity float)
language sql stable
set search_path = ''
as $$
  select d.id, d.title, d.content, c.title, 1 - (d.embedding operator(extensions.<=>) query_embedding)
  from public.data d
  join public.category c on c.id = d.category_id
  where d.embedding is not null
  order by d.embedding operator(extensions.<=>) query_embedding
  limit match_count;
$$;
revoke execute on function public.match_data from public, anon, authenticated;
grant execute on function public.match_data to service_role;
grant select on public.category to service_role;
