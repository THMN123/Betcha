import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Maximize, Minimize } from 'lucide-react';
import { useParty } from '../../party/PartyContext';
import Sheet from '../ui/Sheet';
import { NameField } from './PartyHub';

// Pieces both party games use: renaming yourself, and the TV screen's full screen and scaling.

/** Change your name, any time (the lobby, mid-game, game over). Saved on this phone for next time. */
export const RenameSheet: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { me, setPlayerName, profileName, signedIn } = useParty();
  const [draft, setDraft] = useState('');
  useEffect(() => {
    if (open) setDraft(me?.name ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const ok = draft.trim().length > 0 || signedIn;
  const save = () => {
    if (!ok) return;
    setPlayerName(draft);
    onClose();
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Change your name"
      size="sm"
      footer={
        <button type="button" disabled={!ok} onClick={save} className="w-full py-3.5 rounded-2xl bg-emerald-400 text-zinc-950 font-black text-base disabled:opacity-40">
          Save
        </button>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <NameField
          value={draft}
          onChange={setDraft}
          placeholder={profileName || 'e.g. Aunt Lindi'}
          hint="Everyone in the game sees the new name straight away, and this phone keeps it for your next games."
          autoFocus
        />
      </form>
    </Sheet>
  );
};

/** TV screen: how much to scale the board so it fills the screen (down a little if it's too tall). */
export function useFitScale(on: boolean) {
  const [main, setMain] = useState<HTMLElement | null>(null);
  const [inner, setInner] = useState<HTMLElement | null>(null);
  const [fit, setFit] = useState({ scale: 1, h: 0 });
  useLayoutEffect(() => {
    if (!on || !main || !inner) return;
    const measure = () => {
      // Layout sizes, which the transform doesn't change.
      const w = inner.offsetWidth;
      const h = inner.offsetHeight;
      if (!w || !h) return;
      const s = Math.max(0.7, Math.min(2.4, main.clientWidth / w, (main.clientHeight - 8) / h));
      const scale = Math.round(s * 50) / 50;
      setFit((f) => (f.scale === scale && f.h === h ? f : { scale, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [on, main, inner]);
  return { setMain, setInner, ...fit };
}

/** TV screen: hide the browser's bars so the board fills the TV. */
export const FullScreenButton: React.FC = () => {
  const [full, setFull] = useState(() => Boolean(document.fullscreenElement));
  useEffect(() => {
    const onChange = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  if (!document.fullscreenEnabled) return null;
  const toggle = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else document.documentElement.requestFullscreen().catch(() => undefined);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className="h-9 px-3 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5"
    >
      {full ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
      {full ? 'Exit full screen' : 'Full screen'}
    </button>
  );
};

