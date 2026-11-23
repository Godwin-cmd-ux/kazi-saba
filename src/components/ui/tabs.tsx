import Link from "next/link";
import { cn } from "@/lib/utils";

export function Tabs({
  items,
  className,
}: {
  items: { label: string; href: string; active: boolean }[];
  className?: string;
}) {
  return (
    <nav
      aria-label="Section"
      className={cn(
        "flex gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1 scrollbar-thin",
        className,
      )}
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={cn(
            "whitespace-nowrap rounded-lg px-3.5 py-2 text-[12.5px] font-semibold transition-colors",
            item.active
              ? "bg-navy text-white shadow-sm"
              : "text-muted hover:bg-canvas hover:text-navy",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
