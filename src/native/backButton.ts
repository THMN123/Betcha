import { useEffect, useRef } from 'react';

/**
 * Android back button / back gesture, as a stack: the most recently opened layer (a sheet, the game
 * arena, the results screen) closes first. When nothing is open, the root handler runs (go to the
 * Home tab, then leave the app).
 */
type Handler = () => void;

const stack: { id: number; run: Handler }[] = [];
let nextId = 1;
let root: Handler | null = null;

/** Handles one back press. Returns false when nobody handled it (the caller then leaves the app). */
export function handleBack(): boolean {
  const top = stack[stack.length - 1];
  if (top) {
    top.run();
    return true;
  }
  if (root) {
    root();
    return true;
  }
  return false;
}

/**
 * While `active`, the back button calls `handler` instead of leaving the screen.
 * The handler can change between renders without losing its place in the stack.
 */
export function useBackHandler(active: boolean, handler: Handler): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const entry = { id: nextId++, run: () => ref.current() };
    stack.push(entry);
    return () => {
      const i = stack.findIndex((e) => e.id === entry.id);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}

/** The app-level fallback, used when no layer is open. Kept out of the stack so it is always last. */
export function useRootBackHandler(handler: Handler): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const run = () => ref.current();
    root = run;
    return () => {
      if (root === run) root = null;
    };
  }, []);
}
