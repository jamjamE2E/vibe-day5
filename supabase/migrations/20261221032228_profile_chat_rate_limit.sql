-- 자기소개 챗봇: IP별 호출 기록 (서버 함수만 사용)
create table public.profile_chat_log (
  id bigint generated always as identity primary key,
  ip text not null,
  created_at timestamptz not null default now()
);
create index profile_chat_log_ip_time_idx on public.profile_chat_log (ip, created_at);
alter table public.profile_chat_log enable row level security;
revoke all on public.profile_chat_log from anon, authenticated;
grant select, insert, delete on public.profile_chat_log to service_role;
