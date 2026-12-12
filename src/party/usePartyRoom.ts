import { useCallback, useEffect, useRef, useState } from 'react';
import {
  HOST_ACTIONS,
  LIGHTNING_GRACE_MS,
  LIGHTNING_SECONDS,
  createParty,
  publicView,
  reduce,
  type Action,
  type PartyState,
  type PublicState,
  type Settings,
  type Survey,
} from './engine.ts';
import { loadBank } from './bank.ts';
import { learnAnswer } from './learn.ts';
import { askJudge, judgeAvailable } from './judge.ts';
import { PartyLink, type LinkStatus } from './net.ts';

export interface Me {
  id: string;
  name: string;
  avatar?: string;
}

export interface RoomOptions {
  code: string;
  me: Me;
  isHost: boolean;
  /** Settings for a new game (host only). */
  settings?: Settings;
  /** A shared TV/laptop screen that shows the board without playing. */
  screen?: boolean;
}

export type RoomStatus = 'connecting' | 'live' | 'offline' | 'noHost' | 'closed';

const HOST_SAVE_KEY = 'betcha_party_host_state';
const HEARTBEAT_MS = 4000;
const HELLO_MS = 8000;
const HOST_SILENT_MS = 13000;

/** The host's game, saved so an app restart (or Android closing the app) doesn't lose it. */
export function loadSavedHostGame(code: string): PartyState | null {
  try {
    const saved = JSON.parse(localStorage.getItem(HOST_SAVE_KEY) || 'null') as PartyState | null;
    if (saved && saved.code === code && Date.now() - saved.createdAt < 24 * 3600_000) return saved;
  } catch {
    /* nothing saved */
  }
  return null;
}

function saveHostGame(s: PartyState | null) {
  try {
    if (s) localStorage.setItem(HOST_SAVE_KEY, JSON.stringify(s));
    else localStorage.removeItem(HOST_SAVE_KEY);
  } catch {
    /* storage full or unavailable */
  }
}

/**
 * Connects this phone to a game room. The host's phone runs the game (see engine.ts) and
 * broadcasts what everyone may see; other phones send their actions to the host.
 */
