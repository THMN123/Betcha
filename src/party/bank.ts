import type { Survey } from './engine.ts';

let cache: Promise<Survey[]> | null = null;

/**
 * The survey questions (src/party/questions.json, made from the question spreadsheet).
 * Loaded on demand: only the host's phone needs them.
 */
export function loadBank(): Promise<Survey[]> {
  cache ??= import('./questions.json').then((m) => m.default as unknown as Survey[]);
  return cache;
}
