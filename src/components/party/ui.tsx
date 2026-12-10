import React, { useEffect, useRef, useState } from 'react';
import { Send, Loader2 } from 'lucide-react';
import QRCode from 'qrcode';
import type { PublicState, TeamIdx } from '../../party/engine';

export { GAME_NAME } from '../../party/name';

export const TEAM = [
  {
    text: 'text-amber-300',
    solid: 'bg-amber-400',
    soft: 'bg-amber-400/12',
    border: 'border-amber-400/50',
    ring: 'ring-amber-400/70',
    glow: 'shadow-[0_0_30px_-6px_rgba(251,191,36,0.55)]',
    hex: '#fbbf24',
  },
  {
    text: 'text-sky-300',
    solid: 'bg-sky-400',
    soft: 'bg-sky-400/12',
    border: 'border-sky-400/50',
    ring: 'ring-sky-400/70',
    glow: 'shadow-[0_0_30px_-6px_rgba(56,189,248,0.55)]',
    hex: '#38bdf8',
  },
] as const;

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const AVATAR_COLORS = ['#10b981', '#6366f1', '#ec4899', '#f97316', '#14b8a6', '#a855f7', '#eab308', '#ef4444', '#0ea5e9'];
function colorFor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export const Avatar: React.FC<{ name: string; avatar?: string; size?: number; dim?: boolean; className?: string }> = ({
  name,
  avatar,
  size = 36,
  dim,
  className = '',
}) => {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size, fontSize: size * 0.38 };
  return (
    <span className={`relative inline-flex shrink-0 ${dim ? 'opacity-40 grayscale' : ''} ${className}`} style={style}>
      {avatar && !broken ? (
        <img src={avatar} alt="" onError={() => setBroken(true)} className="w-full h-full rounded-full object-cover bg-zinc-800" />
      ) : (
        <span
          className="w-full h-full rounded-full flex items-center justify-center font-extrabold text-white"
          style={{ background: colorFor(name) }}
        >
          {initials(name)}
        </span>
      )}
    </span>
  );
};

export function nameOf(view: PublicState, id: string | null | undefined): string {
  if (!id) return 'Someone';
  return view.players.find((p) => p.id === id)?.name ?? 'Someone';
}

/** Team scores across the top, with the round, multiplier and bank in the middle. */
export const Scoreboard: React.FC<{ view: PublicState; myTeam: TeamIdx | null }> = ({ view, myTeam }) => {
  const r = view.round;
  const control = view.phase === 'lightning' || view.phase === 'gameOver' ? null : r?.control ?? null;
  const total = view.settings.rounds;
  const center =
    view.phase === 'lightning'
      ? { top: 'Lightning', bottom: 'round' }
      : view.phase === 'gameOver'
        ? { top: 'Final', bottom: 'scores' }
        : r
          ? { top: r.suddenDeath ? 'Sudden death' : `Round ${r.no}/${total}`, bottom: r.multiplier > 1 ? `${r.multiplier}× points` : 'Bank' }
          : null;
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
      {([0, 1] as const).map((t) => {
        const team = view.teams[t];
        const card = (
          <div
            key={t}
            className={`min-w-0 rounded-2xl border px-3 py-2 transition-all ${TEAM[t].soft} ${
              control === t ? `${TEAM[t].border} ${TEAM[t].glow}` : 'border-white/[0.06]'
            } ${t === 1 ? 'text-right order-3' : 'order-1'}`}
          >
            <div className={`text-[11px] font-bold uppercase tracking-wider truncate ${TEAM[t].text}`}>{team.name}</div>
            <div className={`flex items-center gap-2 ${t === 1 ? 'flex-row-reverse' : ''}`}>
              <span key={team.score} className="text-2xl font-black text-white tabular-nums leading-tight score-bump inline-block">
                {team.score}
              </span>
              {myTeam === t && (
                <span className={`text-[10px] font-extrabold uppercase rounded-full px-1.5 py-0.5 text-zinc-950 ${TEAM[t].solid}`}>You</span>
              )}
            </div>
          </div>
        );
        return card;
      })}
      <div className="order-2 min-w-[84px] rounded-2xl bg-zinc-900/80 border border-white/[0.06] px-3 py-2 text-center flex flex-col justify-center">
        {center && (
          <>
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 whitespace-nowrap">{center.top}</div>
            {r && view.phase !== 'lightning' && view.phase !== 'gameOver' ? (
              <div className="leading-tight">
                <span key={r.bank} className="text-xl font-black text-emerald-300 tabular-nums score-bump inline-block">
                  {r.bank}
                </span>
                <div className="text-[10px] font-semibold text-zinc-500">{center.bottom}</div>
              </div>
            ) : (
              <div className="text-xs font-bold text-zinc-300">{center.bottom}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

/** A QR code for joining (drawn locally: nothing is sent anywhere). */
export const QR: React.FC<{ text: string; size?: number; className?: string }> = ({ text, size = 180, className = '' }) => {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, { margin: 1, width: size * 2, color: { dark: '#09090b', light: '#ffffff' }, errorCorrectionLevel: 'M' })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [text, size]);
  return (
    <div className={`rounded-2xl bg-white p-2 inline-flex ${className}`} style={{ width: size + 16, height: size + 16 }}>
      {src ? <img src={src} alt="QR code to join the game" width={size} height={size} /> : <div style={{ width: size, height: size }} />}
    </div>
  );
};

/**
 * Text box for answers. Clears and re-enables once the host has taken the answer (the game's
 * version moves on), or after a few seconds if the message got lost.
 */
export const AnswerBox: React.FC<{
  onSubmit: (text: string) => void;
  version: number;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  tone?: 'emerald' | 'amber' | 'sky' | 'rose';
}> = ({ onSubmit, version, placeholder = 'Type your answer', label = 'Answer', autoFocus = true, disabled, tone = 'emerald' }) => {
  const [text, setText] = useState('');
  const [sentAt, setSentAt] = useState<number | null>(null);
  const sentVersion = useRef<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (sentVersion.current !== null && version !== sentVersion.current) {
      sentVersion.current = null;
      setSentAt(null);
      setText('');
      requestAnimationFrame(() => input.current?.focus());
    }
  }, [version]);

  useEffect(() => {
    if (sentAt === null) return;
    const t = setTimeout(() => {
      sentVersion.current = null;
      setSentAt(null);
    }, 4000);
    return () => clearTimeout(t);
  }, [sentAt]);

  const busy = sentAt !== null;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || busy || disabled) return;
    sentVersion.current = version;
    setSentAt(Date.now());
    onSubmit(value);
  };
  const toneBtn = {
    emerald: 'bg-emerald-400 text-zinc-950',
    amber: 'bg-amber-400 text-zinc-950',
    sky: 'bg-sky-400 text-zinc-950',
    rose: 'bg-rose-400 text-zinc-950',
  }[tone];

  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        ref={input}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="on"
        spellCheck={false}
        enterKeyHint="send"
        maxLength={80}
        disabled={disabled}
        className="flex-1 min-w-0 h-14 px-4 rounded-2xl bg-zinc-900 border border-white/10 focus:border-white/30 outline-none text-lg font-semibold text-white placeholder:text-zinc-500"
      />
      <button
        type="submit"
        disabled={!text.trim() || busy || disabled}
        className={`h-14 px-5 rounded-2xl font-extrabold flex items-center gap-2 disabled:opacity-40 ${toneBtn}`}
      >
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
        <span className="hidden sm:inline">{label}</span>
      </button>
    </form>
  );
};

export function useNow(intervalMs = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
