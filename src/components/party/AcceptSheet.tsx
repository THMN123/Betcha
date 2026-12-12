import React, { useEffect, useMemo, useState } from 'react';
import { Check, Eye, Gavel } from 'lucide-react';
import Sheet from '../ui/Sheet';
import { score } from '../../party/match';

export interface Candidate {
  idx: number;
  text: string;
  points: number;
}

/**
 * The host rules that an answer the game turned down counts ("results" for "Report Card").
 * Lists the answers it could be, closest first. They're hidden answers, so the list stays covered
 * until the host chooses to look, and it only ever shows on the host's phone.
 */
const AcceptSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  guess: string;
  who?: string;
  question: string;
  candidates: Candidate[];
  onPick: (idx: number) => void;
}> = ({ open, onClose, guess, who, question, candidates, onPick }) => {
  const [peek, setPeek] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  useEffect(() => {
    if (open) {
      setPeek(false);
      setChosen(null);
    }
  }, [open]);
  const sorted = useMemo(
    () => candidates.map((c) => ({ ...c, s: score(guess, c.text) })).sort((a, b) => b.s - a.s || b.points - a.points),
    [candidates, guess]
  );
  const pick = () => {
    if (chosen === null) return;
    onPick(chosen);
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      eyebrow="Host's call"
      title={`Does "${guess}" count?`}
      size="sm"
      footer={
        <div className="grid gap-2">
          <button
            type="button"
            disabled={chosen === null}
            onClick={pick}
            className="w-full py-3.5 rounded-2xl bg-emerald-400 text-zinc-950 font-black text-base disabled:opacity-40 flex items-center justify-center gap-2"
          >
            <Check className="w-5 h-5" /> It counts
          </button>
          <button type="button" onClick={onClose} className="w-full py-3 rounded-2xl text-zinc-400 font-bold">
            No, the strike stands
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-zinc-300">
          {who ? <b className="text-white">{who}</b> : 'They'} said <b className="text-white">"{guess}"</b> to <span className="italic">{question}</span>
        </p>
        <p className="text-xs text-zinc-400">
          Pick the answer on the board it means. The game remembers your call: next time anyone says it for this question, it counts.
        </p>
        {!candidates.length ? (
          <p className="text-sm text-zinc-400">Every answer is already on the board.</p>
        ) : (
          <div className="relative">
            <div className={`grid gap-2 transition ${peek ? '' : 'blur-md select-none pointer-events-none'}`} aria-hidden={!peek}>
              {sorted.map((c) => (
                <button
                  key={c.idx}
                  type="button"
                  onClick={() => setChosen(c.idx)}
                  className={`w-full flex items-center gap-3 rounded-2xl px-4 py-3 text-left border ${
                    chosen === c.idx ? 'bg-emerald-400/15 border-emerald-400 text-white' : 'bg-zinc-800/70 border-transparent text-zinc-100'
                  }`}
                >
                  <span className="flex-1 font-bold uppercase">{c.text}</span>
                  <span className="shrink-0 rounded-lg bg-zinc-700 px-2 py-0.5 text-sm font-black tabular-nums">{c.points}</span>
                </button>
              ))}
            </div>
            {!peek && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-4">
                <button
                  type="button"
                  onClick={() => setPeek(true)}
                  className="h-12 px-5 rounded-full bg-white text-zinc-950 font-black inline-flex items-center gap-2 shadow-xl"
                >
                  <Eye className="w-5 h-5" /> Show me the answers
                </button>
                <span className="text-xs font-semibold text-zinc-300 bg-zinc-950/70 rounded-full px-3 py-1">
                  Only on your phone. Don't let anyone peek!
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
};

/** The host's prompt after a strike: tap to rule the answer counts. */
export const ChallengePrompt: React.FC<{ guess: string; onOpen: () => void; onDismiss: () => void }> = ({ guess, onOpen, onDismiss }) => (
  <div className="mb-3 flex items-center gap-2 rounded-2xl border border-amber-300/30 bg-amber-300/10 pl-3 pr-1.5 py-1.5">
    <Gavel className="w-4 h-4 text-amber-300 shrink-0" />
    <span className="flex-1 min-w-0 text-sm text-amber-100 truncate" title={`Should "${guess}" count?`}>
      Strike: <b className="text-white">"{guess}"</b>
    </span>
    <button type="button" onClick={onDismiss} className="h-9 px-3 rounded-full text-xs font-bold text-zinc-400">
      No
    </button>
    <button type="button" onClick={onOpen} className="h-9 px-4 rounded-full bg-amber-300 text-zinc-950 text-sm font-black">
      It counts?
    </button>
  </div>
);

export default AcceptSheet;
