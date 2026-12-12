import React, { useEffect, useRef, useState } from 'react';
import { Zap, EyeOff, Shuffle, Timer, SkipForward, Loader2, Send, Gavel } from 'lucide-react';
import {
  LIGHTNING_SECONDS,
  lightningSlot,
  members,
  type Action,
  type PublicLightningEntry,
  type PublicState,
  type TeamIdx,
} from '../../party/engine';
import { soundFx } from '../../utils/audio';
import { haptics } from '../../native/bridge';
import { Avatar, TEAM, nameOf } from './ui';

interface Props {
  view: PublicState;
  meId: string;
  myTeam: TeamIdx | null;
  isHost: boolean;
  isScreen: boolean;
  act: (a: Action) => void;
  /** Host clock, now. */
  hostNow: number;
  /** Set when the host rejected this player's repeat answer. */
  rejectN: number;
  /** Host: rule that a shown answer that scored nothing counts. */
  onRule?: (player: 0 | 1, slot: number) => void;
}

function total(entries: (PublicLightningEntry | null)[]): number {
  return entries.reduce((s, e) => s + (e?.points ?? 0), 0);
}

const Countdown: React.FC<{ seconds: number; left: number }> = ({ seconds, left }) => {
  const pct = Math.max(0, Math.min(1, left / seconds));
  const urgent = left <= 5;
  return (
    <div className="relative w-24 h-24 mx-auto">
      <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
        <circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r="44"
          fill="none"
          stroke={urgent ? '#f43f5e' : '#34d399'}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={2 * Math.PI * 44}
          strokeDashoffset={2 * Math.PI * 44 * (1 - pct)}
          style={{ transition: 'stroke-dashoffset 0.25s linear' }}
        />
      </svg>
      <div className={`absolute inset-0 flex items-center justify-center text-4xl font-black tabular-nums ${urgent ? 'text-rose-400' : 'text-white'}`}>
        {Math.ceil(Math.max(0, left))}
      </div>
    </div>
  );
};

