"use client";

import Image from "next/image";
import { cn } from "@/lib/utils";

export function SketchPageLoader({ visible, label }: { visible: boolean; label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      className={cn(
        "sketch-paper fixed inset-0 z-[200] grid place-items-center transition-opacity duration-500 ease-out",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <div className="sketch-float relative w-[min(74vw,380px)]">
        <Image
          src="/brand/sketch-loader.png"
          alt="KAZI SABA Company Limited"
          width={768}
          height={768}
          priority
          draggable={false}
          className="h-auto w-full select-none"
        />
        <span className="sketch-wave" aria-hidden="true" />
      </div>
      <p className="absolute inset-x-0 bottom-10 text-center text-[11px] font-semibold uppercase tracking-[0.34em] text-[#6b6457]">
        {label}
      </p>
    </div>
  );
}
