import React from 'react';
import { Crown, LogIn, Moon } from 'lucide-react';
import { useParty } from '../../party/PartyContext';
import { MAFIA_NAME } from '../../mafia/name';

/** Home screen entry for Midnight Mafia. */
const MafiaCard: React.FC = () => {
  const { openHub, session } = useParty();
  return (
    <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-br from-indigo-950 via-zinc-900 to-rose-950/60 p-5 sm:p-7">
      <div className="absolute -right-8 -top-8 w-40 h-40 rounded-full bg-indigo-300/15 blur-3xl pointer-events-none" />
      <div className="absolute right-6 top-5 text-4xl opacity-80 pointer-events-none" aria-hidden="true">
        🌙
      </div>
      <div className="relative flex items-start gap-4">
        <div className="hidden sm:flex w-14 h-14 shrink-0 rounded-2xl bg-gradient-to-br from-rose-500 to-violet-600 items-center justify-center shadow-lg">
          <Moon className="w-7 h-7 text-white" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-[0.18em] text-rose-300">Game night · Secret roles · New</div>
          <h2 className="mt-0.5 text-2xl sm:text-3xl font-black text-white tracking-tight">{MAFIA_NAME}</h2>
          <p className="mt-1.5 text-sm text-zinc-300 leading-relaxed max-w-lg">
            Who's Mafia? Your phones deal the roles and narrate the night. Bluff, accuse and vote, and every morning a twist card changes
            the rules. 4 or more players, no account needed.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openHub('host', undefined, 'mafia')}
              disabled={Boolean(session)}
              className="h-11 px-5 rounded-full bg-rose-500 text-white font-extrabold text-sm flex items-center gap-2 disabled:opacity-50"
            >
              <Crown className="w-4 h-4" /> Host a game
            </button>
            <button
              type="button"
              onClick={() => openHub('join', undefined, 'mafia')}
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

export default MafiaCard;
