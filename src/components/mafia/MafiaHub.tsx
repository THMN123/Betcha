import React, { useEffect, useState } from 'react';
import { Crown, LogIn, MonitorPlay, ChevronDown, Stethoscope, Search, Shuffle, Eye, Sparkles } from 'lucide-react';
import Sheet from '../ui/Sheet';
import { useParty } from '../../party/PartyContext';
import { cleanCode } from '../../party/net';
import { DEFAULT_SETTINGS, MIN_PLAYERS, ROLE_INFO, TWISTS, type Settings } from '../../mafia/engine';
import { MAFIA_NAME } from '../../mafia/name';
import { NameField, Segmented, Toggle } from '../party/PartyHub';

const SETTINGS_KEY = 'betcha_mafia_settings';

function savedSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const MafiaRules: React.FC = () => (
  <div className="space-y-4 text-sm text-zinc-300">
    <ol className="space-y-2 list-decimal pl-5 marker:text-zinc-500 marker:font-bold">
      <li>Everyone joins on their own phone. Each phone secretly deals you a role: keep your screen to yourself.</li>
      <li>
        <b className="text-white">Night:</b> everyone taps a name, so nobody can tell who's who. The Mafia choose who to take, the Doctor
        protects someone, the Detective investigates, and everyone else picks who they suspect.
      </li>
      <li>
        <b className="text-white">Morning:</b> the phones tell the town who was taken, and draw a <b className="text-white">twist card</b>{' '}
        that changes the rules for the day.
      </li>
      <li>
        <b className="text-white">Day:</b> talk it over against the clock, then vote someone out. Most votes goes, ties and "skip" save
        everyone.
      </li>
      <li>The town wins when every Mafia member is out. The Mafia win when they match the rest of the town.</li>
    </ol>
    <div className="grid grid-cols-2 gap-2">
      {(['mafia', 'doctor', 'detective', 'jester', 'civilian'] as const).map((r) => (
        <div key={r} className="rounded-xl bg-zinc-800/60 border border-white/[0.06] p-2.5">
          <div className="font-black text-white">
            {ROLE_INFO[r].emoji} {ROLE_INFO[r].name}
          </div>
          <div className="text-xs text-zinc-400 mt-0.5 leading-snug">{ROLE_INFO[r].goal}</div>
        </div>
      ))}
    </div>
    <div>
      <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">Twist cards</div>
      <div className="flex flex-wrap gap-1.5">
        {Object.values(TWISTS).map((t) => (
          <span key={t.id} className="text-xs font-semibold rounded-full bg-violet-400/10 border border-violet-300/20 text-violet-200 px-2.5 py-1" title={t.text.replace('{who}', 'Someone')}>
            {t.emoji} {t.title}
          </span>
        ))}
      </div>
    </div>
  </div>
);

/** The game's settings (the host's lobby uses it too). */
export const MafiaSettingsForm: React.FC<{ settings: Settings; onChange: (s: Settings) => void }> = ({ settings, onChange }) => {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  return (
    <div className="space-y-4">
      <div>
        <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Mafia</div>
        <Segmented
          value={settings.mafia}
          onChange={(mafia) => set({ mafia })}
          options={[
            { value: 0, label: 'Auto', hint: '1 per 3–4' },
            { value: 1, label: '1' },
            { value: 2, label: '2' },
            { value: 3, label: '3' },
          ]}
        />
      </div>
      <div>
        <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">Time to talk each day</div>
        <Segmented
          value={settings.dayMinutes}
          onChange={(dayMinutes) => set({ dayMinutes })}
          options={[
            { value: 2, label: '2 min', hint: 'Quick' },
            { value: 3, label: '3 min', hint: 'Classic' },
            { value: 5, label: '5 min', hint: 'Debate' },
          ]}
        />
      </div>
      <Toggle checked={settings.twists} onChange={(twists) => set({ twists })} title="Twist cards" hint="A new rule every morning: Mayor, Secret ballot, Revenge…" Icon={Sparkles} />
      <Toggle checked={settings.doctor} onChange={(doctor) => set({ doctor })} title="Doctor" hint="Protects one player each night" Icon={Stethoscope} />
      <Toggle checked={settings.detective} onChange={(detective) => set({ detective })} title="Detective" hint="Checks one player each night (5+ players)" Icon={Search} />
      <Toggle checked={settings.jester} onChange={(jester) => set({ jester })} title="Jester" hint="Wins by getting voted out (6+ players)" Icon={Shuffle} />
      <Toggle checked={settings.reveal} onChange={(reveal) => set({ reveal })} title="Show roles when out" hint="Off: nobody knows until the end" Icon={Eye} />
    </div>
  );
};

