import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  HOST_ACTIONS,
  createGame,
  privateView,
  publicView,
  reduce,
  type Action,
  type MafiaState,
  type PrivateView,
  type PublicState,
  type Settings,
} from './engine.ts';
import { PartyLink, type LinkStatus } from '../party/net.ts';
import { myKeys, open, seal, sharedKey, type Box, type KeyPair } from './seal.ts';
import type { Me } from '../party/usePartyRoom.ts';
import { MAFIA_SAVE_KEY } from './name.ts';
export { forgetMafiaGame } from './name.ts';

export type RoomStatus = 'connecting' | 'live' | 'offline' | 'noHost' | 'closed';

const HOST_SAVE_KEY = MAFIA_SAVE_KEY;
const HEARTBEAT_MS = 4000;
const TICK_MS = 1000;
const HELLO_MS = 8000;
const HOST_SILENT_MS = 13000;

/** One message from the host: what everyone sees, plus each player's sealed secrets. */
interface StateMsg {
  s: PublicState;
  sealed?: Record<string, Box>;
  /** Phones that can't seal (no Web Crypto) get theirs in the clear. Rare: very old browsers. */
  plain?: Record<string, PrivateView>;
}

export function loadSavedMafiaGame(code: string): MafiaState | null {
  try {
    const saved = JSON.parse(localStorage.getItem(HOST_SAVE_KEY) || 'null') as MafiaState | null;
    if (saved && saved.code === code && Date.now() - saved.createdAt < 24 * 3600_000) return saved;
  } catch {
    /* nothing saved */
  }
  return null;
}

function saveHostGame(s: MafiaState | null) {
  try {
    if (s) localStorage.setItem(HOST_SAVE_KEY, JSON.stringify(s));
    else localStorage.removeItem(HOST_SAVE_KEY);
  } catch {
    /* storage full or unavailable */
  }
}


/**
 * Connects this phone to a Midnight Mafia room. The host's phone runs the game (engine.ts) and
 * broadcasts the public state with every player's secrets sealed for them; other phones send their
 * actions to the host (night picks sealed for the host alone).
 */
