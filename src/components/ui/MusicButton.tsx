import React from 'react';
import { Music } from 'lucide-react';
import { music, useMusic } from '../../lib/music';

/**
 * Music on/off for game screens. `on`/`onToggle` let a screen manage its own state (the party game
 * only plays music on one device by default); without them it's the saved music setting.
 * When the browser is holding sound back until a tap, it says so.
 */
const MusicButton: React.FC<{ className?: string; on?: boolean; onToggle?: () => void }> = ({ className = '', on, onToggle }) => {
  const st = useMusic();
  const enabled = on ?? st.enabled;
  const toggle = onToggle ?? (() => music.setEnabled(!st.enabled));
  const blocked = enabled && st.blocked;
  return (
    <button
      type="button"
      // While sound is held back, the tap itself turns it on (it mustn't also switch music off).
      onClick={() => !blocked && toggle()}
      aria-label={enabled ? 'Turn music off' : 'Turn music on'}
      aria-pressed={enabled}
      title={enabled ? 'Music on' : 'Music off'}
      className={`relative h-10 shrink-0 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 flex items-center justify-center gap-1.5 ${
        blocked ? 'w-10 sm:w-auto sm:px-3 text-xs font-bold animate-pulse' : 'w-10'
      } ${className}`}
    >
      <Music className={`w-[18px] h-[18px] ${enabled ? '' : 'text-zinc-500'}`} />
      {!enabled && <span className="absolute w-6 h-0.5 bg-zinc-500 rotate-45 rounded-full" aria-hidden="true" />}
      {blocked && <span className="hidden sm:inline">Tap for music</span>}
    </button>
  );
};

export default MusicButton;
