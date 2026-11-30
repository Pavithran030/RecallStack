import type { HeatmapDay } from '@recallstack/shared';
import { useMemo, useState } from 'react';

function getCellFill(count: number): string {
  if (count <= 0) return '#181818';
  if (count === 1) return '#4A1D12';
  if (count <= 3) return '#9A3412';
  if (count <= 5) return '#EA580C';
  return '#FF512E';
}

/**
 * 365-day technical recall intensity matrix rendered cleanly as crisp SVG geometry.
 */
export function HeatmapSvg({ days }: { days: readonly HeatmapDay[] }) {
  const [hovered, setHovered] = useState<HeatmapDay | null>(null);

  const columns = useMemo(() => {
    const padded = [...days];
    while (padded.length < 365) {
      padded.unshift({ date: '', count: 0 });
    }
    const weeks: HeatmapDay[][] = [];
    for (let i = 0; i < padded.length; i += 7) {
      weeks.push(padded.slice(i, i + 7));
    }
    return weeks;
  }, [days]);

  const cellSize = 11;
  const gap = 3;
  const step = cellSize + gap;
  const width = columns.length * step;
  const height = 7 * step;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <span>365-Day Recall Activity</span>
        <span className="font-mono text-[11px] text-ink">
          {hovered?.date ? `${hovered.date} · ${hovered.count} events` : 'Hover a square to inspect day'}
        </span>
      </div>

      <div className="overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-28 min-w-[680px] w-full"
          role="img"
          aria-label="365 day review and capture heatmap"
        >
          {columns.map((week, wIdx) =>
            week.map((day, dIdx) => (
              <rect
                key={`${wIdx}-${dIdx}`}
                x={wIdx * step}
                y={dIdx * step}
                width={cellSize}
                height={cellSize}
                rx={2}
                fill={day.date ? getCellFill(day.count) : '#121212'}
                stroke="#242424"
                strokeWidth={0.5}
                onMouseEnter={() => day.date && setHovered(day)}
                onFocus={() => day.date && setHovered(day)}
                tabIndex={day.date ? 0 : -1}
              >
                <title>{day.date ? `${day.date}: ${day.count} reviews/captures` : ''}</title>
              </rect>
            )),
          )}
        </svg>
      </div>

      <div className="flex items-center justify-end gap-1.5 text-[11px] text-ink-muted">
        <span>Less</span>
        {[0, 1, 2, 4, 6].map((level) => (
          <span
            key={level}
            className="inline-block h-2.5 w-2.5 rounded-[2px] border border-hairline"
            style={{ backgroundColor: getCellFill(level) }}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}
