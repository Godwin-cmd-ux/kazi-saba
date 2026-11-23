export type ChartTone = "navy" | "orange" | "success" | "warning" | "danger" | "steel";

const PALETTE: Record<ChartTone, string> = {
  navy: "#26374A",
  orange: "#DC7824",
  success: "#198754",
  warning: "#E6A23C",
  danger: "#DC3545",
  steel: "#8CA0B8",
};

const defaultNumber = (value: number) =>
  new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);

export function DonutChart({
  items,
  emptyLabel,
  centerValue,
  centerLabel,
  valueFormatter = defaultNumber,
}: {
  items: { label: string; value: number; tone: ChartTone }[];
  emptyLabel: string;
  centerValue?: string;
  centerLabel?: string;
  valueFormatter?: (value: number) => string;
}) {
  const visible = items.filter((item) => item.value > 0);
  const total = visible.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) {
    return <p className="px-5 py-10 text-center text-[12.5px] text-muted">{emptyLabel}</p>;
  }

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const gap = visible.length > 1 ? 2.4 : 0;

  let cursor = 0;
  let assignedPercent = 0;
  const segments = visible.map((item, index) => {
    const fraction = item.value / total;
    const dash = Math.max(fraction * circumference - gap, 0.6);
    let percent: string;
    if (index === visible.length - 1) {
      percent = `${Math.max(100 - assignedPercent, 0)}%`;
    } else {
      const rounded = Math.round(fraction * 100);
      assignedPercent += rounded;
      percent = rounded === 0 ? "<1%" : `${rounded}%`;
    }
    const segment = {
      ...item,
      dash,
      offset: -(cursor * circumference),
      percent,
    };
    cursor += fraction;
    return segment;
  });

  return (
    <div className="flex flex-col items-center gap-5 px-5 py-5 sm:flex-row sm:gap-6 sm:px-6">
      <figure className="relative h-[132px] w-[132px] shrink-0" role="img" aria-label={items.map((item) => item.label).join(", ")}>
        <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden focusable="false">
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#EEF1F4" strokeWidth="15" />
          {segments.map((segment) => (
            <circle
              key={segment.label}
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={PALETTE[segment.tone]}
              strokeWidth="15"
              strokeDasharray={`${segment.dash} ${circumference - segment.dash}`}
              strokeDashoffset={segment.offset}
            />
          ))}
        </svg>
        {centerValue || centerLabel ? (
          <figcaption className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
            {centerValue ? (
              <span className="text-[15px] font-bold leading-none tracking-tight text-navy">{centerValue}</span>
            ) : null}
            {centerLabel ? (
              <span className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.12em] text-muted">{centerLabel}</span>
            ) : null}
          </figcaption>
        ) : null}
      </figure>
      <ul className="w-full min-w-0 space-y-2">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2 text-[12px]">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: PALETTE[segment.tone] }}
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate text-ink">{segment.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-navy">
              {valueFormatter(segment.value)}
            </span>
            <span className="w-8 shrink-0 text-right tabular-nums text-muted">{segment.percent}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const compact = (value: number) =>
  new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);

export function ColumnChart({
  items,
  emptyLabel,
  valueFormatter = compact,
}: {
  items: { label: string; value: number }[];
  emptyLabel: string;
  valueFormatter?: (value: number) => string;
}) {
  const max = Math.max(0, ...items.map((item) => item.value));
  if (max <= 0) {
    return <p className="px-5 py-10 text-center text-[12.5px] text-muted">{emptyLabel}</p>;
  }

  return (
    <div className="px-5 pb-4 pt-5 sm:px-6">
      <div className="flex gap-2.5">
        <div className="flex h-[140px] w-9 shrink-0 flex-col justify-between pb-0.5 text-right text-[10px] tabular-nums text-muted">
          <span>{valueFormatter(max)}</span>
          <span>{valueFormatter(max / 2)}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="chart-grid flex h-[140px] items-end gap-1.5 border-b border-line sm:gap-2.5">
            {items.map((item) => (
              <div key={item.label} className="flex h-full min-w-0 flex-1 items-end justify-center">
                <span
                  className={`w-full max-w-[54px] rounded-t-[4px] transition-[height] ${
                    item.value > 0 ? "bg-navy" : "bg-line"
                  }`}
                  style={{ height: `${Math.max((item.value / max) * 100, item.value > 0 ? 3 : 1)}%` }}
                  title={`${item.label}: ${valueFormatter(item.value)}`}
                  aria-hidden
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5 sm:gap-2.5">
            {items.map((item) => (
              <span
                key={item.label}
                className="min-w-0 flex-1 truncate text-center text-[10.5px] font-medium text-muted"
              >
                {item.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
