import React from 'react';
import { Crown, LogIn, PartyPopper } from 'lucide-react';
import { useParty } from '../../party/PartyContext';
import { GAME_NAME } from '../../party/name';

/** Home screen entry for the party game. */
const PartyCard: React.FC = () => {
  const { openHub, session } = useParty();
  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-amber-500/15 via-zinc-900 to-sky-500/15 p-5 sm:p-7">
      <div className="absolute -right-10 -top-10 w-44 h-44 rounded-full bg-amber-400/20 blur-3xl pointer-events-none" />
      <div className="relative flex items-start gap-4">
        <div className="hidden sm:flex w-14 h-14 shrink-0 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 items-center justify-center shadow-lg">
          <PartyPopper className="w-7 h-7 text-zinc-950" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-amber-300">Game night · Teams</div>
          <h2 className="mt-0.5 text-2xl sm:text-3xl font-black text-white tracking-tight">{GAME_NAME}</h2>
          <p className="mt-1.5 text-sm text-zinc-300 leading-relaxed max-w-lg">
            Guess the top survey answers with the family. Everyone joins on their phone, teams are picked at random, then face-offs,
            steals and a lightning round.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openHub('host')}
              disabled={Boolean(session)}
              className="h-11 px-5 rounded-full bg-amber-400 text-zinc-950 font-extrabold text-sm flex items-center gap-2 disabled:opacity-50"
            >
              <Crown className="w-4 h-4" /> Host a game
            </button>
            <button
              type="button"
              onClick={() => openHub('join')}
              disabled={Boolean(session)}
              className="h-11 px-5 rounded-full bg-white/10 border border-white/10 text-white font-bold text-sm flex items-center gap-2 disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" /> Join with a code
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default PartyCard;