export function useMafiaRoom({ code, me, isHost, settings, screen }: { code: string; me: Me; isHost: boolean; settings?: Settings; screen?: boolean }) {
  const [view, setView] = useState<PublicState | null>(null);
  const [secret, setSecret] = useState<PrivateView | null>(null);
  const [link, setLink] = useState<LinkStatus>('connecting');
  const [hostSilent, setHostSilent] = useState(false);
  const [closed, setClosed] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [syncOffset, setSyncOffset] = useState<number | null>(isHost ? 0 : null);
  const pings = useRef<{ rtt: number; off: number }[]>([]);

  const linkRef = useRef<PartyLink | null>(null);
  const stateRef = useRef<MafiaState | null>(null);
  const keysRef = useRef<KeyPair | null>(null);
  const lastStateAt = useRef(0);
  const offsets = useRef<number[]>([]);
  const lastSent = useRef(0);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sealVersion = useRef(0);
  const openedV = useRef(-1);
  const meRef = useRef(me);
  meRef.current = me;
  const viewRef = useRef<PublicState | null>(null);
  viewRef.current = view;

  // ---------------------------------------------------------------- host side
  const broadcastNow = useCallback(async () => {
    const s = stateRef.current;
    if (!s) return;
    if (sendTimer.current) {
      clearTimeout(sendTimer.current);
      sendTimer.current = null;
    }
    lastSent.current = Date.now();
    const my = ++sealVersion.current;
    const msg: StateMsg = { s: publicView(s, Date.now()) };
    const keys = keysRef.current;
    const sealed: Record<string, Box> = {};
    const plain: Record<string, PrivateView> = {};
    await Promise.all(
      s.players.map(async (p) => {
        if (p.screen || p.id === s.hostId || !p.role) return;
        const pv = privateView(s, p.id);
        if (!pv) return;
        const key = keys && p.pk ? await sharedKey(keys, p.pk) : null;
        if (key) sealed[p.id] = await seal(key, pv);
        else if (!p.pk) plain[p.id] = pv;
      })
    );
    // A newer state went out while this one was being sealed: drop this one.
    if (my !== sealVersion.current) return;
    if (Object.keys(sealed).length) msg.sealed = sealed;
    if (Object.keys(plain).length) msg.plain = plain;
    msg.s.now = Date.now();
    linkRef.current?.send('state', msg);
  }, []);

  const broadcastSoon = useCallback(() => {
    if (sendTimer.current) return;
    const wait = Math.max(0, 120 - (Date.now() - lastSent.current));
    if (wait === 0) void broadcastNow();
    else sendTimer.current = setTimeout(() => void broadcastNow(), wait);
  }, [broadcastNow]);

  const commit = useCallback(
    (next: MafiaState) => {
      const changed = next !== stateRef.current;
      stateRef.current = next;
      if (!changed) return;
      setView(publicView(next, Date.now()));
      setSecret(privateView(next, meRef.current.id));
      saveHostGame(next);
      broadcastSoon();
    },
    [broadcastSoon]
  );

  const hostApply = useCallback(
    (action: Action, from: string) => {
      const s = stateRef.current;
      if (!s) return;
      if (HOST_ACTIONS.has(action.t) && from !== s.hostId) return;
      let a = action;
      if ('by' in a) a = { ...a, by: from } as Action;
      if (a.t === 'hello' || a.t === 'leave') a = { ...a, id: from } as Action;
      commit(reduce(s, a, { now: Date.now() }));
    },
    [commit]
  );

  /** A player's message reaching the host: sealed (night picks) or in the clear. */
  const hostReceive = useCallback(
    async (payload: { from?: string; a?: Action; box?: Box }) => {
      const from = String(payload.from ?? '');
      const s = stateRef.current;
      if (!from || !s) return;
      const p = s.players.find((x) => x.id === from);
      if (payload.box) {
        const keys = keysRef.current;
        const key = keys && p?.pk ? await sharedKey(keys, p.pk) : null;
        const a = key ? await open<Action>(key, payload.box) : null;
        if (a) hostApply(a, from);
        return;
      }
      if (!payload.a) return;
      // A player with a key must seal their night picks: nobody can pick on their behalf.
      if (payload.a.t === 'pick' && p?.pk) return;
      hostApply(payload.a, from);
    },
    [hostApply]
  );

  // ---------------------------------------------------------------- everyone
  const openSecret = useCallback(async (msg: StateMsg) => {
    const id = meRef.current.id;
    const v = msg.s.v;
    const plain = msg.plain?.[id];
    if (plain) {
      openedV.current = v;
      setSecret(plain);
      return;
    }
    const box = msg.sealed?.[id];
    const keys = keysRef.current;
    if (!box || !keys || !msg.s.hostPk) {
      // Not dealt in (yet): nothing secret.
      if (!msg.s.players.find((p) => p.id === id)?.role) setSecret(null);
      return;
    }
    const key = await sharedKey(keys, msg.s.hostPk);
    const pv = key ? await open<PrivateView>(key, box) : null;
    if (pv && v >= openedV.current) {
      openedV.current = v;
      setSecret(pv);
    }
  }, []);

  const onMessage = useCallback(
    (event: string, payload: any) => {
      if (isHost) {
        if (event === 'act' && payload?.from) void hostReceive(payload);
        else if (event === 'sync') broadcastSoon();
        else if (event === 'ping' && payload?.from) linkRef.current?.send('pong', { to: payload.from, t0: payload.t0, h: Date.now() });
        return;
      }
      if (event === 'pong' && payload?.to === meRef.current.id && typeof payload.t0 === 'number' && typeof payload.h === 'number') {
        const rtt = Date.now() - payload.t0;
        if (rtt >= 0 && rtt < 3000) {
          pings.current = [...pings.current.slice(-19), { rtt, off: payload.t0 + rtt / 2 - payload.h }];
          const best = pings.current.reduce((a, b) => (b.rtt < a.rtt ? b : a));
          setSyncOffset((cur) => (cur !== null && Math.abs(cur - best.off) < 2 ? cur : Math.round(best.off)));
        }
        return;
      }
      if (event === 'state' && payload?.s) {
        const msg = payload as StateMsg;
        const next = msg.s;
        lastStateAt.current = Date.now();
        setHostSilent(false);
        offsets.current = [...offsets.current.slice(-9), Date.now() - next.now];
        setClockOffset(Math.min(...offsets.current));
        const cur = viewRef.current;
        if (!cur || cur.createdAt !== next.createdAt || next.v >= cur.v) {
          if (cur && cur.createdAt !== next.createdAt) openedV.current = -1;
          setView(next);
          void openSecret(msg);
        }
        setClosed(false);
      } else if (event === 'closed') {
        setClosed(true);
      }
    },
    [isHost, hostReceive, broadcastSoon, openSecret]
  );

  const sendHello = useCallback(() => {
    const m = meRef.current;
    const hello: Action = { t: 'hello', id: m.id, name: m.name, avatar: m.avatar, screen, pk: keysRef.current?.pub };
    if (isHost) hostApply(hello, m.id);
    else linkRef.current?.send('act', { from: m.id, a: hello });
  }, [isHost, hostApply, screen]);

  const named = useRef(`${me.name}|${me.avatar ?? ''}`);
  useEffect(() => {
    const k = `${me.name}|${me.avatar ?? ''}`;
    if (k === named.current) return;
    named.current = k;
    sendHello();
  }, [me.name, me.avatar, sendHello]);

  // Connect (and, for the host, load or create the game). Keys first: the hello carries the public key.
  useEffect(() => {
    let cancelled = false;
    let l: PartyLink | null = null;
    lastStateAt.current = Date.now();
    myKeys().then((keys) => {
      if (cancelled) return;
      keysRef.current = keys;
      l = new PartyLink(
        code,
        (e, p) => onMessage(e, p),
        (st) => {
          setLink(st);
          if (st === 'live') {
            if (isHost) void broadcastNow();
            else {
              linkRef.current?.send('sync', {});
              sendHello();
            }
          }
        },
        'mafia'
      );
      linkRef.current = l;
      if (isHost) {
        const m = meRef.current;
        const saved = loadSavedMafiaGame(code);
        const game =
          saved && saved.hostId === m.id
            ? { ...saved, hostPk: keys?.pub }
            : createGame(code, m, settings ?? DEFAULT_SETTINGS, Date.now(), keys?.pub);
        stateRef.current = null;
        commit(game);
        hostApply({ t: 'hello', id: m.id, name: m.name, avatar: m.avatar }, m.id);
      }
    });
    return () => {
      cancelled = true;
      if (sendTimer.current) clearTimeout(sendTimer.current);
      sendTimer.current = null;
      l?.close();
      linkRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, isHost]);

  // Heartbeats: the host re-sends the state and runs the clocks; players say hello.
  useEffect(() => {
    const beat = setInterval(() => {
      if (isHost) void broadcastNow();
      else if (Date.now() - lastStateAt.current > HOST_SILENT_MS) {
        setHostSilent(true);
        linkRef.current?.send('sync', {});
      }
    }, HEARTBEAT_MS);
    const tick = setInterval(() => {
      const s = stateRef.current;
      if (isHost && s) hostApply({ t: 'tick' }, s.hostId);
    }, TICK_MS);
    const hello = setInterval(sendHello, HELLO_MS);
    return () => {
      clearInterval(beat);
      clearInterval(tick);
      clearInterval(hello);
    };
  }, [isHost, broadcastNow, hostApply, sendHello]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const l = linkRef.current;
      if (!l) return;
      if (l.status !== 'live') l.reconnect();
      else if (isHost) void broadcastNow();
      else {
        l.send('sync', {});
        sendHello();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [isHost, broadcastNow, sendHello]);

  const act = useCallback(
    (action: Action) => {
      const m = meRef.current;
      if (isHost) return hostApply(action, m.id);
      const hostPk = viewRef.current?.hostPk;
      const keys = keysRef.current;
      // Night picks are sealed: nobody else in the room may see who picked whom.
      if (action.t === 'pick' && keys && hostPk) {
        void sharedKey(keys, hostPk).then(async (key) => {
          if (key) linkRef.current?.send('act', { from: m.id, box: await seal(key, action) });
        });
        return;
      }
      linkRef.current?.send('act', { from: m.id, a: action });
    },
    [isHost, hostApply]
  );

  const endForEveryone = useCallback(() => {
    if (!isHost) return;
    linkRef.current?.send('closed', {});
    saveHostGame(null);
    stateRef.current = null;
  }, [isHost]);

  const status: RoomStatus = closed ? 'closed' : link !== 'live' ? link : isHost ? (view ? 'live' : 'connecting') : hostSilent ? 'noHost' : view ? 'live' : 'connecting';

  useEffect(() => {
    if (isHost || link !== 'live') return;
    let n = 0;
    let timer: ReturnType<typeof setTimeout>;
    const ping = () => {
      linkRef.current?.send('ping', { from: meRef.current.id, t0: Date.now() });
      n++;
      timer = setTimeout(ping, n < 8 ? 1500 : 15000);
    };
    ping();
    return () => clearTimeout(timer);
  }, [isHost, link]);

  return { view, secret, status, act, isHost, clockOffset, syncOffset, endForEveryone };
}
