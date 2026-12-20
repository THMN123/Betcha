import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Crown,
  Download,
  Eye,
  Gamepad2,
  Link2,
  LogIn,
  PartyPopper,
  Repeat,
  ShieldCheck,
  Smartphone,
  Trophy,
  Tv,
  Users,
  Zap,
} from 'lucide-react';
import GameCover, { GAME_ACCENT } from '../ui/GameCover';
import { GAMES_LIST } from '../../data/initialData';
import { linkTo, pathOf } from '../../lib/route';
import { useParty } from '../../party/PartyContext';
import { GAME_NAME } from '../../party/name';
import MafiaCard from '../mafia/MafiaCard';
import { SiteBackdrop, SiteFooter, SiteNav, type NavLink } from './SiteChrome';

const SECTIONS: NavLink[] = [
  { label: 'How it works', target: 'how' },
  { label: 'Games', target: 'games' },
  { label: 'Fair play', target: 'fair' },
  { label: 'Game night', target: 'game-night' },
  { label: 'FAQ', target: 'faq' },
];

/** Fades a block in the first time it scrolls into view. */
const Reveal: React.FC<{ children: React.ReactNode; className?: string; delay?: number }> = ({ children, className = '', delay = 0 }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`reveal ${shown ? 'reveal-in' : ''} ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
};

const SectionTitle: React.FC<{ eyebrow: string; title: string; text?: string; accent?: string }> = ({
  eyebrow,
  title,
  text,
  accent = 'text-emerald-300',
}) => (
  <div className="max-w-2xl">
    <div className={`text-xs font-bold uppercase tracking-[0.2em] ${accent}`}>{eyebrow}</div>
    <h2 className="mt-2 text-3xl sm:text-4xl font-black text-white tracking-tight">{title}</h2>
    {text && <p className="mt-3 text-base sm:text-lg text-zinc-400 leading-relaxed">{text}</p>}
  </div>
);

/** A make-believe live match for the hero: "You" climbs from third to first. */
const MatchMock: React.FC = () => {
  const [you, setYou] = useState(640);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setYou(1310);
      return;
    }
    const t = window.setInterval(() => setYou((s) => (s >= 1310 ? 640 : s + 10)), 90);
    return () => window.clearInterval(t);
  }, []);
  const rows = [
    { name: 'Alex', score: 1240, color: 'bg-sky-400' },
    { name: 'Sam', score: 1105, color: 'bg-violet-400' },
    { name: 'You', score: you, color: 'bg-emerald-400', me: true },
    { name: 'Jordan', score: 860, color: 'bg-amber-400' },
  ].sort((a, b) => b.score - a.score);

  return (
    <div className="relative w-full max-w-sm mx-auto">
      <div className="absolute -inset-6 rounded-[2.5rem] bg-emerald-400/10 blur-2xl" aria-hidden="true" />
      <div className="relative rounded-[1.75rem] border border-white/10 bg-zinc-900/90 backdrop-blur-xl shadow-2xl overflow-hidden">
        <GameCover gameId="snake" className="h-28">
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-900 via-zinc-900/30 to-transparent" />
          <div className="absolute left-4 bottom-3 right-4 flex items-end justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">Cyber Snake · 4 players</div>
              <div className="text-lg font-extrabold text-white leading-tight">Friday snake-off</div>
            </div>
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/40 text-[11px] font-bold text-rose-200">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" /> LIVE
            </span>
          </div>
        </GameCover>
        <div className="px-4 pt-3 pb-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Pot</span>
            <span className="font-mono font-bold text-amber-300">40 cr · winner takes all</span>
          </div>
          <ol className="mt-3 space-y-1.5">
            {rows.map((r, i) => (
              <li
                key={r.name}
                className={`flex items-center gap-3 rounded-xl px-3 h-11 transition-colors ${
                  r.me ? 'bg-emerald-400/10 border border-emerald-400/30' : 'bg-white/[0.03] border border-transparent'
                }`}
              >
                <span className={`w-5 text-sm font-black ${i === 0 ? 'text-amber-300' : 'text-zinc-500'}`}>{i + 1}</span>
                <span className={`w-7 h-7 rounded-full ${r.color} text-zinc-950 text-xs font-black flex items-center justify-center`}>
                  {r.name[0]}
                </span>
                <span className={`flex-1 text-sm font-bold ${r.me ? 'text-white' : 'text-zinc-300'}`}>{r.name}</span>
                {i === 0 && <Crown className="w-4 h-4 text-amber-300" aria-label="Leading" />}
                <span className="font-mono text-sm font-bold text-white tabular-nums w-14 text-right">{r.score.toLocaleString()}</span>
              </li>
            ))}
          </ol>
          <div className="mt-3 text-[11px] text-zinc-500 text-center">Same game for everyone · scores checked by the server</div>
        </div>
      </div>
    </div>
  );
};

/** A tiny survey board for the game night section. */
const BoardMock: React.FC = () => {
  const answers: [string | null, number | null][] = [
    ['Turkey', 41],
    ['Presents', 23],
    ['Family', 14],
    [null, null],
    ['Crackers', 6],
  ];
  return (
    <div className="relative rounded-[1.75rem] border border-amber-300/20 bg-gradient-to-b from-zinc-900 to-zinc-950 p-4 sm:p-5 shadow-2xl">
      <div className="flex items-center justify-between">
        <div className="px-3 py-1 rounded-full bg-amber-400/15 text-amber-200 text-[11px] font-bold uppercase tracking-wider">Round 2 · double</div>
        <div className="font-mono text-sm font-black text-white">
          Bank <span className="text-amber-300">168</span>
        </div>
      </div>
      <p className="mt-3 text-base sm:text-lg font-extrabold text-white leading-snug">Name something you look forward to at Christmas.</p>
      <ol className="mt-3 grid gap-1.5">
        {answers.map(([text, pts], i) => (
          <li
            key={i}
            className={`h-10 rounded-xl flex items-center px-3 text-sm font-bold ${
              text ? 'bg-sky-500/15 border border-sky-300/25 text-white' : 'bg-white/[0.04] border border-white/[0.06] text-zinc-500'
            }`}
          >
            <span className="w-6 text-xs text-zinc-400">{i + 1}</span>
            <span className="flex-1">{text ?? '?'}</span>
            {pts !== null && <span className="font-mono text-amber-300">{pts}</span>}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center justify-between">
        <div className="flex gap-1.5" aria-label="Two strikes">
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={`w-8 h-8 rounded-lg flex items-center justify-center text-base font-black ${
                i < 2 ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40' : 'bg-white/[0.04] text-zinc-600 border border-white/[0.06]'
              }`}
            >
              ✕
            </span>
          ))}
        </div>
        <div className="flex items-center gap-3 text-xs font-bold">
          <span className="text-amber-300">Elves 212</span>
          <span className="text-sky-300">Reindeer 187</span>
        </div>
      </div>
    </div>
  );
};

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: 'Is this real money?',
    a: 'No. Betcha runs on play credits. They have no cash value and can’t be bought or withdrawn. New accounts start with 25 credits, and you can claim free credits every day.',
  },
  {
    q: 'Do I need an account?',
    a: `For challenges, yes: sign up with email or Google in a few seconds, so your credits and results follow you. ${GAME_NAME}, the family game, needs no account at all.`,
  },
  {
    q: 'How do you stop cheating?',
    a: 'Everyone in a match gets the exact same game. When a run ends, the server replays every move with the same game code and only that score counts. Runs that look superhuman are held for a person to review before any credits move.',
  },
  {
    q: 'What happens with a tie?',
    a: 'Tied players share the prize for the places they share, equally. A 5% fee comes off the pot.',
  },
  {
    q: 'Which phones does it work on?',
    a: (
      <>
        Any phone or computer with a modern browser. On Android you can also install the app (Android 8.0 or newer) from the{' '}
        <a href={pathOf('download')} onClick={linkTo('download')} className="text-emerald-300 underline underline-offset-2">
          download page
        </a>
        . On iPhone, use the website and add it to your Home Screen.
      </>
    ),
  },
];

const LandingPage: React.FC = () => {
  const { openHub } = useParty();

  return (
    <div className="relative min-h-[100dvh] bg-zinc-950 text-zinc-100 font-sans antialiased overflow-x-hidden selection:bg-emerald-400 selection:text-zinc-950">
      <SiteBackdrop />
      <SiteNav links={SECTIONS} />

      <main className="relative">
        {/* Hero */}
        <section className="max-w-6xl mx-auto px-4 pt-10 sm:pt-16 pb-16 sm:pb-24 grid lg:grid-cols-[1.1fr_0.9fr] gap-12 lg:gap-10 items-center">
          <div className="text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/[0.07] text-xs font-bold text-emerald-200">
              <Zap className="w-3.5 h-3.5" /> Quick arcade games · play credits · friends
            </div>
            <h1 className="mt-5 text-[2.6rem] leading-[1.05] sm:text-6xl lg:text-[4.2rem] font-black tracking-tight text-white">
              Beat your friends.
              <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 via-teal-200 to-sky-300">Take the pot.</span>
            </h1>
            <p className="mt-5 text-lg sm:text-xl text-zinc-400 leading-relaxed max-w-xl mx-auto lg:mx-0">
              Challenge friends to one-minute arcade games. Everyone buys in with play credits, plays the exact same game, and the best
              score wins the pot.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center lg:justify-start">
              <a
                href={pathOf('signup')}
                onClick={linkTo('signup')}
                className="group h-14 px-7 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-[0_10px_40px_-10px_rgba(52,211,153,0.7)]"
              >
                Sign up free <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
              </a>
              <a
                href={pathOf('login')}
                onClick={linkTo('login')}
                className="h-14 px-7 rounded-full border border-white/15 hover:border-white/30 hover:bg-white/[0.05] text-white text-base font-bold inline-flex items-center justify-center gap-2"
              >
                <LogIn className="w-5 h-5" /> Log in
              </a>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 justify-center lg:justify-start text-sm text-zinc-500">
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" /> 25 free credits to start
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" /> No real money
              </span>
              <span className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-400" /> Browser or Android app
              </span>
            </div>
          </div>
          <Reveal>
            <MatchMock />
          </Reveal>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 max-w-6xl mx-auto px-4 py-16 sm:py-20">
          <Reveal>
            <SectionTitle eyebrow="How it works" title="A challenge takes about two minutes" />
          </Reveal>
          <div className="mt-10 grid md:grid-cols-3 gap-4">
            {[
              {
                icon: Link2,
                title: 'Create a challenge',
                text: 'Pick a game, a buy-in and 2, 4 or 8 players. Share the invite link and friends join with one tap.',
              },
              {
                icon: Gamepad2,
                title: 'Everyone plays the same game',
                text: 'When the host starts, every player gets the identical level and one run. No luck of the draw, just skill.',
              },
              {
                icon: Trophy,
                title: 'Best score takes the pot',
                text: 'Winner takes all, or 70/30 for first and second. Credits are paid out automatically once the last run is checked.',
              },
            ].map((s, i) => (
              <Reveal key={s.title} delay={i * 90}>
                <div className="h-full rounded-3xl border border-white/[0.08] bg-zinc-900/60 p-6">
                  <div className="flex items-center gap-3">
                    <span className="w-11 h-11 rounded-2xl bg-emerald-400/10 border border-emerald-400/25 flex items-center justify-center">
                      <s.icon className="w-5 h-5 text-emerald-300" />
                    </span>
                    <span className="font-mono text-sm font-bold text-zinc-500">0{i + 1}</span>
                  </div>
                  <h3 className="mt-5 text-xl font-extrabold text-white">{s.title}</h3>
                  <p className="mt-2 text-zinc-400 leading-relaxed">{s.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Games */}
        <section id="games" className="scroll-mt-20 max-w-6xl mx-auto px-4 py-16 sm:py-20">
          <Reveal>
            <SectionTitle
              eyebrow="The games"
              title="Easy to learn. Hard to beat."
              text="Three fast arcade games built for head-to-head play. Practise any of them for free before you put credits on it."
            />
          </Reveal>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {GAMES_LIST.map((g, i) => (
              <Reveal key={g.id} delay={i * 90}>
                <article className="h-full rounded-3xl border border-white/[0.08] bg-zinc-900/60 overflow-hidden">
                  <GameCover gameId={g.id} className="aspect-[16/10]" />
                  <div className="p-5">
                    <div className={`text-[11px] font-bold uppercase tracking-[0.16em] ${GAME_ACCENT[g.id].text}`}>{g.category}</div>
                    <h3 className="mt-1 text-xl font-extrabold text-white">{g.title}</h3>
                    <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{g.description}</p>
                    <div className="mt-4 flex gap-2 text-xs font-semibold text-zinc-400">
                      <span className="px-2.5 py-1 rounded-full bg-white/[0.05]">{g.difficulty}</span>
                      <span className="px-2.5 py-1 rounded-full bg-white/[0.05]">{g.avgDuration}</span>
                    </div>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Fair play */}
        <section id="fair" className="scroll-mt-20 max-w-6xl mx-auto px-4 py-16 sm:py-20">
          <div className="rounded-[2rem] border border-white/[0.08] bg-gradient-to-br from-indigo-500/[0.12] via-zinc-900/70 to-emerald-500/[0.08] p-6 sm:p-10 grid lg:grid-cols-[0.9fr_1.1fr] gap-10 items-center">
            <Reveal>
              <SectionTitle
                eyebrow="Fair play"
                accent="text-indigo-300"
                title="Every score is checked"
                text="Your phone doesn't decide who wins. The server does, by playing your run back move for move."
              />
            </Reveal>
            <div className="grid sm:grid-cols-2 gap-3">
              {[
                { icon: Repeat, title: 'Replayed on the server', text: 'Only the score the server gets when it replays your moves counts.' },
                { icon: Eye, title: 'Hidden level', text: 'Nobody sees the level until their run starts, so no one can practise it first.' },
                { icon: ShieldCheck, title: 'Credits held safely', text: 'Buy-ins wait in the pot until the match ends. Leave before the start for a refund.' },
                { icon: Users, title: 'People review oddities', text: 'Superhuman runs are held for review before any credits move.' },
              ].map((f, i) => (
                <Reveal key={f.title} delay={i * 70}>
                  <div className="h-full rounded-2xl bg-zinc-950/60 border border-white/[0.06] p-4">
                    <f.icon className="w-5 h-5 text-indigo-300" />
                    <h3 className="mt-3 font-extrabold text-white">{f.title}</h3>
                    <p className="mt-1 text-sm text-zinc-400 leading-relaxed">{f.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Game night */}
        <section id="game-night" className="scroll-mt-20 max-w-6xl mx-auto px-4 py-16 sm:py-20">
          <div className="grid lg:grid-cols-2 gap-10 lg:gap-14 items-center">
            <Reveal className="order-2 lg:order-1">
              <BoardMock />
            </Reveal>
            <div className="order-1 lg:order-2">
              <Reveal>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-300/25 text-xs font-bold text-amber-200">
                  <PartyPopper className="w-3.5 h-3.5" /> Family game night · free · no account
                </div>
                <h2 className="mt-4 text-3xl sm:text-4xl font-black text-white tracking-tight">{GAME_NAME}</h2>
                <p className="mt-3 text-base sm:text-lg text-zinc-400 leading-relaxed">
                  Guess the most popular answers to real survey questions, in two teams. Perfect for the holidays: one phone hosts, everyone
                  else joins on theirs.
                </p>
                <ul className="mt-6 space-y-3">
                  {[
                    { icon: Smartphone, text: 'Join with a code or by scanning a QR code. Any number of players, odd or even.' },
                    { icon: Users, text: 'Teams are picked at random, so everyone sits with their new team.' },
                    { icon: Zap, text: 'Face-offs, three strikes, steals, double and triple rounds, then the Lightning round.' },
                    { icon: Tv, text: 'Put the board on the TV with a laptop.' },
                  ].map((b) => (
                    <li key={b.text} className="flex gap-3 text-zinc-300">
                      <span className="mt-0.5 w-8 h-8 shrink-0 rounded-xl bg-amber-400/10 flex items-center justify-center">
                        <b.icon className="w-4 h-4 text-amber-300" />
                      </span>
                      <span className="leading-relaxed">{b.text}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-7 flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={() => openHub('host')}
                    className="h-12 px-6 rounded-full bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold inline-flex items-center justify-center gap-2"
                  >
                    <Crown className="w-4 h-4" /> Host a game
                  </button>
                  <button
                    type="button"
                    onClick={() => openHub('join')}
                    className="h-12 px-6 rounded-full border border-white/15 hover:bg-white/[0.05] text-white font-bold inline-flex items-center justify-center gap-2"
                  >
                    <LogIn className="w-4 h-4" /> Join with a code
                  </button>
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Midnight Mafia: the other party game */}
        <section id="mafia" className="scroll-mt-20 max-w-6xl mx-auto px-4 pb-4">
          <Reveal>
            <MafiaCard />
          </Reveal>
        </section>

        {/* Get the app */}
        <section id="app" className="scroll-mt-20 max-w-6xl mx-auto px-4 py-16 sm:py-20">
          <Reveal>
            <div className="relative overflow-hidden rounded-[2rem] border border-emerald-400/20 bg-gradient-to-br from-emerald-500/[0.14] via-zinc-900 to-zinc-900 p-6 sm:p-10 flex flex-col md:flex-row gap-8 md:items-center">
              <div className="absolute -right-16 -bottom-24 w-72 h-72 rounded-full bg-emerald-400/15 blur-3xl" aria-hidden="true" />
              <img src="/logo-120.png" alt="" className="relative w-20 h-20 rounded-3xl shadow-2xl" />
              <div className="relative flex-1">
                <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Get the Android app</h2>
                <p className="mt-2 text-zinc-400 leading-relaxed max-w-xl">
                  Faster to open, full screen, with vibration and invite links that open straight in the app. Free, for Android 8.0 and newer.
                  On iPhone, add this website to your Home Screen.
                </p>
              </div>
              <a
                href={pathOf('download')}
                onClick={linkTo('download')}
                className="relative py-3.5 px-6 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-extrabold inline-flex items-center justify-center gap-2 shrink-0"
              >
                <Download className="w-5 h-5" /> Download
              </a>
            </div>
          </Reveal>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 max-w-3xl mx-auto px-4 py-16 sm:py-20">
          <Reveal>
            <SectionTitle eyebrow="Questions" title="Good to know" />
          </Reveal>
          <div className="mt-8 divide-y divide-white/[0.07] border-y border-white/[0.07]">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-1">
                <summary className="flex items-center justify-between gap-4 py-4 cursor-pointer list-none text-lg font-bold text-white [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <ChevronDown className="w-5 h-5 shrink-0 text-zinc-500 transition-transform group-open:rotate-180" />
                </summary>
                <p className="pb-5 -mt-1 text-zinc-400 leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final call */}
        <section className="max-w-6xl mx-auto px-4 pt-4 pb-8">
          <Reveal>
            <div className="text-center rounded-[2rem] border border-white/[0.08] bg-zinc-900/60 px-6 py-14">
              <h2 className="text-3xl sm:text-5xl font-black text-white tracking-tight">Ready to play?</h2>
              <p className="mt-3 text-zinc-400 text-lg">Make an account, grab your free credits and send your first challenge.</p>
              <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
                <a
                  href={pathOf('signup')}
                  onClick={linkTo('signup')}
                  className="h-14 px-8 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-base font-extrabold inline-flex items-center justify-center gap-2"
                >
                  Sign up free <ArrowRight className="w-5 h-5" />
                </a>
                <a
                  href={pathOf('login')}
                  onClick={linkTo('login')}
                  className="h-14 px-8 rounded-full border border-white/15 hover:bg-white/[0.05] text-white text-base font-bold inline-flex items-center justify-center"
                >
                  I already have an account
                </a>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
};

export default LandingPage;
