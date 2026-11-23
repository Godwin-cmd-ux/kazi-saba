import { cn } from "@/lib/utils";

type Variant = "primary" | "navy" | "secondary" | "ghost" | "success" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const variantClasses: Record<Variant, string> = {
  primary:
    "bg-orange-600 text-white shadow-sm hover:bg-orange-700 active:bg-orange-800",
  navy: "bg-navy text-white shadow-sm hover:bg-navy-800 active:bg-navy-950",
  secondary:
    "border border-line bg-white text-ink shadow-sm hover:border-navy-200 hover:bg-canvas active:bg-line/50",
  ghost: "text-muted hover:bg-navy-100/60 hover:text-navy",
  success: "bg-success text-white shadow-sm hover:bg-[#146c43]",
  danger: "bg-danger text-white shadow-sm hover:bg-[#b02a37]",
};

const sizeClasses: Record<Size, string> = {
  sm: "h-8 gap-1.5 rounded-lg px-3 text-[13px]",
  md: "h-10 gap-2 rounded-lg px-4 text-sm",
  lg: "h-11 gap-2 rounded-xl px-5 text-sm",
  icon: "h-9 w-9 rounded-lg",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: {
  variant?: Variant;
  size?: Size;
  className?: string;
} = {}) {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-[background-color,border-color,color,box-shadow] duration-150",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600/40 focus-visible:ring-offset-2 focus-visible:ring-offset-white",
    "disabled:pointer-events-none disabled:opacity-55",
    variantClasses[variant],
    sizeClasses[size],
    className,
  );
}
