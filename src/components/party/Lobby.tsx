import React, { useState } from 'react';
import { Share2, Copy, Shuffle, Play, MonitorPlay, UserMinus, ArrowLeftRight, Users, PencilLine } from 'lucide-react';
import { isOnline, members, type Action, type PublicState, type TeamIdx } from '../../party/engine';
import { partyInviteUrl, type PartyGame } from '../../party/PartyContext';
import { MAFIA_NAME } from '../../mafia/name';
import { copyText, nativeShare } from '../../native/bridge';
import { isNativeApp } from '../../native/platform';
import { useApp } from '../../context/AppContext';
import { Avatar, QR, TEAM, GAME_NAME } from './ui';
import Sheet from '../ui/Sheet';

interface Props {
  view: PublicState;
  meId: string;
  isHost: boolean;
  isScreen: boolean;
  /** The host's clock (for who's online). */
  now: number;
  act: (a: Action) => void;
  /** Change this player's own name (tap your own name). */
  onRename?: () => void;
}

export const InviteCard: React.FC<{ code: string; big?: boolean; game?: PartyGame }> = ({ code, big, game = 'showdown' }) => {
  const { showToast } = useApp();
  const url = partyInviteUrl(code, game);
  const title = game === 'mafia' ? MAFIA_NAME : GAME_NAME;
  const share = async () => {
    const text = `Join our ${title} game! Code: ${code}`;
    if (isNativeApp && (await nativeShare({ title, text, url }))) return;
    if (!isNativeApp && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch {
        /* closed or unsupported: copy instead */
      }
    }
    if (await copyText(`${text}\n${url}`)) showToast('Invite link copied', 'success');
  };
  return (
    <div className={`rounded-3xl bg-zinc-900/80 border border-white/[0.07] p-5 flex flex-col items-center text-center ${big ? 'sm:flex-row sm:text-left sm:gap-8' : ''}`}>
      <QR text={url} size={big ? 220 : 168} />
      <div className={big ? 'mt-4 sm:mt-0' : 'mt-4'}>
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-zinc-400">Game code</div>
        <div className={`font-black text-white tracking-[0.25em] ${big ? 'text-6xl' : 'text-5xl'}`}>{code}</div>
        <p className="mt-1 text-sm text-zinc-400">Scan, or open Betcha → {title} → Join</p>
        {!big && (
          <div className="mt-4 flex gap-2 justify-center">
            <button type="button" onClick={share} className="h-11 px-5 rounded-full bg-white text-zinc-950 font-extrabold text-sm flex items-center gap-2">
              <Share2 className="w-4 h-4" /> Invite
            </button>
            <button
              type="button"
              onClick={async () => (await copyText(code)) && showToast('Code copied', 'success')}
              className="h-11 px-4 rounded-full bg-white/10 text-white font-bold text-sm flex items-center gap-2"
            >
              <Copy className="w-4 h-4" /> Copy code
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/** Host-only: remove someone, or move them to the other team. */
const PlayerMenu: React.FC<{ view: PublicState; id: string | null; onClose: () => void; act: (a: Action) => void; meId: string; onRename?: () => void }> = ({
  view,
  id,
  onClose,
  act,
  meId,
  onRename,
}) => {
  const p = view.players.find((x) => x.id === id);
  return (
    <Sheet open={Boolean(p)} onClose={onClose} title={p?.name} eyebrow="Player" size="sm">
      {p && (
        <div className="grid gap-2">
          {p.id === meId && onRename && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRename();
              }}
              className="h-12 rounded-2xl bg-zinc-800 text-white font-bold flex items-center justify-center gap-2"
            >
              <PencilLine className="w-4 h-4" /> Change my name
            </button>
          )}
          {p.team !== null && !p.screen && (
            <button
              type="button"
              onClick={() => {
                act({ t: 'moveTeam', id: p.id });
                onClose();
              }}
              className="h-12 rounded-2xl bg-zinc-800 text-white font-bold flex items-center justify-center gap-2"
            >
              <ArrowLeftRight className="w-4 h-4" /> Move to {view.teams[p.team === 0 ? 1 : 0].name}
            </button>
          )}
          {p.id !== view.hostId && (
            <button
              type="button"
              onClick={() => {
                act({ t: 'remove', id: p.id });
                onClose();
              }}
              className="h-12 rounded-2xl bg-rose-500/15 text-rose-300 font-bold flex items-center justify-center gap-2"
            >
              <UserMinus className="w-4 h-4" /> Remove from the game
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
};

const PlayerChip: React.FC<{ view: PublicState; id: string; now: number; meId: string; onTap?: () => void }> = ({ view, id, now, meId, onTap }) => {
  const p = view.players.find((x) => x.id === id)!;
  const online = isOnline(p, now);
  return (
    <button
      type="button"
      onClick={onTap}
      disabled={!onTap}
      className="flex items-center gap-2.5 rounded-2xl bg-zinc-900/70 border border-white/[0.06] pl-1.5 pr-3 py-1.5 text-left disabled:cursor-default"
    >
      <Avatar name={p.name} avatar={p.avatar} size={34} dim={!online} />
      <span className="min-w-0">
        <span className="block text-sm font-bold text-white truncate max-w-[9rem]">
          {p.name}
          {p.id === meId && (
            <span className="text-zinc-400 font-semibold">
              {' '}
              (you){onTap && <PencilLine className="inline w-3 h-3 ml-1 -mt-0.5 text-zinc-500" aria-label="change your name" />}
            </span>
          )}
        </span>
        <span className="block text-[11px] text-zinc-500">
          {p.id === view.hostId ? 'Host' : online ? 'Here' : 'Away'}
        </span>
      </span>
    </button>
  );
};

const Lobby: React.FC<Props> = ({ view, meId, isHost, isScreen, now, act, onRename }) => {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const hostNow = now;
  const players = view.players.filter((p) => !p.screen);
  const screens = view.players.filter((p) => p.screen);
  const me = view.players.find((p) => p.id === meId);
  // The host can manage anyone; everyone can tap their own name to change it.
  const tap = (id: string) => (isHost ? () => setMenuFor(id) : id === meId && onRename && !isScreen ? onRename : undefined);

  if (view.phase === 'lobby') {
    return (
      <div className="space-y-6">
        <InviteCard code={view.code} big={isScreen} />
        <section>
          <h2 className="flex items-center gap-2 text-base font-extrabold text-white mb-3">
            <Users className="w-4 h-4 text-zinc-400" /> {players.length} {players.length === 1 ? 'player' : 'players'} in
          </h2>
          <div className="flex flex-wrap gap-2">
            {players.map((p) => (
              <PlayerChip key={p.id} view={view} id={p.id} now={hostNow} meId={meId} onTap={tap(p.id)} />
            ))}
          </div>
          {screens.length > 0 && (
            <p className="mt-3 text-xs text-zinc-500 flex items-center gap-1.5">
              <MonitorPlay className="w-3.5 h-3.5" /> Showing on: {screens.map((s) => s.name).join(', ')}
            </p>
          )}
        </section>
        {!isHost && !isScreen && (
          <p className="text-center text-sm text-zinc-400">Waiting for the host to make the teams…</p>
        )}
        <PlayerMenu view={view} id={menuFor} onClose={() => setMenuFor(null)} act={act} meId={meId} onRename={onRename} />
      </div>
    );
  }

  // Teams are made: everyone sits with their team.
  return (
    <div className="space-y-5">
      {me && me.team !== null && !isScreen && (
        <div className={`rounded-3xl border p-5 text-center team-pop ${TEAM[me.team].soft} ${TEAM[me.team].border}`}>
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-zinc-300">You're on</div>
          <div className={`text-4xl font-black ${TEAM[me.team].text}`}>{view.teams[me.team].name}</div>
          <p className="mt-2 text-sm text-zinc-300">
            {members(view, me.team).length > 1 ? (
              <>
                Sit together with{' '}
                <b className="text-white">
                  {members(view, me.team)
                    .filter((p) => p.id !== meId)
                    .map((p) => p.name)
                    .join(', ')}
                </b>
              </>
            ) : (
              'You are a team of one. Good luck!'
            )}
          </p>
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        {([0, 1] as TeamIdx[]).map((t) => (
          <section key={t} className={`rounded-3xl border p-4 ${TEAM[t].soft} ${TEAM[t].border}`}>
            <h3 className={`text-lg font-black ${TEAM[t].text}`}>
              {view.teams[t].name} <span className="text-sm font-bold text-zinc-400">· {members(view, t).length}</span>
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {members(view, t).map((p) => (
                <PlayerChip key={p.id} view={view} id={p.id} now={hostNow} meId={meId} onTap={tap(p.id)} />
              ))}
            </div>
          </section>
        ))}
      </div>
      {isHost ? (
        <p className="text-center text-xs text-zinc-500">Tap a player to move them. Latecomers join the smaller team.</p>
      ) : (
        <p className="text-center text-sm text-zinc-400">Waiting for the host to start…</p>
      )}
      <PlayerMenu view={view} id={menuFor} onClose={() => setMenuFor(null)} act={act} meId={meId} onRename={onRename} />
    </div>
  );
};

/** The host's main buttons for the lobby and team screens. */
export const LobbyActions: React.FC<{ view: PublicState; act: (a: Action) => void }> = ({ view, act }) => {
  const players = view.players.filter((p) => !p.screen).length;
  if (view.phase === 'lobby') {
    return (
      <button
        type="button"
        disabled={players < 2}
        onClick={() => act({ t: 'makeTeams' })}
        className="w-full h-14 rounded-2xl bg-amber-400 text-zinc-950 font-black text-lg flex items-center justify-center gap-2 disabled:opacity-40"
      >
        <Shuffle className="w-5 h-5" /> {players < 2 ? 'Waiting for players…' : `Make teams (${players} players)`}
      </button>
    );
  }
  const ready = members(view, 0).length > 0 && members(view, 1).length > 0;
  return (
    <div className="flex gap-2">
      <button
        type="button"
        onClick={() => act({ t: 'makeTeams' })}
        className="h-14 px-5 rounded-2xl bg-white/10 text-white font-bold flex items-center gap-2"
        aria-label="Shuffle teams"
      >
        <Shuffle className="w-5 h-5" /> <span className="hidden sm:inline">Shuffle</span>
      </button>
      <button
        type="button"
        disabled={!ready}
        onClick={() => act({ t: 'start' })}
        className="flex-1 h-14 rounded-2xl bg-emerald-400 text-zinc-950 font-black text-lg flex items-center justify-center gap-2 disabled:opacity-40"
      >
        <Play className="w-5 h-5 fill-current" /> Start the game
      </button>
    </div>
  );
};

export default Lobby;
