import React from 'react';
import { Hand, X as XIcon, ArrowRight, Trophy, Sparkles } from 'lucide-react';
import { members, other, type Action, type PublicState, type TeamIdx } from '../../party/engine';
import { AnswerBox, TEAM, nameOf } from './ui';

interface Props {
  view: PublicState;
  meId: string;
  myTeam: TeamIdx | null;
  isHost: boolean;
  isScreen: boolean;
  act: (a: Action) => void;
}

/** Three strike marks; filled ones light up red. */
export const Strikes: React.FC<{ count: number; big?: boolean }> = ({ count, big }) => (
  <div className="flex items-center justify-center gap-2" aria-label={`${count} of 3 strikes`}>
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className={`${big ? 'w-11 h-11' : 'w-8 h-8'} rounded-xl border-2 flex items-center justify-center transition-all ${
          i < count ? 'border-rose-500 bg-rose-500/20 text-rose-400 strike-in' : 'border-white/10 text-white/10'
        }`}
      >
        <XIcon className={big ? 'w-7 h-7' : 'w-5 h-5'} strokeWidth={4} />
      </span>
    ))}
  </div>
);

const AnswerSlot: React.FC<{
  rank: number;
  answer: { text: string; points: number } | null;
  wonBy: TeamIdx | null;
  multiplier: number;
  /** Turn over now, after this many ms (so the card lands with its ding); null: no animation. */
  flip: number | null;
  big?: boolean;
}> = ({ rank, answer, wonBy, multiplier, flip, big }) => {
  if (!answer) {
    return (
      <li
        className={`${big ? 'h-16' : 'h-11'} rounded-2xl bg-gradient-to-b from-zinc-800 to-zinc-900 border border-white/[0.07] flex items-center justify-center`}
      >
        <span className={`${big ? 'w-10 h-10 text-xl' : 'w-7 h-7 text-sm'} rounded-full bg-zinc-950/80 border border-white/10 flex items-center justify-center font-black text-zinc-400`}>
          {rank}
        </span>
      </li>
    );
  }
  const unclaimed = wonBy === null;
  return (
    <li
      style={flip ? { animationDelay: `${flip}ms` } : undefined}
      className={`${big ? 'h-16' : 'h-11'} rounded-2xl border flex items-stretch overflow-hidden ${flip !== null ? 'slot-flip' : ''} ${
        unclaimed ? 'bg-zinc-900/60 border-white/[0.06]' : `${TEAM[wonBy].soft} ${TEAM[wonBy].border}`
      }`}
    >
      <span className={`w-1.5 shrink-0 ${unclaimed ? 'bg-zinc-700' : TEAM[wonBy].solid}`} />
      <span className={`flex-1 min-w-0 flex items-center px-3 font-extrabold uppercase tracking-wide truncate ${big ? 'text-xl' : 'text-[15px]'} ${unclaimed ? 'text-zinc-400' : 'text-white'}`}>
        {answer.text}
      </span>
      <span
        className={`shrink-0 flex items-center justify-center px-3 font-black tabular-nums ${big ? 'text-2xl min-w-[4rem]' : 'text-lg min-w-[3.25rem]'} ${
          unclaimed ? 'text-zinc-500 bg-white/[0.02]' : 'text-white bg-black/25'
        }`}
      >
        {answer.points * multiplier}
      </span>
    </li>
  );
};

/** The question and the answer board. */
export const RoundBoard: React.FC<{ view: PublicState; flip: { idx: number; delay: number; key: number } | null; big?: boolean }> = ({
  view,
  flip,
  big,
}) => {
  const r = view.round!;
  const twoCols = r.answers.length > 4;
  return (
    <div className="space-y-3">
      <div className={`rounded-3xl bg-gradient-to-br from-emerald-500/10 via-zinc-900 to-indigo-500/10 border border-white/[0.08] ${big ? 'p-8' : 'px-5 py-4'}`}>
        <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300/90">
          {r.suddenDeath ? 'Sudden death · top answer wins' : 'We surveyed 100 people'}
        </div>
        <h2 className={`mt-1.5 font-black text-white leading-snug ${big ? 'text-4xl' : 'text-xl sm:text-2xl'}`}>{r.question}</h2>
      </div>
      <ol className={`grid gap-1.5 ${twoCols ? 'sm:grid-cols-2' : ''} ${big && twoCols ? 'grid-cols-2' : ''}`}>
        {r.answers.map((a, i) => (
          <AnswerSlot
            key={flip?.idx === i ? `${i}-${flip.key}` : i}
            rank={i + 1}
            answer={a}
            wonBy={r.wonBy[i]}
            multiplier={r.multiplier}
            flip={flip?.idx === i ? flip.delay : null}
            big={big}
          />
        ))}
      </ol>
      {view.judging ? <Checking view={view} big={big} /> : (view.phase === 'play' || view.phase === 'steal') && <Strikes count={r.strikes} big={big} />}
    </div>
  );
};

