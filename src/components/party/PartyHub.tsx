import React, { useEffect, useState } from 'react';
import { Crown, LogIn, MonitorPlay, Users, Zap, ShieldCheck, ChevronDown } from 'lucide-react';
import Sheet from '../ui/Sheet';
import { useParty } from '../../party/PartyContext';
import { DEFAULT_SETTINGS, type Settings } from '../../party/engine';
import { cleanCode } from '../../party/net';
import { GAME_NAME } from './ui';

export const Segmented = <T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) => (
  <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
    {options.map((o) => (
      <button
        key={String(o.value)}
        type="button"
        onClick={() => onChange(o.value)}
        aria-pressed={value === o.value}
        className={`rounded-xl px-2 py-2.5 border text-center ${
          value === o.value ? 'bg-emerald-400/15 border-emerald-400/60 text-white' : 'bg-zinc-800/60 border-white/[0.06] text-zinc-300'
        }`}
      >
        <div className="text-sm font-extrabold">{o.label}</div>
        {o.hint && <div className="text-[11px] text-zinc-400 mt-0.5">{o.hint}</div>}
      </button>
    ))}
  </div>
);

export const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; title: string; hint: string; Icon: React.FC<{ className?: string }> }> = ({
  checked,
  onChange,
  title,
  hint,
  Icon,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center gap-3 rounded-2xl bg-zinc-800/60 border border-white/[0.06] px-4 py-3 text-left"
  >
    <Icon className="w-5 h-5 text-zinc-300 shrink-0" />
    <span className="flex-1 min-w-0">
      <span className="block text-sm font-bold text-white">{title}</span>
      <span className="block text-xs text-zinc-400">{hint}</span>
    </span>
    <span className={`w-11 h-6 rounded-full p-0.5 transition-colors ${checked ? 'bg-emerald-400' : 'bg-zinc-600'}`}>
      <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </span>
  </button>
);

export const HowToPlay: React.FC = () => (
  <ol className="space-y-2 text-sm text-zinc-300 list-decimal pl-5 marker:text-zinc-500 marker:font-bold">
    <li>Everyone joins on their own phone with the game code. The app splits you into two random teams: sit together with yours.</li>
    <li>
      <b className="text-white">Face-off:</b> one player from each team races to buzz in and name a top answer to the survey question. The
      higher answer wins control.
    </li>
    <li>
      <b className="text-white">Play or pass:</b> the team in control talks it over and types answers. Three wrong answers and the other team
      gets one chance to steal all the points.
    </li>
    <li>Later rounds are worth double and triple points. If it's a tie at the end, a sudden-death question decides it.</li>
    <li>
      <b className="text-white">Lightning round:</b> two players from the winning team answer 5 quick questions against the clock (20 and 25
      seconds). Together they need 200 points to win.
    </li>
  </ol>
);

/** The game-night name: typed once, remembered on this phone. */
export const NameField: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string; hint?: string; autoFocus?: boolean }> = ({
  value,
  onChange,
  placeholder,
  hint,
  autoFocus,
}) => (
  <label className="block">
    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Your name</span>
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoComplete="nickname"
      autoFocus={autoFocus}
      maxLength={24}
      className="mt-1.5 w-full h-12 px-4 rounded-xl bg-zinc-800 border border-white/10 focus:border-emerald-400/60 outline-none text-white font-semibold placeholder:text-zinc-500"
    />
    {hint && <span className="block mt-1 text-xs text-zinc-500">{hint}</span>}
  </label>
);

