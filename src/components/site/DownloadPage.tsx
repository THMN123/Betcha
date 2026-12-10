import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  MonitorSmartphone,
  Loader2,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { QR } from '../ui/QR';
import { linkTo } from '../../lib/route';
import { PUBLIC_WEB_URL, isNativeApp } from '../../native/platform';
import { RELEASES_PAGE, SIGNING_CERT_SHA256, formatDate, formatSize, loadBuilds, type AppBuild } from '../../lib/releases';
import { GAME_NAME } from '../../party/name';
import { SiteBackdrop, SiteFooter, SiteNav } from './SiteChrome';

type Device = 'android' | 'ios' | 'other';

function detectDevice(): Device {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
}

/** Release notes are short markdown: show headings, bullets and paragraphs as plain text. */
const Notes: React.FC<{ text: string }> = ({ text }) => {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'))
    .filter((l) => l.trim() && !/^\*\*Full Changelog/i.test(l) && !/^Full Changelog/i.test(l));
  if (!lines.length) return null;
  return (
    <div className="space-y-1.5 text-sm text-zinc-400 leading-relaxed">
      {lines.map((l, i) => {
        const bullet = l.match(/^\s*[-*]\s+(.*)$/);
        const heading = l.match(/^#+\s+(.*)$/);
        if (heading) return <div key={i} className="pt-1 font-bold text-zinc-200">{heading[1]}</div>;
        if (bullet)
          return (
            <div key={i} className="flex gap-2">
              <span className="text-emerald-400">•</span>
              <span>{bullet[1]}</span>
            </div>
          );
        return <p key={i}>{l}</p>;
      })}
    </div>
  );
};

const STEPS = [
  {
    icon: Download,
    title: 'Download',
    text: 'Tap Download APK. Chrome warns that this type of file can be harmful (it says that about every APK): tap Download anyway.',
  },
  {
    icon: FolderOpen,
    title: 'Open the file',
    text: 'Tap Open when the download finishes, or find the Betcha file in your Files app under Downloads.',
  },
  {
    icon: Settings2,
    title: 'Allow the install',
    text: 'The first time, Android asks for permission to install apps from Chrome (or your Files app). Tap Settings, turn on “Allow from this source”, then go back.',
  },
  {
    icon: ShieldCheck,
    title: 'Install',
    text: 'Tap Install. If Google Play Protect warns about an unknown app, tap More details, then Install anyway. Betcha isn’t on the Play Store, so Play Protect doesn’t know it yet.',
  },
  {
    icon: Play,
    title: 'Play',
    text: 'Open Betcha from your home screen and log in with the same account you use on the website.',
  },
];

const DownloadPage: React.FC<{ signedIn?: boolean }> = ({ signedIn = false }) => {
  const [builds, setBuilds] = useState<AppBuild[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const device = useMemo(detectDevice, []);
  const pageUrl = `${isNativeApp ? PUBLIC_WEB_URL : window.location.origin}/download`;

  useEffect(() => {
    document.title = 'Download Betcha for Android';
    return () => {
      document.title = 'Betcha — Challenge Friends to Arcade Games';
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setError(false);
    loadBuilds()
      .then((b) => alive && setBuilds(b))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const latest = builds?.find((b) => !b.prerelease) ?? builds?.[0] ?? null;

  return (
    <div className="relative min-h-[100dvh] bg-zinc-950 text-zinc-100 font-sans antialiased overflow-x-hidden">
      <SiteBackdrop />
      <SiteNav signedIn={signedIn} />

      <main className="relative max-w-6xl mx-auto px-4">
        {/* Latest build */}
        <section className="pt-8 sm:pt-14 pb-12 grid lg:grid-cols-[1.15fr_0.85fr] gap-10 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/[0.07] text-xs font-bold text-emerald-200">
              <Smartphone className="w-3.5 h-3.5" /> Android app · free
            </div>
            <h1 className="mt-5 text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white leading-[1.05]">
              Betcha on your phone
            </h1>
            <p className="mt-4 text-lg text-zinc-400 leading-relaxed max-w-xl">
              Download the app straight from here and install it in a minute. It works on any Android phone with Android 8.0 or newer.
            </p>

            {device === 'ios' && (
              <div className="mt-6 p-4 rounded-2xl border border-sky-400/25 bg-sky-400/[0.07] text-sm text-sky-100 flex gap-3 max-w-xl">
                <MonitorSmartphone className="w-5 h-5 shrink-0 text-sky-300" />
                <span>
                  The app is for Android only. On iPhone and iPad, play on the website instead:{' '}
                  <a href="#iphone" className="font-bold underline underline-offset-2">
                    add it to your Home Screen
                  </a>{' '}
                  and it opens like an app.
                </span>
              </div>
            )}

            <div className="mt-8 max-w-xl rounded-3xl border border-white/10 bg-zinc-900/80 backdrop-blur-xl p-5 sm:p-6 shadow-2xl">
              {!builds && !error && (
                <div className="flex items-center gap-3 text-zinc-400" role="status">
                  <Loader2 className="w-5 h-5 animate-spin" /> Looking up the latest version…
                </div>
              )}
              {error && (
                <div className="space-y-4">
                  <div className="flex gap-3 text-sm text-zinc-300">
                    <AlertTriangle className="w-5 h-5 shrink-0 text-amber-300" />
                    <span>We couldn’t load the list of versions just now. Check your connection and try again.</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={RELEASES_PAGE}
                      target="_blank"
                      rel="noreferrer"
                      className="h-12 px-5 rounded-full bg-emerald-400 text-zinc-950 font-extrabold inline-flex items-center gap-2"
                    >
                      Open the downloads on GitHub <ExternalLink className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => setAttempt((a) => a + 1)}
                      className="h-12 px-5 rounded-full border border-white/15 text-white font-bold inline-flex items-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4" /> Try again
                    </button>
                  </div>
                </div>
              )}
              {builds && !latest && <p className="text-zinc-400">No versions have been published yet. Check back soon.</p>}
              {latest && (
                <>
                  <div className="flex items-center gap-4">
                    <img src="/logo-120.png" alt="" className="w-16 h-16 rounded-2xl shadow-lg" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xl font-extrabold text-white">Betcha {latest.version}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 text-[11px] font-bold uppercase tracking-wide">
                          Latest
                        </span>
                      </div>
                      <div className="mt-0.5 text-sm text-zinc-400">
                        {formatDate(latest.publishedAt)} · {formatSize(latest.size)}
                      </div>
                    </div>
                  </div>
                  <a
                    href={latest.url}
                    download={latest.url.startsWith('/') ? latest.fileName : undefined}
                    className="mt-5 h-14 w-full rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-lg font-extrabold flex items-center justify-center gap-2.5 shadow-[0_10px_40px_-12px_rgba(52,211,153,0.8)]"
                  >
                    <Download className="w-5 h-5" /> Download APK
                  </a>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Android 8.0 or newer
                    </span>
                    <span className="flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Installs over older versions
                    </span>
                  </div>
                  {latest.notes && (
                    <details className="mt-4 group">
                      <summary className="cursor-pointer text-sm font-bold text-zinc-300 hover:text-white list-none [&::-webkit-details-marker]:hidden">
                        What’s new <span className="text-zinc-500 group-open:hidden">▸</span>
                        <span className="text-zinc-500 hidden group-open:inline">▾</span>
                      </summary>
                      <div className="mt-2">
                        <Notes text={latest.notes} />
                      </div>
                    </details>
                  )}
                </>
              )}
            </div>
          </div>

          {/* On a computer: hand off to the phone */}
          <div className="hidden lg:flex justify-center">
            <div className="relative rounded-[2rem] border border-white/10 bg-zinc-900/70 p-8 text-center max-w-sm">
              <div className="absolute -inset-4 rounded-[2.5rem] bg-emerald-400/[0.07] blur-2xl -z-10" aria-hidden="true" />
              <QR text={pageUrl} size={200} alt="QR code that opens this download page" />
              <h2 className="mt-5 text-lg font-extrabold text-white">On a computer?</h2>
              <p className="mt-1 text-sm text-zinc-400 leading-relaxed">
                Point your Android phone’s camera at this code to open this page there, then tap Download APK.
              </p>
            </div>
          </div>
        </section>

        {/* Install steps */}
        <section id="install" className="scroll-mt-20 py-12">
          <h2 className="text-3xl font-black text-white tracking-tight">How to install</h2>
          <p className="mt-2 text-zinc-400">Five quick steps, only the first time. The screens look a little different on each phone.</p>
          <ol className="mt-8 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-3xl border border-white/[0.08] bg-zinc-900/60 p-5">
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-2xl bg-emerald-400/10 border border-emerald-400/25 flex items-center justify-center">
                    <s.icon className="w-5 h-5 text-emerald-300" />
                  </span>
                  <span className="font-mono text-2xl font-black text-zinc-700">{i + 1}</span>
                </div>
                <h3 className="mt-4 font-extrabold text-white">{s.title}</h3>
                <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>

          <div className="mt-4 grid md:grid-cols-2 gap-3">
            <div className="rounded-3xl border border-white/[0.08] bg-zinc-900/60 p-5">
              <h3 className="font-extrabold text-white flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-emerald-300" /> Updating to a new version
              </h3>
              <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
                Download the newest version from this page and install it over the old one: no need to uninstall. You stay signed in, and
                your credits are safe because they live in your account, not on the phone.
              </p>
            </div>
            <div className="rounded-3xl border border-white/[0.08] bg-zinc-900/60 p-5">
              <h3 className="font-extrabold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300" /> “App not installed”?
              </h3>
              <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed">
                Check that there’s space on the phone and the download finished. If you got Betcha somewhere other than this page, uninstall
                that copy first, then install this one.
              </p>
            </div>
          </div>
        </section>

        {/* iPhone and computers */}
        <section id="iphone" className="scroll-mt-20 py-12">
          <div className="rounded-[2rem] border border-white/[0.08] bg-gradient-to-br from-sky-500/[0.1] via-zinc-900/70 to-zinc-900/70 p-6 sm:p-8 grid md:grid-cols-[1fr_auto] gap-6 items-center">
            <div>
              <h2 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
                <MonitorSmartphone className="w-6 h-6 text-sky-300" /> iPhone, iPad or a computer
              </h2>
              <p className="mt-2 text-zinc-400 leading-relaxed max-w-2xl">
                There’s no iPhone app, but the website does everything the app does, including {GAME_NAME}. On iPhone, open{' '}
                <span className="text-white font-semibold">{PUBLIC_WEB_URL.replace(/^https?:\/\//, '')}</span> in Safari, tap the Share button,
                then <span className="text-white font-semibold">Add to Home Screen</span>. Betcha then opens full screen from its own icon.
              </p>
            </div>
            <a
              href="/"
              onClick={linkTo('home')}
              className="h-12 px-6 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-extrabold inline-flex items-center justify-center gap-2"
            >
              Play in the browser <ArrowRight className="w-4 h-4" />
            </a>
          </div>
        </section>

        {/* Every version */}
        <section id="versions" className="scroll-mt-20 py-12">
          <h2 className="text-3xl font-black text-white tracking-tight">All versions</h2>
          <p className="mt-2 text-zinc-400">Every Android build we’ve released, newest first. Pick the latest unless you need an older one.</p>
          <div className="mt-6 rounded-3xl border border-white/[0.08] bg-zinc-900/50 divide-y divide-white/[0.06] overflow-hidden">
            {!builds && !error && <div className="p-5 text-sm text-zinc-500">Loading…</div>}
            {error && (
              <div className="p-5 text-sm text-zinc-400">
                Couldn’t load the list.{' '}
                <a href={RELEASES_PAGE} target="_blank" rel="noreferrer" className="text-emerald-300 underline underline-offset-2">
                  See every version on GitHub
                </a>
                .
              </div>
            )}
            {builds?.length === 0 && <div className="p-5 text-sm text-zinc-500">Nothing published yet.</div>}
            {builds?.map((b) => (
              <div key={b.version + b.publishedAt} className="p-5 flex flex-col sm:flex-row gap-4 sm:items-start">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-extrabold text-white">Version {b.version}</span>
                    {b === latest && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 text-[11px] font-bold uppercase tracking-wide">
                        Latest
                      </span>
                    )}
                    {b.prerelease && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-bold uppercase tracking-wide">
                        Test build
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm text-zinc-500">
                    {formatDate(b.publishedAt)} · {formatSize(b.size)} · {b.fileName}
                  </div>
                  {b.notes && (
                    <div className="mt-3">
                      <Notes text={b.notes} />
                    </div>
                  )}
                  {b.sha256 && <div className="mt-3 font-mono text-[11px] text-zinc-600 break-all">SHA-256 {b.sha256}</div>}
                </div>
                <a
                  href={b.url}
                  download={b.url.startsWith('/') ? b.fileName : undefined}
                  className={`h-11 px-5 rounded-full font-bold text-sm inline-flex items-center justify-center gap-2 shrink-0 ${
                    b === latest ? 'bg-emerald-400 hover:bg-emerald-300 text-zinc-950' : 'border border-white/15 hover:bg-white/[0.05] text-white'
                  }`}
                >
                  <Download className="w-4 h-4" /> Download
                </a>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-zinc-500 leading-relaxed">
            Every version is signed with the same Betcha key, which is why new versions install over old ones. Signing certificate
            SHA-256: <span className="font-mono break-all">{SIGNING_CERT_SHA256}</span>. Builds are also published on{' '}
            <a href={RELEASES_PAGE} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-zinc-300">
              GitHub
            </a>
            .
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
};

export default DownloadPage;
