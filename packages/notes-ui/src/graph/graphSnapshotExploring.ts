import { useCallback, useEffect, useSyncExternalStore } from "react";

/*
 * Which graph snapshot is being explored. Only one is at a time, across every page and
 * editor in the window: exploring one returns the one before it to its picture. Snapshots are
 * known by their block's id, which the editor's Enter rule also reads.
 */

let exploredKey: string | null = null;
const listeners = new Set<() => void>();
/** Snapshots on screen that can be explored, so Enter claims only a key that one answers to. */
const explorable = new Map<string, number>();

const setExplored = (key: string | null) => {
  if (exploredKey === key) return;
  exploredKey = key;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const readExplored = () => exploredKey;

/** Starts exploring the snapshot shown under `key`; false when none is shown. */
export const exploreGraphSnapshot = (key: string) => {
  if (!explorable.has(key)) return false;
  setExplored(key);
  return true;
};

/**
 * Whether the snapshot under `key` is being explored, with ways to start and stop. `canExplore`
 * is false while its graph isn't there to show.
 */
export function useGraphSnapshotExploring(key: string, canExplore: boolean) {
  const explored = useSyncExternalStore(subscribe, readExplored) === key;

  useEffect(() => {
    if (!canExplore) return;
    explorable.set(key, (explorable.get(key) ?? 0) + 1);
    return () => {
      const count = (explorable.get(key) ?? 1) - 1;
      if (count > 0) explorable.set(key, count);
      else explorable.delete(key);
      // A snapshot that leaves the screen stops being explored.
      if (count === 0 && exploredKey === key) setExplored(null);
    };
  }, [canExplore, key]);

  const explore = useCallback(() => exploreGraphSnapshot(key), [key]);
  const stop = useCallback(() => {
    if (exploredKey === key) setExplored(null);
  }, [key]);
  return { explored: explored && canExplore, explore, stop };
}