/** While the AI judge looks at an answer the game's own judge couldn't place (a sentence, a local word). */
const Checking: React.FC<{ view: PublicState; big?: boolean }> = ({ view, big }) => (
  <div className={`flex items-center justify-center gap-3 rounded-2xl border border-emerald-300/25 bg-emerald-300/[0.07] ${big ? 'py-5 text-2xl' : 'py-3 text-sm'}`}>
    <Sparkles className={`${big ? 'w-7 h-7' : 'w-4 h-4'} text-emerald-300 animate-pulse`} />
    <span className="text-zinc-200 min-w-0 truncate">
      Checking the survey for <b className="text-white">"{view.judging!.text}"</b>
      <span className="checking-dots" />
    </span>
  </div>
);

const Panel: React.FC<{ children: React.ReactNode; tone?: TeamIdx | null; className?: string }> = ({ children, tone, className = '' }) => (
  <div
    className={`rounded-3xl border p-4 ${tone === null || tone === undefined ? 'bg-zinc-900/80 border-white/[0.07]' : `${TEAM[tone].soft} ${TEAM[tone].border}`} ${className}`}
  >
    {children}
  </div>
);

/** What this phone can do right now (bottom of the screen). */
export const RoundActions: React.FC<Props> = ({ view, meId, myTeam, isHost, isScreen, act }) => {
  const r = view.round!;
  const v = view.v;
  const teamName = (t: TeamIdx | null) => (t === null ? '' : view.teams[t].name);

  if (isScreen) return null;

  // The AI judge is looking at an answer: nobody types until it has decided.
  if (view.judging && ['faceoff', 'play', 'steal'].includes(view.phase)) {
    const team = view.players.find((p) => p.id === view.judging!.by)?.team ?? null;
    return (
      <Panel tone={team}>
        <p className="text-center text-sm text-zinc-300">
          <b className="text-white">{nameOf(view, view.judging.by)}</b> said <b className="text-white">"{view.judging.text}"</b>
        </p>
        <p className="mt-1 text-center text-xs font-bold uppercase tracking-[0.18em] text-emerald-300 animate-pulse">Survey says…</p>
      </Panel>
    );
  }

  if (view.phase === 'faceoff') {
    const [a, b] = r.face;
    const iAmUp = r.face.includes(meId);
    const vs = (
      <div className="flex items-center justify-center gap-3 text-sm font-bold">
        <span className={TEAM[0].text}>{nameOf(view, a)}</span>
        <span className="text-zinc-500 text-xs font-black">VS</span>
        <span className={TEAM[1].text}>{nameOf(view, b)}</span>
      </div>
    );
    if (!r.buzzedBy) {
      if (iAmUp) {
        return (
          <div className="space-y-3">
            {vs}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                act({ t: 'buzz', by: meId });
              }}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && act({ t: 'buzz', by: meId })}
              className="buzz-button w-full h-28 rounded-[2rem] bg-gradient-to-b from-rose-500 to-rose-700 text-white text-4xl font-black tracking-wider flex items-center justify-center gap-3 select-none"
            >
              <Hand className="w-9 h-9" /> BUZZ
            </button>
            <p className="text-center text-xs text-zinc-400">Know a top answer? Buzz first, then type it.</p>
          </div>
        );
      }
      return (
        <Panel>
          {vs}
          <p className="mt-2 text-center text-sm text-zinc-400">Face-off! First to buzz gets to answer.</p>
        </Panel>
      );
    }
    const up = r.faceTurn;
    const upTeam = view.players.find((p) => p.id === up)?.team ?? null;
    const first = r.faceTries[0];
    if (up === meId) {
      return (
        <Panel tone={upTeam}>
          <p className="text-sm font-bold text-white mb-2">
            {first ? `${nameOf(view, first.by)} said "${first.text}". Can you beat it?` : 'You buzzed first! Your answer:'}
          </p>
          <AnswerBox version={v} onSubmit={(text) => act({ t: 'answer', by: meId, text })} tone={upTeam === 1 ? 'sky' : 'amber'} />
        </Panel>
      );
    }
    return (
      <Panel tone={upTeam}>
        {vs}
        <p className="mt-2 text-center text-sm text-zinc-300">
          <b className="text-white">{nameOf(view, up)}</b> {first ? 'is answering now…' : 'buzzed first and is answering…'}
        </p>
      </Panel>
    );
  }

  if (view.phase === 'decide') {
    const t = r.control!;
    if (myTeam === t) {
      return (
        <Panel tone={t}>
          <p className="text-center text-base font-black text-white">You won the face-off!</p>
          <p className="text-center text-sm text-zinc-300 mb-3">Play this question, or pass it to {teamName(other(t))}?</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => act({ t: 'decide', by: meId, play: true })} className={`h-14 rounded-2xl ${TEAM[t].solid} text-zinc-950 font-black text-lg`}>
              Play
            </button>
            <button type="button" onClick={() => act({ t: 'decide', by: meId, play: false })} className="h-14 rounded-2xl bg-white/10 text-white font-black text-lg">
              Pass
            </button>
          </div>
        </Panel>
      );
    }
    return (
      <Panel tone={t}>
        <p className="text-center text-sm text-zinc-300">
          <b className={TEAM[t].text}>{teamName(t)}</b> won the face-off and are deciding to play or pass…
        </p>
      </Panel>
    );
  }

  if (view.phase === 'play') {
    const t = r.control!;
    const left = r.answers.filter((a) => a === null).length;
    if (myTeam === t) {
      const up = r.up;
      return (
        <Panel tone={t}>
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-sm font-bold text-white">
              Your turn · {left} {left === 1 ? 'answer' : 'answers'} left
            </p>
            <p className="text-xs text-zinc-300 truncate">
              Up: <b className="text-white">{up === meId ? 'you' : nameOf(view, up)}</b>
            </p>
          </div>
          <AnswerBox version={v} onSubmit={(text) => act({ t: 'answer', by: meId, text })} tone={t === 1 ? 'sky' : 'amber'} placeholder="Talk it over, then type" />
          <p className="mt-2 text-xs text-zinc-400">Anyone on {teamName(t)} can type. 3 wrong answers and the other team can steal.</p>
        </Panel>
      );
    }
    return (
      <Panel tone={myTeam}>
        <p className="text-center text-sm text-zinc-300">
          <b className={TEAM[t].text}>{teamName(t)}</b> are answering. {myTeam !== null ? 'Think of an answer: you might get to steal!' : ''}
        </p>
      </Panel>
    );
  }

  if (view.phase === 'steal') {
    const thief = other(r.control!);
    if (myTeam === thief) {
      return (
        <Panel tone={thief} className="steal-glow">
          <p className="text-center text-lg font-black text-white">Steal!</p>
          <p className="text-center text-sm text-zinc-300 mb-3">
            One answer to win all <b className="text-white">{r.bank}</b> points. Agree on it together first.
          </p>
          <AnswerBox version={v} onSubmit={(text) => act({ t: 'answer', by: meId, text })} tone={thief === 1 ? 'sky' : 'amber'} label="Steal" placeholder="Your team's answer" />
        </Panel>
      );
    }
    return (
      <Panel tone={thief}>
        <p className="text-center text-sm text-zinc-300">
          Three strikes! <b className={TEAM[thief].text}>{teamName(thief)}</b> are huddling to steal {r.bank} points…
        </p>
      </Panel>
    );
  }

  if (view.phase === 'roundEnd') {
    const w = r.winner!;
    const last = r.suddenDeath || r.no >= view.settings.rounds;
    const tie = view.teams[0].score === view.teams[1].score;
    const nextLabel = r.suddenDeath
      ? view.settings.lightning
        ? 'Lightning round'
        : 'Final scores'
      : last
        ? tie
          ? 'Sudden death'
          : view.settings.lightning
            ? 'Lightning round'
            : 'Final scores'
        : `Round ${r.no + 1}`;
    return (
      <Panel tone={w}>
        <p className="text-center text-lg font-black text-white flex items-center justify-center gap-2">
          <Trophy className={`w-5 h-5 ${TEAM[w].text}`} /> {teamName(w)} {r.suddenDeath ? 'win the sudden death!' : `take ${r.bank} points`}
        </p>
        {isHost ? (
          <button type="button" onClick={() => act({ t: 'nextRound' })} className="mt-3 w-full h-14 rounded-2xl bg-emerald-400 text-zinc-950 font-black text-lg flex items-center justify-center gap-2">
            {nextLabel} <ArrowRight className="w-5 h-5" />
          </button>
        ) : (
          <p className="mt-1 text-center text-sm text-zinc-400">Next up: {nextLabel}. Waiting for the host…</p>
        )}
      </Panel>
    );
  }
  return null;
};

/** Who is playing this round, under the board. */
export const TeamLine: React.FC<{ view: PublicState; team: TeamIdx }> = ({ view, team }) => (
  <p className="text-xs text-zinc-500 truncate">
    <span className={TEAM[team].text}>{view.teams[team].name}:</span> {members(view, team).map((p) => p.name).join(', ')}
  </p>
);