/** Start or join a Midnight Mafia game. */
const MafiaHub: React.FC = () => {
  const { hub, closeHub, openHub, hostMafia, joinGame, me, playerName, setPlayerName, profileName, signedIn } = useParty();
  const [settings, setSettings] = useState<Settings>(savedSettings);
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
  const open = (m: 'menu' | 'host' | 'join') => openHub(m, undefined, 'mafia');

  const nameField = (
    <NameField
      value={playerName}
      onChange={setPlayerName}
      placeholder={profileName || 'e.g. Uncle Teboho'}
      hint={
        playerName.trim()
          ? 'Saved on this phone for every game. Change it any time from the ⋯ menu.'
          : signedIn
            ? `Leave it empty to play as ${profileName || 'your profile name'}.`
            : "No account needed. It's saved on this phone, so you only type it once."
      }
    />
  );

  if (mode === 'menu') {
    return (
      <Sheet open onClose={closeHub} eyebrow="Party game" title={MAFIA_NAME}>
        <p className="text-sm text-zinc-300 leading-relaxed">
          Who among you is Mafia? Secret roles, night-time schemes, accusations and votes, with your phones as the narrator. A twist card
          every morning changes the rules. {MIN_PLAYERS} or more players.
        </p>
        <div className="mt-5 grid gap-3">
          <button
            type="button"
            onClick={() => open('host')}
            className="flex items-center gap-4 rounded-2xl bg-gradient-to-r from-rose-500 to-violet-500 text-white px-5 py-4 text-left"
          >
            <Crown className="w-7 h-7 shrink-0" />
            <span>
              <span className="block text-lg font-black">Host a game</span>
              <span className="block text-sm font-semibold opacity-80">Get a code to share with the room</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => open('join')}
            className="flex items-center gap-4 rounded-2xl bg-zinc-800 border border-white/10 text-white px-5 py-4 text-left"
          >
            <LogIn className="w-7 h-7 shrink-0 text-violet-300" />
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
            <MafiaRules />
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
        eyebrow={MAFIA_NAME}
        title="Host a game"
        footer={
          <button
            type="button"
            disabled={!nameOk}
            onClick={() => {
              try {
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
              } catch {
                /* storage unavailable */
              }
              hostMafia(settings);
            }}
            className="w-full py-3.5 rounded-2xl bg-rose-500 text-white font-black text-base disabled:opacity-40"
          >
            Create game
          </button>
        }
      >
        <div className="space-y-5">
          {nameField}
          <MafiaSettingsForm settings={settings} onChange={setSettings} />
          <p className="text-xs text-zinc-500 leading-relaxed">
            Your phone runs the game, so keep the app open on it. You play too: the screen never shows you anyone else's role.
          </p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={closeHub}
      eyebrow={MAFIA_NAME}
      title="Join a game"
      footer={
        <button
          type="button"
          disabled={!codeOk || (!screen && !nameOk)}
          onClick={() => joinGame(code, screen, 'mafia')}
          className="w-full py-3.5 rounded-2xl bg-violet-400 text-zinc-950 font-black text-base disabled:opacity-40"
        >
          {screen ? 'Show the town here' : me ? `Join as ${me.name}` : 'Join'}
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
            maxLength={5}
            className="mt-1.5 w-full h-16 px-4 rounded-xl bg-zinc-800 border border-white/10 focus:border-violet-400/60 outline-none text-white text-3xl font-black tracking-[0.4em] text-center uppercase placeholder:text-zinc-600"
          />
        </label>
        {!screen && nameField}
        <Toggle checked={screen} onChange={setScreen} title="Use as the TV screen" hint="Narrates for the room; this device doesn't play" Icon={MonitorPlay} />
      </div>
    </Sheet>
  );
};

export default MafiaHub;
