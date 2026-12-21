create extension if not exists pg_net;

-- 1) 제목/내용이 바뀌면 옛 임베딩을 비운다
create or replace function public.data_clear_embedding()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.title is distinct from old.title or new.content is distinct from old.content then
    new.embedding := null;
  end if;
  return new;
end $$;

create trigger data_clear_embedding
before update on public.data
for each row execute function public.data_clear_embedding();

-- 2) 임베딩이 비어 있으면 embed-data 함수를 비동기로 호출
create or replace function public.data_request_embedding()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://ecgrlvrmmqnwmwnvfjdh.supabase.co/functions/v1/embed-data',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      -- 공개용 anon 키 (embed-data는 비어 있는 임베딩만 채우므로 노출돼도 무방)
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVjZ3JsdnJtbXFud213bnZmamRoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4MDM1NzYsImV4cCI6MjExMzM3OTU3Nn0.qfd6fvJlYQHfOljCFp4aUwEbF2aptPxIGzc1eS4-7Sw'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  return null;
end $$;
revoke execute on function public.data_request_embedding() from public, anon, authenticated;

create trigger data_request_embedding
after insert or update on public.data
for each row when (new.embedding is null)
execute function public.data_request_embedding();

-- 3) 담당자는 제목/내용만 수정 가능 (임베딩·담당자·분류는 직접 못 바꿈)
revoke update on public.data from authenticated;
grant update (title, content) on public.data to authenticated;
