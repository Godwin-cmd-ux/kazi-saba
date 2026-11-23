import Image from "next/image";
import { cn } from "@/lib/utils";

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-[#F2F2F2]",
        className,
      )}
    >
      <Image
        src="/brand/company-mark.png"
        alt="KAZI SABA"
        width={514}
        height={424}
        priority
        className="h-full w-full object-contain"
      />
    </span>
  );
}

type LogoProps = {
  variant?: "dark" | "light";
  showSubtitle?: boolean;
  className?: string;
  markClassName?: string;
};

export function Logo({ variant = "dark", showSubtitle = true, className, markClassName }: LogoProps) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <BrandMark className={markClassName} />
      <div className="leading-none">
        <div
          className={cn(
            "text-[15px] font-extrabold tracking-[0.14em]",
            variant === "light" ? "text-white" : "text-navy",
          )}
        >
          KAZI SABA
        </div>
        <div
          className={cn(
            "mt-1 text-[9.5px] font-semibold tracking-[0.18em]",
            variant === "light" ? "text-white/55" : "text-muted",
          )}
        >
          COMPANY LIMITED
        </div>
        {showSubtitle && (
          <div
            className={cn(
              "mt-1 whitespace-nowrap text-[8.5px] font-medium tracking-[0.12em]",
              variant === "light" ? "text-orange-500" : "text-orange-600",
            )}
          >
            INTEGRATED MANAGEMENT SYSTEM
          </div>
        )}
      </div>
    </div>
  );
}
