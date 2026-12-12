-- Betcha 008: Survey Showdown learns the answers hosts say count.
-- Run after 007. Safe to re-run.
--
-- When a host overrules a strike ("results" counts for "Report Card"), their phone remembers it, and
-- if they are signed in it also records it here. Once two or more different hosts have accepted the
-- same answer for the same question, every game accepts it automatically.
--
-- * Only hosts signed in with a real account (not an anonymous guest session) can add one, as themselves,
--   through party_learn (one vote per host).
-- * Nobody can read who voted: party_shared_aliases returns only the answers two or more hosts agree on.

create table if not exists public.party_aliases (
  question text not null check (length(question) between 3 and 300),
  answer text not null check (length(answer) between 1 and 80),
  alias text not null check (length(alias) between 1 and 80),
  host uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (question, answer, alias, host)
);

alter table public.party_aliases enable row level security;
-- No policies: the table is only reached through the two functions below.
revoke all on public.party_aliases from anon, authenticated;

create or replace function public.party_learn(p_question text, p_answer text, p_alias text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  -- Real accounts only: anonymous guest sessions are free to make, so they could outvote everyone.
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'sign in to share answers';
  end if;
  p_question := lower(btrim(p_question));
  p_answer := btrim(p_answer);
  p_alias := lower(btrim(p_alias));
  if length(p_question) not between 3 and 300 or length(p_answer) not between 1 and 80 or length(p_alias) not between 1 and 80 then
    raise exception 'bad answer';
  end if;
  -- A generous daily limit, so one account can't flood the list.
  if (select count(*) from public.party_aliases where host = uid and created_at > now() - interval '1 day') >= 200 then
    return;
  end if;
  insert into public.party_aliases (question, answer, alias, host)
  values (p_question, p_answer, p_alias, uid)
  on conflict do nothing;
end;
$$;

create or replace function public.party_shared_aliases()
returns table (question text, answer text, alias text, hosts integer)
language sql
stable
security definer
set search_path = ''
as $$
  select a.question, a.answer, a.alias, count(*)::integer as hosts
  from public.party_aliases a
  group by a.question, a.answer, a.alias
  having count(*) >= 2
  order by count(*) desc
  limit 20000;
$$;

revoke all on function public.party_learn(text, text, text) from public, anon;
grant execute on function public.party_learn(text, text, text) to authenticated;
revoke all on function public.party_shared_aliases() from public;
grant execute on function public.party_shared_aliases() to anon, authenticated;
