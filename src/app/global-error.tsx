"use client";

import { useEffect } from "react";

/**
 * Last-resort boundary: shown when the root layout itself fails, so the app
 * shell is unavailable. Kept dependency-free (inline styles) because the page
 * may render before the stylesheet has loaded.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[KAZISABA] application failed to render", error);
  }, [error]);

  const swahili = typeof document !== "undefined" && document.documentElement.lang === "sw";

  return (
    <html lang={swahili ? "sw" : "en"}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#F5F6F8",
          color: "#0F2742",
          fontFamily: "Inter, system-ui, -apple-system, sans-serif",
          padding: 24,
        }}
      >
        <div style={{ maxWidth: 480, textAlign: "center" }}>
          <h1 style={{ fontSize: 19, margin: 0 }}>
            {swahili ? "Programu haikuweza kufunguka" : "The application could not open"}
          </h1>
          <p style={{ marginTop: 10, fontSize: 13.5, lineHeight: 1.7, color: "#5B6B7C" }}>
            {swahili
              ? "Funga na ufungue tena programu. Ikiendelea, hakikisha kifaa kiko mtandaoni au wasiliana na msimamizi wa mfumo."
              : "Close and reopen the application. If it keeps happening, check the connection or contact your system administrator."}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 20,
              padding: "10px 18px",
              borderRadius: 10,
              border: "1px solid #D8DEE6",
              background: "#fff",
              color: "#0F2742",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {swahili ? "Jaribu tena" : "Try again"}
          </button>
          {error.digest ? (
            <p style={{ marginTop: 14, fontSize: 10.5, color: "#8A98A8" }}>ref {error.digest}</p>
          ) : null}
        </div>
      </body>
    </html>
  );
}
