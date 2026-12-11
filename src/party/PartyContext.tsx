import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { DEFAULT_SETTINGS, type Settings } from './engine.ts';
import { cleanCode, newRoomCode } from './net.ts';
import type { Me } from './usePartyRoom.ts';
import { forgetHostGame } from './usePartyRoom.ts';
import { PUBLIC_WEB_URL, isNativeApp } from '../native/platform';

export interface PartySession {
  code: string;
  isHost: boolean;
  screen?: boolean;
  settings?: Settings;
  at: number;
}

export type HubMode = 'menu' | 'host' | 'join';

interface PartyApi {
  session: PartySession | null;
  hub: { mode: HubMode; code?: string } | null;
  openHub: (mode?: HubMode, code?: string) => void;
  closeHub: () => void;
  hostGame: (settings: Settings) => void;
  joinGame: (code: string, screen?: boolean) => void;
  /** Leaves the room on this phone (the game goes on for the others). */
  leave: () => void;
  /** Who this phone plays as; null until a guest has typed a name. */
  me: Me | null;
  /** The name typed on this phone for game night, saved for every game after (empty: none yet). */
  playerName: string;
  /** Change it, any time: in a game, everyone sees the new name straight away. */
  setPlayerName: (name: string) => void;
  /** Signed in: the Betcha profile name, used when no game-night name has been typed. */
  profileName: string;
  /** True when this phone is signed in to a Betcha account. */
  signedIn: boolean;
}

const PartyContext = createContext<PartyApi | null>(null);

const SESSION_KEY = 'betcha_party_session';
const GUEST_ID_KEY = 'betcha_party_guest_id';
const GUEST_NAME_KEY = 'betcha_party_name';
export const PENDING_PARTY_KEY = 'betcha_pending_party';
/** A game left open this recently is reopened when the app starts again. */
const RESUME_MS = 6 * 3600_000;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable */
  }
}

function guestId(): string {
  let id = read<string | null>(GUEST_ID_KEY, null);
  if (!id) {
    id = `guest-${crypto.randomUUID()}`;
    write(GUEST_ID_KEY, id);
  }
  return id;
}

/** Invite link for a game: opens the Android app when it's installed, otherwise the website. */
export function partyInviteUrl(code: string): string {
  const base = isNativeApp ? PUBLIC_WEB_URL : window.location.origin;
  return `${base}/?party=${code}`;
}

export const PartyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated } = useApp();
  const [session, setSession] = useState<PartySession | null>(() => {
    const s = read<PartySession | null>(SESSION_KEY, null);
    return s && Date.now() - s.at < RESUME_MS ? s : null;
  });
  const [hub, setHub] = useState<PartyApi['hub']>(null);
  const [playerName, setPlayerNameState] = useState(() => read<string>(GUEST_NAME_KEY, ''));

  const signedIn = isAuthenticated && Boolean(user.id);
  const profileName = signedIn ? user.displayName || user.handle || '' : '';
  const me = useMemo<Me | null>(() => {
    const typed = playerName.trim();
    if (signedIn) return { id: user.id, name: typed || profileName || 'Player', avatar: user.avatar || undefined };
    return typed ? { id: guestId(), name: typed } : null;
  }, [signedIn, user.id, user.avatar, profileName, playerName]);

  const setPlayerName = useCallback((name: string) => {
    const clean = name.replace(/\s+/g, ' ').slice(0, 24);
    setPlayerNameState(clean);
    write(GUEST_NAME_KEY, clean.trim() || null);
  }, []);

  const start = useCallback((s: PartySession) => {
    write(SESSION_KEY, s);
    setSession(s);
    setHub(null);
  }, []);

  const hostGame = useCallback((settings: Settings) => start({ code: newRoomCode(), isHost: true, settings, at: Date.now() }), [start]);
  const joinGame = useCallback(
    (code: string, screen?: boolean) => start({ code: cleanCode(code), isHost: false, screen: screen || undefined, at: Date.now() }),
    [start]
  );
  const leave = useCallback(() => {
    if (session?.isHost) forgetHostGame();
    write(SESSION_KEY, null);
    setSession(null);
  }, [session]);

  const openHub = useCallback((mode: HubMode = 'menu', code?: string) => setHub({ mode, code }), []);
  const closeHub = useCallback(() => setHub(null), []);

  // Invite links: https://<site>/?party=CODE (website), or handed over by the Android app.
  useEffect(() => {
    const consume = (code: string | null) => {
      const c = cleanCode(code ?? '');
      if (c.length !== 5) return;
      write(PENDING_PARTY_KEY, null);
      if (session?.code === c) return; // already in it
      setHub({ mode: 'join', code: c });
    };
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('party');
    if (fromUrl) {
      params.delete('party');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
      consume(fromUrl);
    } else {
      consume(read<string | null>(PENDING_PARTY_KEY, null));
    }
    const onInvite = (e: Event) => consume((e as CustomEvent<string>).detail);
    window.addEventListener('betcha:party', onInvite);
    return () => window.removeEventListener('betcha:party', onInvite);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<PartyApi>(
    () => ({ session, hub, openHub, closeHub, hostGame, joinGame, leave, me, playerName, setPlayerName, profileName, signedIn }),
    [session, hub, openHub, closeHub, hostGame, joinGame, leave, me, playerName, setPlayerName, profileName, signedIn]
  );
  return <PartyContext.Provider value={value}>{children}</PartyContext.Provider>;
};

export function useParty(): PartyApi {
  const ctx = useContext(PartyContext);
  if (!ctx) throw new Error('useParty must be used inside PartyProvider');
  return ctx;
}

export { DEFAULT_SETTINGS };
