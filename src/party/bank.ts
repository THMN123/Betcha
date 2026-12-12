import type { Survey } from './engine.ts';
import { setLexicon, type Lexicon } from './match.ts';
import { loadSharedAnswers } from './learn.ts';

let cache: Promise<Survey[]> | null = null;

/**
 * The survey questions (src/party/questions.json, made from the question spreadsheet).
 * Loaded on demand: only the host's phone needs them.
 */
export function loadBank(): Promise<Survey[]> {
  // Answers other hosts have ruled count: loaded alongside, never holding up the game.
  void loadSharedAnswers();
  // The questions and what words mean (for judging answers), together.
  cache ??= Promise.all([import('./questions.json'), import('./words.json')]).then(([q, w]) => {
    setLexicon(w.default as unknown as Lexicon);
    return q.default as unknown as Survey[];
  });
  return cache;
}
