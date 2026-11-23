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
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSketchPageLoaderVisibility } from "@/components/loading/sketch-page-loader-provider";

export type ToastTone = "success" | "error" | "info";

type ToastItem = { id: number; tone: ToastTone; message: string; leaving: boolean };

type ToastApi = { toast: (tone: ToastTone, message: string) => void };

const ToastContext = createContext<ToastApi>({ toast: () => {} });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const DURATION: Record<ToastTone, number> = { success: 6000, error: 8000, info: 6000 };
const REMOVE_MS = 200;
const MAX_VISIBLE = 4;
const DEDUPE_MS = 1200;

const TONE_STYLE: Record<
  ToastTone,
  { icon: typeof CheckCircle2; tile: string; bar: string; ring: string }
> = {
  success: {
    icon: CheckCircle2,
    tile: "bg-success/10 text-success",
    bar: "bg-success/70",
    ring: "hover:border-success/30",
  },
  error: {
    icon: AlertCircle,
    tile: "bg-danger/10 text-danger",
    bar: "bg-danger/70",
    ring: "hover:border-danger/30",
  },
  info: {
    icon: Info,
    tile: "bg-navy-100/80 text-navy-600",
    bar: "bg-navy-200",
    ring: "",
  },
};

export function ToastProvider({
  closeLabel,
  children,
}: {
  closeLabel: string;
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const loaderVisible = useSketchPageLoaderVisibility();
  const nextId = useRef(0);
  const queue = useRef<Array<{ tone: ToastTone; message: string }>>([]);
  const recent = useRef(new Map<string, number>());

  const push = useCallback((tone: ToastTone, message: string) => {
    if (!message) return;
    const now = Date.now();
    const key = `${tone}:${message}`;
    const last = recent.current.get(key);
    if (last !== undefined && now - last < DEDUPE_MS) return;
    recent.current.set(key, now);
    const id = ++nextId.current;
    setItems((prev) => [...prev, { id, tone, message, leaving: false }].slice(-MAX_VISIBLE));
  }, []);

  // Toasts triggered while a route change is animating wait for the loader to
  // fade out, so the full message is visible.
  useEffect(() => {
    if (loaderVisible || queue.current.length === 0) return;
    const pending = queue.current;
    queue.current = [];
    pending.forEach((entry) => push(entry.tone, entry.message));
  }, [loaderVisible, push]);

  const toast = useCallback(
    (tone: ToastTone, message: string) => {
      if (!message) return;
      if (loaderVisible) {
        queue.current.push({ tone, message });
        return;
      }
      push(tone, message);
    },
    [loaderVisible, push],
  );

  const dismiss = useCallback((id: number) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, leaving: true } : item)),
    );
    window.setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, REMOVE_MS);
  }, []);

  const api = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[150] flex flex-col-reverse gap-2.5 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:w-[380px]"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} closeLabel={closeLabel} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({
  item,
  closeLabel,
  onDismiss,
}: {
  item: ToastItem;
  closeLabel: string;
  onDismiss: (id: number) => void;
}) {
  const [paused, setPaused] = useState(false);
  const timer = useRef<number | null>(null);
  const deadline = useRef(0);
  const remaining = useRef(DURATION[item.tone]);
  const style = TONE_STYLE[item.tone];
  const Icon = style.icon;

  useEffect(() => {
    if (item.leaving) return;
    const clear = () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
    if (paused) {
      clear();
      remaining.current = Math.max(0, deadline.current - Date.now());
      return;
    }
    deadline.current = Date.now() + remaining.current;
    timer.current = window.setTimeout(() => onDismiss(item.id), remaining.current);
    return clear;
  }, [paused, item.id, item.leaving, onDismiss]);

  return (
    <div
      role={item.tone === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={cn(
        "pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-xl border border-line bg-white/95 py-3 pl-3.5 pr-10 shadow-raised ring-1 ring-black/[0.03] backdrop-blur-md",
        style.ring,
        item.leaving ? "toast-leave" : "toast-enter",
      )}
    >
      <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", style.tile)}>
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <p className="min-w-0 pt-1 text-[12.5px] font-medium leading-5 text-ink">{item.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label={closeLabel}
        className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-md text-muted transition-colors hover:bg-canvas hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy/20"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
      <span
        aria-hidden
        className={cn("toast-bar absolute inset-x-0 bottom-0 h-[2px] origin-left", style.bar)}
        style={{
          animation: `toast-progress ${DURATION[item.tone]}ms linear forwards`,
          animationPlayState: paused ? "paused" : "running",
        }}
      />
    </div>
  );
}
