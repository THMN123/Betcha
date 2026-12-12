-- Betcha 009: a record of failed calls to Gemini from Survey Showdown's AI judge. Run after 008. Safe to re-run.
--
-- When Gemini is busy, slow or refuses a request, party-judge writes a row here (which model, the status, the
-- start of Google's reply) before trying the next model. Rows are kept two weeks. Never holds what players typed.
-- Only the Edge Function (service role) can reach it.

create table if not exists public.party_ai_errors (
  at timestamptz not null default now(),
  model text check (length(model) <= 200),
  status int,
  error text check (length(error) <= 80),
  detail text check (length(detail) <= 300)
);
create index if not exists party_ai_errors_at on public.party_ai_errors (at);

alter table public.party_ai_errors enable row level security;
revoke all on public.party_ai_errors from anon, authenticated;

-- As in 008, and now also clears errors older than two weeks.
create or replace function public.party_ai_allow(p_ip text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.party_ai_calls where at < now() - interval '1 hour';
  delete from public.party_ai_errors where at < now() - interval '14 days';
  if (select count(*) from public.party_ai_calls where ip = p_ip and at > now() - interval '10 minutes') >= 60 then
    return false;
  end if;
  insert into public.party_ai_calls (ip) values (p_ip);
  return true;
end;
$$;

revoke all on function public.party_ai_allow(text) from public, anon, authenticated;
grant execute on function public.party_ai_allow(text) to service_role;
