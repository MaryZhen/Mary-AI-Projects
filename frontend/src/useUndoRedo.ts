import { useCallback, useRef, useState } from 'react';

type HistoryState<T> = {
  past: T[];
  present: T;
  future: T[];
};

export function useUndoRedo<T>(
  initialValue: T,
  options: { maxHistory?: number; coalesceMs?: number } = {},
) {
  const { maxHistory = 50, coalesceMs = 500 } = options;
  const [state, setState] = useState<HistoryState<T>>({
    past: [],
    present: initialValue,
    future: [],
  });
  const lastPushAt = useRef<number>(0);

  const set = useCallback(
    (next: T | ((prev: T) => T), { coalesce = true }: { coalesce?: boolean } = {}) => {
      const now = Date.now();
      setState((current) => {
        const resolved = typeof next === 'function' ? (next as (prev: T) => T)(current.present) : next;
        if (Object.is(resolved, current.present)) return current;
        const shouldCoalesce = coalesce && current.past.length > 0 && now - lastPushAt.current < coalesceMs;
        lastPushAt.current = now;
        if (shouldCoalesce) {
          return { past: current.past, present: resolved, future: [] };
        }
        const nextPast = [...current.past, current.present].slice(-maxHistory);
        return { past: nextPast, present: resolved, future: [] };
      });
    },
    [coalesceMs, maxHistory],
  );

  const undo = useCallback(() => {
    lastPushAt.current = 0;
    setState((current) => {
      if (!current.past.length) return current;
      const previous = current.past[current.past.length - 1];
      return {
        past: current.past.slice(0, -1),
        present: previous,
        future: [current.present, ...current.future].slice(0, maxHistory),
      };
    });
  }, [maxHistory]);

  const redo = useCallback(() => {
    lastPushAt.current = 0;
    setState((current) => {
      if (!current.future.length) return current;
      const nextValue = current.future[0];
      return {
        past: [...current.past, current.present].slice(-maxHistory),
        present: nextValue,
        future: current.future.slice(1),
      };
    });
  }, [maxHistory]);

  const reset = useCallback((value: T) => {
    lastPushAt.current = 0;
    setState({ past: [], present: value, future: [] });
  }, []);

  return {
    value: state.present,
    set,
    undo,
    redo,
    reset,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    historyDepth: state.past.length,
  };
}
