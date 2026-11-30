"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

/** Pause after the last keystroke before the filter is applied. */
const TYPING_DELAY_MS = 300;

function isTypingField(target: EventTarget | null): target is HTMLInputElement | HTMLTextAreaElement {
  if (target instanceof HTMLTextAreaElement) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return ["text", "search", "number", "email", "tel", "url", "password"].includes(target.type);
}

function filterFormFor(target: EventTarget | null): HTMLFormElement | null {
  if (!(target instanceof HTMLElement)) return null;
  return target.closest('form[method="get"]');
}

/**
 * Progressive enhancement for the server-rendered filter bars: any GET form
 * with a search box, select or date field re-applies its filters on change, so
 * results update as the user types without pressing Apply or reloading.
 * Without JavaScript the form still submits normally.
 */
export function AutoFilter() {
  const router = useRouter();
  const pathname = usePathname();
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const apply = (form: HTMLFormElement) => {
      const params = new URLSearchParams();
      new FormData(form).forEach((value, key) => {
        if (typeof value !== "string") return;
        const next = value.trim();
        if (next) params.set(key, next);
      });
      const query = params.toString();
      const action = form.getAttribute("action") || pathname;
      const url = query ? `${action}?${query}` : action;
      // Reset to page 1 and skip redundant navigations when nothing changed.
      // Comparing against the live location keeps Clear links and back/forward
      // navigation in sync with what the form would submit.
      const current = `${window.location.pathname}${window.location.search}`;
      if (url === current) return;
      router.replace(url, { scroll: false });
    };

    const schedule = (form: HTMLFormElement, delay: number) => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      if (delay <= 0) {
        timer.current = null;
        apply(form);
        return;
      }
      timer.current = window.setTimeout(() => {
        timer.current = null;
        apply(form);
      }, delay);
    };

    const handleInput = (event: Event) => {
      if (!isTypingField(event.target)) return;
      const form = filterFormFor(event.target);
      if (form) schedule(form, TYPING_DELAY_MS);
    };

    const handleChange = (event: Event) => {
      // Text fields are handled on input; everything else (selects, dates,
      // checkboxes, month pickers) applies immediately.
      if (isTypingField(event.target)) return;
      const form = filterFormFor(event.target);
      if (form) schedule(form, 0);
    };

    document.addEventListener("input", handleInput);
    document.addEventListener("change", handleChange);
    return () => {
      document.removeEventListener("input", handleInput);
      document.removeEventListener("change", handleChange);
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [pathname, router]);

  return null;
}
