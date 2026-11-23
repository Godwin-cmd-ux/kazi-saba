"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";

const now = () => (typeof performance === "undefined" ? Date.now() : performance.now());

function clearTimer(ref: MutableRefObject<number | null>) {
  if (ref.current !== null) {
    window.clearTimeout(ref.current);
    ref.current = null;
  }
}

/**
 * Keeps a loading indicator visible for at least `minimumMs`.
 * Dismissal is scheduled for the remainder of the window once `isLoading`
 * flips to false; if loading outlasts the window the indicator stays up
 * until it genuinely finishes.
 */
export function useMinimumLoadingDuration(isLoading: boolean, minimumMs = 3000): boolean {
  const [visible, setVisible] = useState(isLoading);
  const startedAt = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    if (isLoading) {
      clearTimer(hideTimer);
      startedAt.current = now();
      setVisible(true);
      return;
    }
    if (startedAt.current === null) return;
    const remaining = minimumMs - (now() - startedAt.current);
    if (remaining <= 0) {
      startedAt.current = null;
      setVisible(false);
      return;
    }
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      startedAt.current = null;
      setVisible(false);
    }, remaining);
    return () => clearTimer(hideTimer);
  }, [isLoading, minimumMs]);

  useEffect(() => () => clearTimer(hideTimer), []);

  return visible;
}
