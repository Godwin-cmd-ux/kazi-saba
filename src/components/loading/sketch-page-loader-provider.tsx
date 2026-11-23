"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { useMinimumLoadingDuration } from "@/lib/loading/use-minimum-loading-duration";
import { SketchPageLoader } from "./sketch-page-loader";

const MIN_LOADING_MS = 3000;
const POPSTATE_FALLBACK_MS = 2000;

type LoaderControls = {
  start: () => void;
  cancel: () => void;
};

const NOOP_CONTROLS: LoaderControls = { start: () => {}, cancel: () => {} };
const LoaderContext = createContext<LoaderControls>(NOOP_CONTROLS);
const LoaderVisibilityContext = createContext(false);

export function useSketchPageLoader(): LoaderControls {
  return useContext(LoaderContext);
}

export function useSketchPageLoaderVisibility(): boolean {
  return useContext(LoaderVisibilityContext);
}

export function SketchPageLoaderProvider({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [pending, setPending] = useState(true);
  const [cancelled, setCancelled] = useState(false);
  const navigating = useRef(false);
  const committedPath = useRef(pathname);
  const kickTimer = useRef<number | null>(null);
  const popstateTimer = useRef<number | null>(null);

  const clearKick = useCallback(() => {
    if (kickTimer.current !== null) {
      window.clearTimeout(kickTimer.current);
      kickTimer.current = null;
    }
  }, []);

  const start = useCallback(() => {
    navigating.current = true;
    setCancelled(false);
    setPending(true);
  }, []);

  const cancel = useCallback(() => {
    navigating.current = false;
    setCancelled(true);
    setPending(false);
  }, []);

  // Initial document load: the server data is already rendered, so release the
  // pending flag on the first tick and let the minimum window finish.
  useEffect(() => {
    const id = window.setTimeout(() => setPending(false), 0);
    return () => window.clearTimeout(id);
  }, []);

  // Begin the overlay the moment an internal navigation starts.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname) return;
      navigating.current = true;
      setCancelled(false);
      setPending(true);
    };

    const onPopState = () => {
      const from = window.location.pathname;
      navigating.current = true;
      setCancelled(false);
      setPending(true);
      if (popstateTimer.current !== null) window.clearTimeout(popstateTimer.current);
      // Hash-only history entries never change the pathname; release instead of stalling.
      popstateTimer.current = window.setTimeout(() => {
        popstateTimer.current = null;
        if (window.location.pathname === from && navigating.current) {
          navigating.current = false;
          setPending(false);
        }
      }, POPSTATE_FALLBACK_MS);
    };

    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      if (popstateTimer.current !== null) window.clearTimeout(popstateTimer.current);
    };
  }, []);

  // Route committed: the minimum-window hook keeps the overlay up until the
  // three seconds are served, then fades it out.
  useEffect(() => {
    if (committedPath.current === pathname) return;
    committedPath.current = pathname;
    if (navigating.current) {
      navigating.current = false;
      setPending(false);
      return;
    }
    // Programmatic navigation or a server-action redirect (e.g. sign-in to the
    // dashboard): open a fresh minimum window from the moment of arrival.
    setPending(true);
    clearKick();
    kickTimer.current = window.setTimeout(() => {
      kickTimer.current = null;
      setPending(false);
    }, 0);
  }, [pathname, clearKick]);

  useEffect(() => () => clearKick(), [clearKick]);

  const minimumElapsed = useMinimumLoadingDuration(pending, MIN_LOADING_MS);
  const controls = useMemo(() => ({ start, cancel }), [start, cancel]);
  const visible = minimumElapsed && !cancelled;

  return (
    <LoaderContext.Provider value={controls}>
      <LoaderVisibilityContext.Provider value={visible}>
        {children}
        <SketchPageLoader visible={visible} label={label} />
      </LoaderVisibilityContext.Provider>
    </LoaderContext.Provider>
  );
}
