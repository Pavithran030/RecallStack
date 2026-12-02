import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { HeatmapDay } from '@recallstack/shared';

function opacityForCount(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 0.35;
  if (count <= 3) return 0.68;
  return 1;
}

export function HeatmapSvg({ days }: { days: readonly HeatmapDay[] }) {
  const recent = days.slice(-84);
  const cell = 16;
  const gap = 4;
  const step = cell + gap;
  const cols = Math.max(1, Math.ceil(recent.length / 7));
  const width = cols * step;
  const height = 7 * step;

  return (
    <Box sx={{ overflowX: 'auto', pb: 0.5 }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="12-week review activity heatmap"
        style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
      >
        {recent.map((day, index) => {
          const col = Math.floor(index / 7);
          const row = index % 7;
          const op = opacityForCount(day.count);
          return (
            <rect
              key={day.date}
              x={col * step}
              y={row * step}
              width={cell}
              height={cell}
              rx={3}
              fill={op === 0 ? 'var(--rs-tint-sage)' : 'var(--mui-palette-primary-main)'}
              fillOpacity={op === 0 ? 1 : op}
              stroke="var(--mui-palette-divider)"
              strokeWidth={op === 0 ? 0.75 : 0}
            >
              <title>{`${day.date}: ${day.count} review${day.count === 1 ? '' : 's'}`}</title>
            </rect>
          );
        })}
      </svg>

      <Stack
        direction="row"
        sx={{ alignItems: 'center', justifyContent: 'flex-start', gap: 0.75, mt: 1.25 }}
      >
        <Typography variant="caption" color="text.secondary">
          Less
        </Typography>
        {[0, 0.35, 0.68, 1].map((op, i) => (
          <Box
            key={i}
            sx={{
              width: 11,
              height: 11,
              borderRadius: 0.5,
              bgcolor: op === 0 ? 'var(--rs-tint-sage)' : 'primary.main',
              border: op === 0 ? '1px solid' : 'none',
              borderColor: 'divider',
              opacity: op === 0 ? 1 : op,
            }}
          />
        ))}
        <Typography variant="caption" color="text.secondary">
          More
        </Typography>
      </Stack>
    </Box>
  );
}