/** The two players' answers side by side, with points as they're revealed. */
const LightningBoard: React.FC<{ view: PublicState; hideFirst: boolean; big?: boolean; onRule?: (player: 0 | 1, slot: number) => void }> = ({
  view,
  hideFirst,
  big,
  onRule,
}) => {
  const l = view.lightning!;
  const sum = total(l.entries[0]) + total(l.entries[1]);
  // The host may rule a shown answer that scored nothing counts (once answers are being revealed).
  const ruling = onRule && (l.stage === 'r1' || l.stage === 'r2' || l.stage === 'done');
  const cell = (e: PublicLightningEntry | null, hidden: boolean, player: 0 | 1, slot: number) => {
    if (hidden) return <span className="text-zinc-600">••••</span>;
    if (!e) return <span className="text-zinc-600">—</span>;
    const label = e.passed && !e.text ? 'No answer' : e.text;
    return (
      <span className="flex items-center gap-2 min-w-0">
        <span className={`truncate font-bold uppercase ${e.points === 0 ? 'text-zinc-400' : 'text-white'}`}>{label}</span>
        {ruling && e.points === 0 && e.text && !e.passed && (
          <button
            type="button"
            onClick={() => onRule!(player, slot)}
            aria-label="Counts?"
            title="Does it count?"
            className="shrink-0 w-7 h-7 -my-1 rounded-full bg-amber-300/15 border border-amber-300/40 text-amber-200 flex items-center justify-center"
          >
            <Gavel className="w-3.5 h-3.5" />
          </button>
        )}
        {e.points !== undefined && (
          <span className={`ml-auto shrink-0 min-w-[2.5rem] text-center rounded-lg px-1.5 py-0.5 font-black tabular-nums slot-flip ${e.points > 0 ? 'bg-emerald-400 text-zinc-950' : 'bg-zinc-700 text-zinc-300'}`}>
            {e.points}
          </span>
        )}
      </span>
    );
  };
  return (
    <div className="space-y-3">
      <div className={`rounded-3xl bg-zinc-900/80 border border-white/[0.07] overflow-hidden ${big ? 'text-lg' : 'text-sm'}`}>
        <div className="grid grid-cols-2 gap-px bg-white/[0.05] text-[11px] font-bold uppercase tracking-wider text-zinc-400">
          <div className="bg-zinc-900 px-3 py-2 truncate">{nameOf(view, l.players[0])}</div>
          <div className="bg-zinc-900 px-3 py-2 truncate">{nameOf(view, l.players[1])}</div>
        </div>
        {l.questions.map((q, i) => (
          <div key={i} className="border-t border-white/[0.05]">
            <div className="px-3 pt-2 text-xs text-zinc-400 truncate">
              {i + 1}. {q}
            </div>
            <div className="grid grid-cols-2 gap-3 px-3 pb-2 pt-1">
              <div className="min-w-0">{cell(l.entries[0][i], hideFirst, 0, i)}</div>
              <div className="min-w-0">{cell(l.entries[1][i], false, 1, i)}</div>
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className="flex items-end justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Total</span>
          <span className={`font-black tabular-nums ${big ? 'text-5xl' : 'text-3xl'} ${sum >= l.target ? 'text-emerald-300' : 'text-white'}`}>
            {hideFirst ? '•••' : sum}
            <span className="text-base text-zinc-500 font-bold"> / {l.target}</span>
          </span>
        </div>
        <div className="mt-2 h-3 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${sum >= l.target ? 'bg-emerald-400' : 'bg-gradient-to-r from-amber-400 to-rose-400'}`}
            style={{ width: `${hideFirst ? 0 : Math.min(100, (sum / l.target) * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
};

/** The answering player's screen: one question at a time against the clock. */
const HotSeat: React.FC<{ view: PublicState; meId: string; idx: 0 | 1; act: (a: Action) => void; hostNow: number; rejectN: number }> = ({
  view,
  meId,
  idx,
  act,
  hostNow,
  rejectN,
}) => {
  const l = view.lightning!;
  const secs = LIGHTNING_SECONDS[idx];
  const [localStart, setLocalStart] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState<{ slot: number; v: number; text: string; pass: boolean } | null>(null);
  const [rejected, setRejected] = useState(false);
  const doneSent = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  const entries = l.entries[idx];
  const slot = lightningSlot(entries);
  const started = l.startedAt !== null || localStart !== null;
  const elapsed = localStart !== null ? (Date.now() - localStart) / 1000 : l.startedAt !== null ? (hostNow - l.startedAt) / 1000 : 0;
  const left = secs - elapsed;

  // The host took the answer (the game moved on): next question.
  useEffect(() => {
    if (waiting && view.v > waiting.v) {
      setWaiting(null);
      setText('');
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [view.v, waiting]);

  useEffect(() => {
    if (!rejectN) return;
    setWaiting(null);
    setText('');
    setRejected(true);
    haptics.notify('warning');
    soundFx.playStrike();
    const t = setTimeout(() => setRejected(false), 1600);
    return () => clearTimeout(t);
  }, [rejectN]);

  // Resend if the answer seems lost on the way.
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => {
      if (waiting.pass) act({ t: 'lpass', by: meId, slot: waiting.slot });
      else act({ t: 'lanswer', by: meId, slot: waiting.slot, text: waiting.text });
      setWaiting((w) => (w ? { ...w } : w));
    }, 2500);
    return () => clearTimeout(t);
  }, [waiting, act, meId]);

  // Clock: hands over when time is up (the room hears the ticks from the TV or the phones).
  useEffect(() => {
    if (!started) return;
    if (left <= 0 && !doneSent.current) {
      doneSent.current = true;
      act({ t: 'ldone', by: meId });
    }
  }, [left, started, act, meId]);

  if (!started) {
    return (
      <div className="text-center space-y-5 py-6">
        <Zap className="w-14 h-14 mx-auto text-amber-300" />
        <h2 className="text-2xl font-black text-white">You're in the hot seat</h2>
        <p className="text-zinc-300 max-w-sm mx-auto">
          5 questions, <b className="text-white">{secs} seconds</b>. Type the first answer that comes to mind. Stuck? Pass and come back if
          there's time.
          {idx === 1 && ' Repeating an answer from the first player gets a "try again".'}
        </p>
        <button
          type="button"
          onClick={() => {
            setLocalStart(Date.now());
            act({ t: 'lstart', by: meId });
            setTimeout(() => input.current?.focus(), 50);
          }}
          className="w-full h-16 rounded-2xl bg-amber-400 text-zinc-950 text-xl font-black flex items-center justify-center gap-2"
        >
          <Timer className="w-6 h-6" /> Start the clock
        </button>
      </div>
    );
  }

  const submit = (pass: boolean) => {
    if (slot === null || waiting || left <= 0) return;
    const value = text.trim();
    if (!pass && !value) return;
    setWaiting({ slot, v: view.v, text: value, pass });
    if (pass) act({ t: 'lpass', by: meId, slot });
    else act({ t: 'lanswer', by: meId, slot, text: value });
  };

  const answered = entries.filter((e) => e && !e.passed).length;
  return (
    <div className="space-y-4">
      <Countdown seconds={secs} left={left} />
      {slot === null || left <= 0 ? (
        <p className="text-center text-lg font-black text-white">Time! Let's see your answers…</p>
      ) : (
        <>
          <div className="text-center">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Question {slot + 1} of {l.questions.length} · {answered} answered
            </div>
            <h2 className="mt-2 text-2xl font-black text-white leading-snug">{l.questions[slot]}</h2>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(false);
            }}
            className={`flex gap-2 ${rejected ? 'shake' : ''}`}
          >
            <input
              ref={input}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={rejected ? 'Already said. Try again!' : 'Answer'}
              autoComplete="off"
              enterKeyHint="send"
              maxLength={80}
              className={`flex-1 min-w-0 h-14 px-4 rounded-2xl bg-zinc-900 border outline-none text-lg font-semibold text-white placeholder:text-zinc-500 ${
                rejected ? 'border-rose-500 placeholder:text-rose-300' : 'border-white/10 focus:border-white/30'
              }`}
            />
            <button type="submit" disabled={!text.trim() || Boolean(waiting)} className="h-14 px-5 rounded-2xl bg-emerald-400 text-zinc-950 font-black disabled:opacity-40" aria-label="Send answer">
              {waiting && !waiting.pass ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </button>
          </form>
          <button type="button" onClick={() => submit(true)} disabled={Boolean(waiting)} className="w-full h-12 rounded-2xl bg-white/10 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-40">
            <SkipForward className="w-4 h-4" /> Pass
          </button>
        </>
      )}
    </div>
  );
};

const LightningRound: React.FC<Props> = ({ view, meId, myTeam, isHost, isScreen, act, hostNow, rejectN, onRule }) => {
  const l = view.lightning!;
  const team = l.team;
  const [p1, p2] = l.players;
  const teamName = view.teams[team].name;

  if (l.stage === 'pick') {
    const list = members(view, team);
    const mine = myTeam === team && !isScreen;
    return (
      <div className="space-y-4">
        <div className={`rounded-3xl border p-5 text-center ${TEAM[team].soft} ${TEAM[team].border}`}>
          <Zap className={`w-10 h-10 mx-auto ${TEAM[team].text}`} />
          <h2 className="mt-2 text-2xl font-black text-white">Lightning round</h2>
          <p className="text-sm text-zinc-300">
            <b className={TEAM[team].text}>{teamName}</b> play for the win. Two players, 5 questions each, {LIGHTNING_SECONDS[0]} and{' '}
            {LIGHTNING_SECONDS[1]} seconds. {l.target} points together wins.
          </p>
        </div>
        {mine ? (
          <>
            <p className="text-sm font-bold text-white">Who's playing? Pick the first and second player.</p>
            <div className="grid gap-2">
              {list.map((p) => (
                <div key={p.id} className="flex items-center gap-3 rounded-2xl bg-zinc-900/80 border border-white/[0.06] p-2 pr-2">
                  <Avatar name={p.name} avatar={p.avatar} size={36} />
                  <span className="flex-1 min-w-0 font-bold text-white truncate">{p.name}</span>
                  {([0, 1] as const).map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => act({ t: 'lpick', by: meId, slot, id: p.id })}
                      className={`h-10 px-3 rounded-xl text-sm font-extrabold ${
                        l.players[slot] === p.id ? `${TEAM[team].solid} text-zinc-950` : 'bg-white/10 text-white'
                      }`}
                    >
                      {slot === 0 ? '1st' : '2nd'}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="text-center text-sm text-zinc-400">{teamName} are choosing their two players…</p>
        )}
        {isHost && (
          <button type="button" onClick={() => act({ t: 'lrandom' })} className="w-full h-12 rounded-2xl bg-white/10 text-white font-bold flex items-center justify-center gap-2">
            <Shuffle className="w-4 h-4" /> Pick two at random
          </button>
        )}
      </div>
    );
  }

  const answering: 0 | 1 = l.stage === 'p2' || l.stage === 'r2' ? 1 : 0;
  // Player 2 must not see or hear player 1's answers until it's their turn.
  if (!isScreen && meId === p2 && p1 !== p2 && (l.stage === 'p1' || l.stage === 'r1')) {
    const revealDone = l.stage === 'r1' && l.shown >= l.questions.length;
    return (
      <div className="text-center space-y-5 py-8">
        <EyeOff className="w-14 h-14 mx-auto text-sky-300" />
        <h2 className="text-2xl font-black text-white">Don't look!</h2>
        <p className="text-zinc-300 max-w-sm mx-auto">
          <b className="text-white">{nameOf(view, p1)}</b> is answering first. Step out of the room until they're done: you mustn't
          hear their answers or see them on the TV.
        </p>
        {revealDone && (
          <button type="button" onClick={() => act({ t: 'lnext' })} className="w-full h-16 rounded-2xl bg-sky-400 text-zinc-950 text-xl font-black">
            I'm back: my turn
          </button>
        )}
      </div>
    );
  }

  const myTurn = !isScreen && l.players[answering] === meId && (l.stage === 'p1' || l.stage === 'p2');
  if (myTurn) return <HotSeat key={l.stage} view={view} meId={meId} idx={answering} act={act} hostNow={hostNow} rejectN={rejectN} />;

  const live = l.stage === 'p1' || l.stage === 'p2';
  const secs = LIGHTNING_SECONDS[answering];
  const left = l.startedAt !== null ? secs - (hostNow - l.startedAt) / 1000 : secs;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Zap className="w-6 h-6 text-amber-300 shrink-0" />
        <p className="text-sm text-zinc-300 flex-1">
          {live ? (
            <>
              <b className="text-white">{nameOf(view, l.players[answering])}</b>{' '}
              {l.startedAt === null ? 'is getting ready…' : 'is answering. Shh, no help!'}
            </>
          ) : l.stage === 'r1' || l.stage === 'r2' ? (
            <>Let's see how {nameOf(view, l.players[answering])} did…</>
          ) : null}
        </p>
        {live && l.startedAt !== null && (
          <span className={`text-3xl font-black tabular-nums ${left <= 5 ? 'text-rose-400' : 'text-white'}`}>{Math.max(0, Math.ceil(left))}</span>
        )}
      </div>
      {/* While player 2 answers, player 1's answers stay covered on every shared screen (the TV above all). */}
      <LightningBoard view={view} hideFirst={l.stage === 'p2' && p1 !== p2} big={isScreen} onRule={onRule} />
      {l.stage === 'r1' && l.shown >= l.questions.length && p1 !== p2 && (
        isHost ? (
          <button type="button" onClick={() => act({ t: 'lnext' })} className="w-full h-14 rounded-2xl bg-sky-400 text-zinc-950 font-black text-lg">
            Bring in {nameOf(view, p2)}
          </button>
        ) : (
          <p className="text-center text-sm text-zinc-400">Call {nameOf(view, p2)} back in!</p>
        )
      )}
      {l.stage === 'r1' && l.shown >= l.questions.length && p1 === p2 && (isHost || meId === p1) && (
        <button type="button" onClick={() => act({ t: 'lnext' })} className="w-full h-14 rounded-2xl bg-sky-400 text-zinc-950 font-black text-lg">
          Second half
        </button>
      )}
    </div>
  );
};

export { LightningBoard };
export default LightningRound;
