import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabaseClient';

export type LinkStatus = 'connecting' | 'live' | 'offline';

/**
 * One game room on Supabase Realtime (broadcast only: nothing is stored in the database).
 * Events: `state` host -> everyone, `act` player -> host, `sync` player asks for the state,
 * `closed` host ended the game.
 */
export class PartyLink {
  private channel: RealtimeChannel | null = null;
  private stopped = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  status: LinkStatus = 'connecting';

  constructor(
    private code: string,
    private onMessage: (event: string, payload: any) => void,
    private onStatus: (status: LinkStatus) => void,
    /** Channel name prefix: each game has its own rooms ('party' for Survey Showdown, 'mafia'). */
    private prefix = 'party'
  ) {
    this.connect();
  }

  private setStatus(status: LinkStatus) {
    if (this.status === status) return;
    this.status = status;
    this.onStatus(status);
  }

  private connect() {
    if (!supabase || this.stopped) {
      this.setStatus('offline');
      return;
    }
    const ch = supabase.channel(`${this.prefix}:${this.code}`, { config: { broadcast: { self: false, ack: false } } });
    // ping/pong: round-trip clock sync, so every phone can play the music in step.
    for (const event of ['state', 'act', 'sync', 'closed', 'ping', 'pong']) {
      ch.on('broadcast', { event }, ({ payload }) => this.onMessage(event, payload));
    }
    ch.subscribe((status) => {
      if (this.stopped) return;
      if (status === 'SUBSCRIBED') this.setStatus('live');
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.setStatus('offline');
        // supabase-js rejoins by itself after errors; if the channel closed for good, start over.
        if (status === 'CLOSED') this.scheduleReconnect();
      }
    });
    this.channel = ch;
  }

  private scheduleReconnect() {
    if (this.retry || this.stopped) return;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.reconnect();
    }, 2000);
  }

  /** Drops the socket channel and joins again (after the phone slept, for example). */
  reconnect() {
    if (this.stopped) return;
    const old = this.channel;
    this.channel = null;
    if (old && supabase) supabase.removeChannel(old);
    this.setStatus('connecting');
    this.connect();
  }

  send(event: string, payload: unknown) {
    const ch = this.channel;
    if (!ch) return;
    ch.send({ type: 'broadcast', event, payload }).catch(() => {});
  }

  close() {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.channel && supabase) supabase.removeChannel(this.channel);
    this.channel = null;
  }
}

const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';

/** Five consonants: easy to read out loud, can't spell words. */
export function newRoomCode(): string {
  let code = '';
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  for (const b of bytes) code += CODE_LETTERS[b % CODE_LETTERS.length];
  return code;
}

export function cleanCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
}