/** Start or join a game: name, settings (host), code (joining). */
const PartyHub: React.FC = () => {
  const { hub, closeHub, openHub, hostGame, joinGame, me, playerName, setPlayerName, profileName, signedIn } = useParty();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [code, setCode] = useState('');
  const [screen, setScreen] = useState(false);
  const [rules, setRules] = useState(false);

  useEffect(() => {
    if (hub?.code) setCode(hub.code);
    if (hub?.mode === 'join') setScreen(false);
  }, [hub?.code, hub?.mode]);

  if (!hub) return null;
  const mode = hub.mode;
  const nameOk = Boolean(me);
  const codeOk = cleanCode(code).length === 5;

  const nameField = (
    <NameField
      value={playerName}
      onChange={setPlayerName}
      placeholder={profileName || 'e.g. Aunt Lindi'}
      hint={
        playerName.trim()
          ? 'Saved on this phone for every game. Change it any time, even during a game (tap your name, or the ⋯ menu).'
          : signedIn
            ? `Leave it empty to play as ${profileName || 'your profile name'}. Whatever you type is saved for next time.`
            : "No account needed. It's saved on this phone, so you only type it once."
      }
    />
  );

  if (mode === 'menu') {
    return (
      <Sheet open onClose={closeHub} eyebrow="Party game" title={GAME_NAME}>
        <p className="text-sm text-zinc-300 leading-relaxed">
          Guess the most popular answers to real survey questions, in two teams, with everyone on their own phone. Any number of
          players, odd or even.
        </p>
        <div className="mt-5 grid gap-3">
          <button
            type="button"
            onClick={() => openHub('host')}
            className="flex items-center gap-4 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 text-zinc-950 px-5 py-4 text-left"
          >
            <Crown className="w-7 h-7 shrink-0" />
            <span>
              <span className="block text-lg font-black">Host a game</span>
              <span className="block text-sm font-semibold opacity-80">Get a code to share with the family</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => openHub('join')}
            className="flex items-center gap-4 rounded-2xl bg-zinc-800 border border-white/10 text-white px-5 py-4 text-left"
          >
            <LogIn className="w-7 h-7 shrink-0 text-sky-300" />
            <span>
              <span className="block text-lg font-black">Join a game</span>
              <span className="block text-sm font-semibold text-zinc-400">Enter the host's 5-letter code</span>
            </span>
          </button>
        </div>
        <button type="button" onClick={() => setRules((v) => !v)} className="mt-5 flex items-center gap-1 text-sm font-bold text-zinc-300">
          How to play <ChevronDown className={`w-4 h-4 transition-transform ${rules ? 'rotate-180' : ''}`} />
        </button>
        {rules && (
          <div className="mt-3">
            <HowToPlay />
          </div>
        )}
      </Sheet>
    );
  }

  if (mode === 'host') {
    return (
      <Sheet
        open
        onClose={closeHub}
        eyebrow={GAME_NAME}
        title="Host a game"
        footer={
          <button
            type="button"
            disabled={!nameOk}
            onClick={() => hostGame(settings)}
            className="w-full h-13 py-3.5 rounded-2xl bg-amber-400 text-zinc-950 font-black text-base disabled:opacity-40"
          >
            Create game
          </button>
        }
      >
        <div className="space-y-5">
          {nameField}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Rounds</div>
            <Segmented
              value={settings.rounds}
              onChange={(rounds) => setSettings((s) => ({ ...s, rounds }))}
              options={[
                { value: 3, label: '3', hint: 'Quick' },
                { value: 4, label: '4', hint: 'Classic' },
                { value: 5, label: '5', hint: 'Long' },
              ]}
            />
            <p className="mt-2 text-xs text-zinc-500">The last rounds are worth double and triple points.</p>
          </div>
          <Toggle
            checked={settings.lightning}
            onChange={(lightning) => setSettings((s) => ({ ...s, lightning }))}
            title="Lightning round"
            hint="The winning team plays for 200 points at the end"
            Icon={Zap}
          />
          <Toggle
            checked={settings.familyFriendly}
            onChange={(familyFriendly) => setSettings((s) => ({ ...s, familyFriendly }))}
            title="Family-friendly questions"
            hint="Skips questions with grown-up answers"
            Icon={ShieldCheck}
          />
          <p className="text-xs text-zinc-500 leading-relaxed">
            Your phone runs the game, so keep the app open on it. You play too: you'll never see an answer before everyone else.
          </p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={closeHub}
      eyebrow={GAME_NAME}
      title="Join a game"
      footer={
        <button
          type="button"
          disabled={!codeOk || (!screen && !nameOk)}
          onClick={() => joinGame(code, screen)}
          className="w-full py-3.5 rounded-2xl bg-sky-400 text-zinc-950 font-black text-base disabled:opacity-40"
        >
          {screen ? 'Show the board here' : me ? `Join as ${me.name}` : 'Join'}
        </button>
      }
    >
      <div className="space-y-5">
        <label className="block">
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Game code</span>
          <input
            value={code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
            placeholder="ABCDE"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            maxLength={5}
            className="mt-1.5 w-full h-16 px-4 rounded-xl bg-zinc-800 border border-white/10 focus:border-sky-400/60 outline-none text-white text-3xl font-black tracking-[0.4em] text-center uppercase placeholder:text-zinc-600"
          />
        </label>
        {!screen && nameField}
        <Toggle
          checked={screen}
          onChange={setScreen}
          title="Use as the TV screen"
          hint="Shows the board for the room; this device doesn't play"
          Icon={MonitorPlay}
        />
        <p className="flex items-start gap-2 text-xs text-zinc-500">
          <Users className="w-4 h-4 shrink-0" />
          Teams are picked at random by the host's phone once everyone is in.
        </p>
      </div>
    </Sheet>
  );
};

export default PartyHub;
