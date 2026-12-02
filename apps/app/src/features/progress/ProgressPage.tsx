import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { daysOverdue } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { HeatmapSvg } from './HeatmapSvg.js';

export function ProgressPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { trackerStats } = useRecall();
  const { mastery } = trackerStats;
  const total = Math.max(1, mastery.total);

  const segments = [
    { key: 'confident', label: 'Confident', count: mastery.confident, color: 'primary.main' },
    { key: 'practicing', label: 'Practicing', count: mastery.practicing, color: 'primary.light' },
    { key: 'relearning', label: 'Relearning', count: mastery.relearning, color: 'warning.main' },
    { key: 'new', label: 'New', count: mastery.new, color: 'action.disabledBackground' },
  ] as const;

  return (
    <Stack spacing={3}>
      <Box sx={{ pb: 1.25, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography variant="h1">Progress</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          Consistency, retention maturity, and overdue notes across every collection.
        </Typography>
      </Box>

      {/* Single ruled ledger strip instead of separate metric boxes */}
      <Paper sx={{ overflow: 'hidden' }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
          }}
        >
          <Box
            sx={{
              p: 2.5,
              borderBottom: { xs: '1px solid', sm: 'none' },
              borderRight: { sm: '1px solid' },
              borderColor: 'divider',
            }}
          >
            <Typography variant="caption" color="text.secondary">
              Current Streak
            </Typography>
            <Typography variant="h1" className="tabular-nums" sx={{ mt: 0.5 }}>
              {trackerStats.currentStreak}d
            </Typography>
          </Box>

          <Box
            sx={{
              p: 2.5,
              borderBottom: { xs: '1px solid', sm: 'none' },
              borderRight: { sm: '1px solid' },
              borderColor: 'divider',
            }}
          >
            <Typography variant="caption" color="text.secondary">
              Longest Streak
            </Typography>
            <Typography variant="h1" className="tabular-nums" sx={{ mt: 0.5 }}>
              {trackerStats.longestStreak}d
            </Typography>
          </Box>

          <Box sx={{ p: 2.5 }}>
            <Typography variant="caption" color="text.secondary">
              Due Today / 12-Week Reviews
            </Typography>
            <Typography variant="h1" className="tabular-nums" sx={{ mt: 0.5 }}>
              {trackerStats.dueTodayCount} / {trackerStats.totalReviews}
            </Typography>
          </Box>
        </Box>
      </Paper>

      <Paper sx={{ p: 2.5 }}>
        <Stack spacing={1.5}>
          <Typography variant="h2">12-Week Activity</Typography>
          <HeatmapSvg days={trackerStats.heatmap} />
        </Stack>
      </Paper>

      <Paper sx={{ p: 2.5 }}>
        <Stack spacing={2}>
          <Typography variant="h2" className="tabular-nums">
            Mastery Breakdown ({mastery.total} items)
          </Typography>

          <Box
            sx={{
              display: 'flex',
              height: 12,
              borderRadius: 6,
              overflow: 'hidden',
              bgcolor: 'var(--rs-tint-sage)',
            }}
            role="img"
            aria-label={`Mastery distribution: ${mastery.confident} confident, ${mastery.practicing} practicing, ${mastery.relearning} relearning, ${mastery.new} new`}
          >
            {segments.map((seg) =>
              seg.count > 0 ? (
                <Box
                  key={seg.key}
                  sx={{
                    width: `${(seg.count / total) * 100}%`,
                    bgcolor: seg.color,
                  }}
                />
              ) : null,
            )}
          </Box>

          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 2 }}>
            {segments.map((seg) => (
              <Stack
                key={seg.key}
                direction="row"
                sx={{ alignItems: 'center', gap: 0.75 }}
              >
                <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: seg.color }} />
                <Typography variant="body2" color="text.secondary" className="tabular-nums">
                  {seg.label}: <strong>{seg.count}</strong>
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Stack>
      </Paper>

      <Paper sx={{ overflow: 'hidden' }}>
        <Stack
          direction="row"
          sx={{
            justifyContent: 'space-between',
            alignItems: 'center',
            px: 2.5,
            py: 1.75,
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <Typography variant="h3">Overdue Queue (&gt; 14 days)</Typography>
          {trackerStats.dueTodayCount > 0 ? (
            <Button size="small" startIcon={<PlayArrowIcon />} onClick={() => onNavigate('/review')}>
              Start Review
            </Button>
          ) : null}
        </Stack>

        {trackerStats.overdueItems.length === 0 ? (
          <Box sx={{ p: 2.5 }}>
            <Typography variant="body2" color="text.secondary">
              No items are overdue by more than 14 days.
            </Typography>
          </Box>
        ) : (
          <List disablePadding>
            {trackerStats.overdueItems.map((item, idx) => (
              <ListItem key={item.id} disablePadding divider={idx < trackerStats.overdueItems.length - 1}>
                <ListItemButton
                  onClick={() => onNavigate(`/item/${item.id}`)}
                  sx={{ px: 2.5, py: 1.5 }}
                >
                  <ListItemText
                    primary={item.title}
                    secondary={
                      item.collection
                        ? `${item.collection} · Overdue by ${daysOverdue(item.nextReviewAt)} days`
                        : `Overdue by ${daysOverdue(item.nextReviewAt)} days`
                    }
                  />
                  <Chip size="small" label={item.masteryLevel} />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        )}
      </Paper>
    </Stack>
  );
}
