import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { linkTo, pathOf } from '../../lib/route';

export interface NavLink {
  label: string;
  /** Section id on the same page. */
  target: string;
}

export function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Website header: logo, section links, Log in and Sign up (or "Open Betcha" when signed in). */
export const SiteNav: React.FC<{ links?: NavLink[]; signedIn?: boolean }> = ({ links = [], signedIn = false }) => {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 pt-[env(safe-area-inset-top)] transition-colors ${
        scrolled ? 'bg-zinc-950/85 backdrop-blur-xl border-b border-white/[0.06]' : 'bg-transparent border-b border-transparent'
      }`}
    >
      <div className="max-w-6xl mx-auto h-16 px-4 flex items-center gap-3">
        <a href="/" onClick={linkTo('home')} className="flex items-center gap-2 shrink-0" aria-label="Betcha home">
          <img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg" />
          <span className="font-display font-extrabold text-lg tracking-tight text-white hidden min-[400px]:inline">
            BET<span className="text-emerald-400">CHA</span>
          </span>
        </a>

        {links.length > 0 && (
          <nav aria-label="Sections" className="hidden lg:flex items-center gap-1 ml-6">
            {links.map((l) => (
              <button
                key={l.target}
                type="button"
                onClick={() => scrollToSection(l.target)}
                className="px-3 py-2 rounded-lg text-sm font-semibold text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors"
              >
                {l.label}
              </button>
            ))}
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2">
          <a
            href={pathOf('download')}
            onClick={linkTo('download')}
            className="hidden md:inline-flex h-10 px-3.5 rounded-full items-center gap-2 text-sm font-semibold text-zinc-300 hover:text-white hover:bg-white/[0.05]"
          >
            <Download className="w-4 h-4" /> Get the app
          </a>
          {signedIn ? (
            <a
              href="/"
              onClick={linkTo('home')}
              className="h-10 px-5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-extrabold inline-flex items-center"
            >
              Open Betcha
            </a>
          ) : (
            <>
              <a
                href={pathOf('login')}
                onClick={linkTo('login')}
                className="h-10 px-4 rounded-full border border-white/15 hover:border-white/30 hover:bg-white/[0.05] text-sm font-bold text-white inline-flex items-center"
              >
                Log in
              </a>
              <a
                href={pathOf('signup')}
                onClick={linkTo('signup')}
                className="h-10 px-4 sm:px-5 rounded-full bg-emerald-400 hover:bg-emerald-300 text-zinc-950 text-sm font-extrabold inline-flex items-center"
              >
                Sign up
              </a>
            </>
          )}
        </div>
      </div>
    </header>
  );
};

export const SiteFooter: React.FC = () => (
  <footer className="relative border-t border-white/[0.06] mt-16">
    <div className="max-w-6xl mx-auto px-4 py-8 pb-[calc(2rem+env(safe-area-inset-bottom))] flex flex-col sm:flex-row gap-4 sm:items-center justify-between text-sm text-zinc-500">
      <div className="flex items-center gap-2">
        <img src="/logo.svg" alt="" className="w-6 h-6 rounded-md opacity-80" />
        <span>© {new Date().getFullYear()} Betcha · Play credits only, no real money</span>
      </div>
      <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <a href={pathOf('download')} onClick={linkTo('download')} className="hover:text-zinc-300">
          Download the app
        </a>
        <a href={pathOf('login')} onClick={linkTo('login')} className="hover:text-zinc-300">
          Log in
        </a>
        <a href="/privacy.html" className="hover:text-zinc-300">
          Privacy
        </a>
        <a href="/terms.html" className="hover:text-zinc-300">
          Terms
        </a>
      </nav>
    </div>
  </footer>
);

/** The soft neon background shared by the website pages. */
export const SiteBackdrop: React.FC = () => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[900px] overflow-hidden">
    <div className="absolute -top-48 left-1/2 -translate-x-[70%] w-[720px] h-[720px] rounded-full bg-emerald-500/[0.13] blur-[140px]" />
    <div className="absolute -top-24 left-1/2 translate-x-[5%] w-[600px] h-[600px] rounded-full bg-indigo-500/[0.12] blur-[150px]" />
    <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_60%_55%_at_50%_0%,#000_40%,transparent_100%)]" />
  </div>
);
