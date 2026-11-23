"use client";

import { useEffect, useRef } from "react";
import { useToast, type ToastTone } from "./toast";

/** Fires a toast once when a server redirect lands with a result message. */
export function FlashToast({
  tone = "success",
  children,
}: {
  tone?: Extract<ToastTone, "success" | "error">;
  children: string;
}) {
  const { toast } = useToast();
  const fired = useRef<string | null>(null);

  useEffect(() => {
    if (!children || fired.current === children) return;
    fired.current = children;
    toast(tone, children);
  }, [children, tone, toast]);

  return null;
}

/** Surfaces a server-action error as a toast instead of an inline banner. */
export function ActionErrorToast({ message }: { message?: string | null }) {
  const { toast } = useToast();
  const last = useRef<string | null>(null);

  useEffect(() => {
    if (!message) {
      last.current = null;
      return;
    }
    if (last.current === message) return;
    last.current = message;
    toast("error", message);
  }, [message, toast]);

  return null;
}