export function usePartyRoom({ code, me, isHost, settings, screen }: RoomOptions) {
  const [view, setView] = useState<PublicState | null>(null);
  const [link, setLink] = useState<LinkStatus>('connecting');
  const [hostSilent, setHostSilent] = useState(false);
  const [closed, setClosed] = useState(false);
  /** Milliseconds this phone's clock is ahead of the host's (plus network delay). */
  const [clockOffset, setClockOffset] = useState(0);
  /**
   * Milliseconds this device's clock is ahead of the host's, measured by round trip (ping/pong) so
   * network delay cancels out. Precise enough to keep music in step across phones. null until measured.
   */
  const [syncOffset, setSyncOffset] = useState<number | null>(isHost ? 0 : null);
  const pings = useRef<{ rtt: number; off: number }[]>([]);

  const linkRef = useRef<PartyLink | null>(null);
  const stateRef = useRef<PartyState | null>(null); // host only: the full game
  const bankRef = useRef<Survey[] | null>(null);
  const lastStateAt = useRef(0);
  const offsets = useRef<number[]>([]);
  const lastSent = useRef(0);
  const sendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meRef = useRef(me);
  meRef.current = me;

  // ---------------------------------------------------------------- host side
  const broadcastNow = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    if (sendTimer.current) {
      clearTimeout(sendTimer.current);
      sendTimer.current = null;
    }
    lastSent.current = Date.now();
    linkRef.current?.send('state', publicView(s, Date.now()));
  }, []);

  const broadcastSoon = useCallback(() => {
    if (sendTimer.current) return;
    const wait = Math.max(0, 120 - (Date.now() - lastSent.current));
    if (wait === 0) broadcastNow();
    else sendTimer.current = setTimeout(broadcastNow, wait);
  }, [broadcastNow]);

  const commit = useCallback(
    (next: PartyState) => {
      const changed = next !== stateRef.current;
      stateRef.current = next;
      if (!changed) return;
      setView(publicView(next, Date.now()));
      saveHostGame(next);
      broadcastSoon();
    },
    [broadcastSoon]
  );

  const hostApply = useCallback(
    (action: Action, from: string) => {
      const s = stateRef.current;
      const bank = bankRef.current;
      if (!s || !bank) return;
      const fromHost = from === s.hostId;
      if (HOST_ACTIONS.has(action.t) && !fromHost) {
        // Player 2 may call themselves in for the lightning round.
        if (!(action.t === 'lnext' && s.lightning?.players[1] === from)) return;
      }
      // Players act as themselves only.
      let a = action;
      if ('by' in a) a = { ...a, by: from } as Action;
      if (a.t === 'hello' || a.t === 'leave') a = { ...a, id: from } as Action;
      // Only the AI judge (asked from this phone) can force a match.
      if (a.t === 'answer') {
        const answer: Action = { t: 'answer', by: a.by, text: a.text };
        // One answer at a time, in the order they came: the next waits while the judge looks at this one.
        const run = () => judgeAnswer(answer);
        answerQueue.current = answerQueue.current.then(run, run);
        return;
      }
      const next = reduce(s, a, { now: Date.now(), bank });
      commit(next);
      if (a.t === 'lanswer' && next !== s) judgeLightning(next, a.by, a.slot);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commit]
  );

  // ---------------------------------------------------------------- the AI judge (host side)
  const answerQueue = useRef<Promise<void>>(Promise.resolve());
  /** Lightning answers the judge is still looking at: the reveal waits for them. */
  const pendingLightning = useRef(new Set<string>());

  /**
   * A main-round answer. The game's own judge goes first; only an answer it would strike is shown to the AI
   * judge, while every screen says "Checking the survey…". Its verdict decides: a match, or the strike.
   */
  async function judgeAnswer(a: Extract<Action, { t: 'answer' }>) {
    const s = stateRef.current;
    const bank = bankRef.current;
    const r = s?.round;
    if (!s || !bank || !r) return;
    const ctx = () => ({ now: Date.now(), bank });
    const plain = reduce(s, a, ctx());
    if (plain === s) return; // not their turn, or the round has moved on
    const lastN = s.events[s.events.length - 1]?.n ?? 0;
    const strike = plain.events.some((e) => e.n > lastN && e.kind === 'strike');
    if (!strike || !judgeAvailable()) {
      commit(plain);
      return;
    }
    const text = a.text.trim().slice(0, 80);
    commit(reduce(s, { t: 'judging', by: a.by, text }, ctx()));
    const verdict = await askJudge(r.question, r.answers.map((x) => x.text), text);
    const now = stateRef.current;
    if (!now) return;
    const sameBoard = now.round?.question === r.question;
    const idx = verdict && sameBoard ? now.round!.answers.findIndex((x) => x.text === verdict) : -1;
    let next = reduce(now, idx >= 0 ? { ...a, force: idx } : a, ctx());
    if (next === now && now.judging) next = reduce(now, { t: 'judging' }, ctx());
    commit(next);
    if (idx >= 0 && next !== now) learnAnswer(r.question, verdict!, text);
  }

  /** A Lightning answer: recorded straight away (the clock is running); the AI judge looks at misses meanwhile. */
  function judgeLightning(s: PartyState, by: string, slot: number) {
    const l = s.lightning;
    if (!l || !judgeAvailable()) return;
    const player: 0 | 1 = l.players[1] === by && (l.stage === 'p2' || l.stage === 'r2') ? 1 : 0;
    const e = l.entries[player][slot];
    const q = l.questions[slot];
    if (!e || !q || e.passed || !e.text || e.hit !== null) return;
    const key = `${player}:${slot}`;
    pendingLightning.current.add(key);
    askJudge(q.q, q.answers.map((x) => x.text), e.text)
      .then((verdict) => {
        const now = stateRef.current;
        const bank = bankRef.current;
        const nq = now?.lightning?.questions[slot];
        if (!verdict || !now || !bank || nq?.q !== q.q) return;
        const idx = nq.answers.findIndex((x) => x.text === verdict);
        if (idx < 0) return;
        const next = reduce(now, { t: 'ljudge', player, slot, idx }, { now: Date.now(), bank });
        commit(next);
        if (next !== now) learnAnswer(q.q, verdict, e.text);
      })
      .finally(() => pendingLightning.current.delete(key));
  }

  // ---------------------------------------------------------------- everyone
  const onMessage = useCallback(
    (event: string, payload: any) => {
      if (isHost) {
        if (event === 'act' && payload?.from && payload?.a) hostApply(payload.a as Action, String(payload.from));
        else if (event === 'sync') broadcastSoon();
        else if (event === 'ping' && payload?.from) linkRef.current?.send('pong', { to: payload.from, t0: payload.t0, h: Date.now() });
        return;
      }
      if (event === 'pong' && payload?.to === meRef.current.id && typeof payload.t0 === 'number' && typeof payload.h === 'number') {
        const rtt = Date.now() - payload.t0;
        if (rtt >= 0 && rtt < 3000) {
          // The quickest round trip is the least distorted by network jitter.
          pings.current = [...pings.current.slice(-19), { rtt, off: payload.t0 + rtt / 2 - payload.h }];
          const best = pings.current.reduce((a, b) => (b.rtt < a.rtt ? b : a));
          setSyncOffset((cur) => (cur !== null && Math.abs(cur - best.off) < 2 ? cur : Math.round(best.off)));
        }
        return;
      }
      if (event === 'state' && payload) {
        const next = payload as PublicState;
        lastStateAt.current = Date.now();
        setHostSilent(false);
        const sample = Date.now() - next.now;
        offsets.current = [...offsets.current.slice(-9), sample];
        setClockOffset(Math.min(...offsets.current));
        setView((cur) => (!cur || cur.createdAt !== next.createdAt || next.v >= cur.v ? next : cur));
        setClosed(false);
      } else if (event === 'closed') {
        setClosed(true);
      }
    },
    [isHost, hostApply, broadcastSoon]
  );

  const sendHello = useCallback(() => {
    const m = meRef.current;
    const hello: Action = { t: 'hello', id: m.id, name: m.name, avatar: m.avatar, screen };
    if (isHost) hostApply(hello, m.id);
    else linkRef.current?.send('act', { from: m.id, a: hello });
  }, [isHost, hostApply, screen]);

  // A new name (or picture) reaches everyone straight away, in the middle of a game too.
  const named = useRef(`${me.name}|${me.avatar ?? ''}`);
  useEffect(() => {
    const k = `${me.name}|${me.avatar ?? ''}`;
    if (k === named.current) return;
    named.current = k;
    sendHello();
  }, [me.name, me.avatar, sendHello]);

  // Connect (and, for the host, load or create the game).
  useEffect(() => {
    let cancelled = false;
    lastStateAt.current = Date.now();
    const l = new PartyLink(
      code,
      (e, p) => onMessage(e, p),
      (st) => {
        setLink(st);
        if (st === 'live') {
          if (isHost) broadcastNow();
          else {
            linkRef.current?.send('sync', {});
            sendHello();
          }
        }
      }
    );
    linkRef.current = l;

    if (isHost) {
      loadBank().then((bank) => {
        if (cancelled) return;
        bankRef.current = bank;
        const m = meRef.current;
        const saved = loadSavedHostGame(code);
        const game = saved && saved.hostId === m.id ? saved : createParty(code, m, settings ?? saved?.settings ?? { rounds: 4, lightning: true, familyFriendly: true }, Date.now());
        stateRef.current = null;
        commit(game);
        hostApply({ t: 'hello', id: m.id, name: m.name, avatar: m.avatar }, m.id);
      });
    }
    return () => {
      cancelled = true;
      if (sendTimer.current) clearTimeout(sendTimer.current);
      sendTimer.current = null;
      l.close();
      linkRef.current = null;
    };
    // Connect once per room; callbacks read the latest values through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, isHost]);

  // Heartbeats: the host re-sends the state (late joiners, dropped messages) and runs the
  // lightning-round clock; players say hello and notice when the host goes quiet.
  useEffect(() => {
    const beat = setInterval(() => {
      if (isHost) {
        broadcastNow();
        const s = stateRef.current;
        const l = s?.lightning;
        if (l && (l.stage === 'p1' || l.stage === 'p2') && l.startedAt !== null) {
          const secs = LIGHTNING_SECONDS[l.stage === 'p2' ? 1 : 0];
          if (Date.now() > l.startedAt + secs * 1000 + LIGHTNING_GRACE_MS) hostApply({ t: 'ltimeout' }, s!.hostId);
        }
      } else if (Date.now() - lastStateAt.current > HOST_SILENT_MS) {
        setHostSilent(true);
        linkRef.current?.send('sync', {});
      }
    }, HEARTBEAT_MS);
    const hello = setInterval(sendHello, HELLO_MS);
    return () => {
      clearInterval(beat);
      clearInterval(hello);
    };
  }, [isHost, broadcastNow, hostApply, sendHello]);

  // Back from the background: the socket may have died while the phone slept.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const l = linkRef.current;
      if (!l) return;
      if (l.status !== 'live') l.reconnect();
      else if (isHost) broadcastNow();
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

  // The host reveals the lightning-round answers one by one.
  const lStage = view?.lightning?.stage;
  const lShown = view?.lightning?.shown ?? 0;
  const lCount = view?.lightning?.questions.length ?? 0;
  useEffect(() => {
    if (!isHost || (lStage !== 'r1' && lStage !== 'r2')) return;
    if (lStage === 'r1' && lShown >= lCount) return; // waits for player 2
    let t: ReturnType<typeof setTimeout>;
    const reveal = (waited: number) => {
      // The AI judge may still be looking at an answer: give it a few seconds before showing them.
      if (pendingLightning.current.size && waited < 6000) {
        t = setTimeout(() => reveal(waited + 250), 250);
        return;
      }
      const s = stateRef.current;
      if (s) hostApply({ t: 'lreveal' }, s.hostId);
    };
    t = setTimeout(() => reveal(0), lShown === 0 ? 1200 : lShown >= lCount ? 2200 : 1600);
    return () => clearTimeout(t);
  }, [isHost, lStage, lShown, lCount, hostApply]);

  const act = useCallback(
    (action: Action) => {
      const m = meRef.current;
      if (isHost) hostApply(action, m.id);
      else linkRef.current?.send('act', { from: m.id, a: action });
    },
    [isHost, hostApply]
  );

  /** Host ends the game for everyone. */
  const endForEveryone = useCallback(() => {
    if (!isHost) return;
    linkRef.current?.send('closed', {});
    saveHostGame(null);
    stateRef.current = null;
  }, [isHost]);

  // noHost: the host's phone has gone quiet (or, with no view yet, there's no game with this code).
  const status: RoomStatus = closed
    ? 'closed'
    : link !== 'live'
      ? link
      : isHost
        ? view
          ? 'live'
          : 'connecting'
        : hostSilent
          ? 'noHost'
          : view
            ? 'live'
            : 'connecting';

  // Clock sync: a burst of pings on connecting, then one every 15 seconds.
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

  return { view, status, act, isHost, clockOffset, syncOffset, endForEveryone, hostSilent, linkStatus: link };
}

/** Clears the host's saved game (after leaving it for good). */
export function forgetHostGame() {
  saveHostGame(null);
}
