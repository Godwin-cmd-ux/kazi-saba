export function BarChart({
  items,
  emptyLabel,
  valueFormatter = (value: number) => String(value),
}: {
  items: { label: string; value: number; secondary?: number }[];
  emptyLabel: string;
  valueFormatter?: (value: number) => string;
}) {
  const max = Math.max(1, ...items.map((item) => item.value + (item.secondary ?? 0)));
  if (items.every((item) => item.value === 0 && !item.secondary)) {
    return <p className="px-5 py-10 text-center text-[12.5px] text-muted">{emptyLabel}</p>;
  }

  return (
    <ul className="space-y-3.5 px-5 py-5 sm:px-6">
      {items.map((item) => {
        const primary = Math.round((item.value / max) * 100);
        const secondary = Math.round(((item.secondary ?? 0) / max) * 100);
        return (
          <li key={item.label}>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-[12px]">
              <span className="truncate font-medium text-ink">{item.label}</span>
              <span className="shrink-0 tabular-nums text-muted">
                {valueFormatter(item.value)}
                {item.secondary ? ` + ${valueFormatter(item.secondary)}` : ""}
              </span>
            </div>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-canvas ring-1 ring-inset ring-line/60">
              <span
                className="h-full rounded-full bg-navy transition-[width]"
                style={{ width: `${primary}%` }}
                aria-hidden
              />
              {item.secondary ? (
                <span
                  className="h-full rounded-full bg-orange-500/70 transition-[width]"
                  style={{ width: `${secondary}%` }}
                  aria-hidden
                />
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
