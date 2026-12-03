"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import { desktopBridge } from "@/lib/desktop/bridge";

/**
 * Catches a page that fails to render (a client-side exception). Without this
 * boundary Next.js replaces the whole window with its generic
 * "Application error" notice, which hides the offline explanation the desktop
 * client needs.
 */
export default function AppErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [view, setView] = useState({ desktop: false, offline: false, swahili: false });

  useEffect(() => {
    setView({
      desktop: desktopBridge() !== null,
      offline: typeof navigator !== "undefined" && navigator.onLine === false,
      swahili: typeof document !== "undefined" && document.documentElement.lang === "sw",
    });
    console.error("[KAZISABA] page failed to render", error);
  }, [error]);

  const swahili = view.swahili;
  const offline = view.desktop && view.offline;

  const title = offline
    ? swahili
      ? "Ukurasa huu haujahifadhiwa kwenye kompyuta hii"
      : "This page is not stored on this computer yet"
    : swahili
      ? "Ukurasa huu haukuweza kufunguliwa"
      : "This page could not be opened";

  const body = offline
    ? swahili
      ? "Programu inafanya kazi bila mtandao, na ukurasa huu haujafunguliwa kwenye kompyuta hii bado. Unganisha na KAZISABA, fungua ukurasa huu mara moja, nao utafanya kazi bila mtandao baada ya hapo. Taarifa yoyote uliyohifadhi inasubiri kutumwa mtandao unaporejea."
      : "The desktop client is working offline and this page has not been opened on this computer yet. Connect to KAZISABA, open the page once, and it will work offline afterwards. Any record you saved is held in the outbox and uploads when the connection returns."
    : swahili
      ? "Hitilafu imetokea wakati wa kuonyesha ukurasa huu. Jaribu tena; ikijirudia, pakia upya programu."
      : "Something went wrong while rendering this page. Try again; if it keeps happening, reload the application.";

  return (
    <div className="mx-auto max-w-[560px] py-10">
      <section className="card p-6 text-center sm:p-8">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-xl bg-orange-50 text-orange-600">
          <AlertTriangle className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-[19px] font-bold text-navy">{title}</h1>
        <p className="mt-2 text-[13px] leading-6 text-muted">{body}</p>
        {error.digest ? <p className="mt-2 font-mono text-[10.5px] text-muted">ref {error.digest}</p> : null}
        <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
          <button type="button" onClick={reset} className={buttonClasses()}>
            {swahili ? "Jaribu tena" : "Try again"}
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={buttonClasses({ variant: "secondary" })}
          >
            <RotateCcw className="h-4 w-4" aria-hidden />
            {swahili ? "Pakia upya" : "Reload"}
          </button>
        </div>
        {offline ? (
          <p className="mt-4 text-[11.5px] leading-5 text-muted">
            {swahili
              ? "Rudi kwenye ukurasa uliofungua awali, au unganisha mtandao kisha jaribu tena."
              : "Go back to a page you opened earlier, or reconnect and try again."}
          </p>
        ) : null}
      </section>
    </div>
  );
}
