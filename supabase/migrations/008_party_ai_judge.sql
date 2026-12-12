-- Betcha 008: Survey Showdown's AI judge (the party-judge Edge Function). Run after 007. Safe to re-run.
--
-- When the game's built-in judge would give a strike, the host's phone asks party-judge, which asks Google's
-- Gemini whether the answer means one of the survey's answers ("to wake up" = "Get Out Of Bed").
--
-- * party_ai_verdicts: every verdict, so the same answer to the same question is answered from here next time
--   (instant, and it saves the free Gemini allowance).
-- * party_ai_calls / party_ai_allow: a per-connection limit, so nobody can use up the allowance for everyone.
-- Only the Edge Function (service role) can reach either table.

-- An earlier draft let hosts rule answers in by hand and share them; that's gone.
drop function if exists public.party_learn(text, text, text);
drop function if exists public.party_shared_aliases();
drop table if exists public.party_aliases;

create table if not exists public.party_ai_verdicts (
  question text not null check (length(question) between 1 and 300),
  -- The survey's answers (sha-256 of them, lowercased, joined with |): a verdict is for that exact board.
  answers_hash text not null check (length(answers_hash) = 64),
  guess text not null check (length(guess) between 1 and 80),
  -- The survey answer it means, or null for no match.
  answer text check (length(answer) <= 80),
  model text,
  created_at timestamptz not null default now(),
  primary key (question, answers_hash, guess)
);

create table if not exists public.party_ai_calls (
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists party_ai_calls_ip_at on public.party_ai_calls (ip, at);

alter table public.party_ai_verdicts enable row level security;
alter table public.party_ai_calls enable row level security;
-- No policies: only the Edge Function (service role) reads and writes them.
revoke all on public.party_ai_verdicts, public.party_ai_calls from anon, authenticated;

-- Counts a call to Gemini from one connection; false once it has made 60 in 10 minutes (a family game makes far fewer).
create or replace function public.party_ai_allow(p_ip text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.party_ai_calls where at < now() - interval '1 hour';
  if (select count(*) from public.party_ai_calls where ip = p_ip and at > now() - interval '10 minutes') >= 60 then
    return false;
  end if;
  insert into public.party_ai_calls (ip) values (p_ip);
  return true;
end;
$$;

revoke all on function public.party_ai_allow(text) from public, anon, authenticated;
grant execute on function public.party_ai_allow(text) to service_role;
