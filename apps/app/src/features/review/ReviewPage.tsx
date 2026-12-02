import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CloseIcon from '@mui/icons-material/Close';
import HelpOutlinedIcon from '@mui/icons-material/HelpOutlined';
import VisibilityIcon from '@mui/icons-material/Visibility';
import { previewNextIntervals, type RecallItem, type ReviewQuality } from '@recallstack/shared';
import { useRecall } from '../../app/RecallProvider.js';
import { NoteMetaBadges } from '../editor/NoteMetaBadges.js';
import { CodeBlock } from '../item/CodeBlock.js';
import { MarkdownView } from '../item/MarkdownView.js';

export function ReviewPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { items, dueItems, schedulerKind, submitReview } = useRecall();

  const [practiceAll, setPracticeAll] = useState(false);
  const [deckIds, setDeckIds] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [results, setResults] = useState<{ forgot: number; hard: number; fresh: number }>({
    forgot: 0,
    hard: 0,
    fresh: 0,
  });

  // Snapshot session queue on entry so rating doesn't shift remaining card indexes
  useEffect(() => {
    if (deckIds !== null) return;
    if (dueItems.length > 0) {
      setDeckIds(dueItems.slice(0, 25).map((i) => i.id));
    } else if (practiceAll) {
      setDeckIds(items.filter((i) => !i.deletedAt).slice(0, 15).map((i) => i.id));
    }
  }, [deckIds, dueItems, items, practiceAll]);

  const deck = useMemo(() => {
    if (!deckIds) return [];
    const byId = new Map(items.map((i) => [i.id, i]));
    return deckIds.map((id) => byId.get(id)).filter((i): i is RecallItem => Boolean(i && !i.deletedAt));
  }, [deckIds, items]);

  const current = deck[index] ?? null;
  const totalCount = deck.length;
  const sessionCompleted = deckIds !== null && index >= totalCount && totalCount > 0;
  const intervals = current ? previewNextIntervals(current, schedulerKind) : null;

  const handleRate = async (quality: ReviewQuality) => {
    if (!current || submitting) return;
    setSubmitting(true);
    try {
      await submitReview(current.id, quality);
      setResults((prev) => ({
        forgot: prev.forgot + (quality === 1 ? 1 : 0),
        hard: prev.hard + (quality === 3 ? 1 : 0),
        fresh: prev.fresh + (quality === 5 ? 1 : 0),
      }));
      setRevealed(false);
      setIndex((i) => i + 1);
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!current) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        setRevealed(true);
        return;
      }
      if (revealed) {
        if (e.key === '1') {
          e.preventDefault();
          void handleRate(1);
        } else if (e.key === '2') {
          e.preventDefault();
          void handleRate(3);
        } else if (e.key === '3') {
          e.preventDefault();
          void handleRate(5);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current, revealed, submitting]);

  if (totalCount === 0 && !sessionCompleted) {
    return (
      <Paper sx={{ p: 4, maxWidth: 640, mx: 'auto' }}>
        <Stack spacing={2.5}>
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="h1">All Caught Up</Typography>
            <IconButton aria-label="Exit review" onClick={() => onNavigate('/')}>
              <CloseIcon />
            </IconButton>
          </Stack>
          <Typography color="text.secondary">
            Zero notes or study cards are due for spaced recall right now.
          </Typography>
          <Stack direction="row" sx={{ gap: 1.5, flexWrap: 'wrap' }}>
            <Button variant="contained" onClick={() => onNavigate('/')}>
              Back to Today
            </Button>
            {items.length > 0 ? (
              <Button variant="outlined" onClick={() => setPracticeAll(true)}>
                Practice Recent Notes
              </Button>
            ) : null}
          </Stack>
        </Stack>
      </Paper>
    );
  }

  if (sessionCompleted) {
    const doneTotal = results.forgot + results.hard + results.fresh;
    return (
      <Paper sx={{ p: 4, maxWidth: 640, mx: 'auto' }}>
        <Stack spacing={2.5}>
          <Typography variant="h1">Session Complete</Typography>
          <Typography color="text.secondary">
            Reviewed {doneTotal} item{doneTotal === 1 ? '' : 's'} using {schedulerKind.toUpperCase()} scheduling.
          </Typography>
          <Stack direction="row" sx={{ gap: 1.5, flexWrap: 'wrap' }}>
            <Chip color="success" label={`Remembered: ${results.fresh}`} className="tabular-nums" />
            <Chip color="warning" label={`Hard: ${results.hard}`} className="tabular-nums" />
            <Chip color="error" variant="outlined" label={`Again: ${results.forgot}`} className="tabular-nums" />
          </Stack>
          <Stack direction="row" sx={{ gap: 1.5 }}>
            <Button variant="contained" onClick={() => onNavigate('/')}>
              Done
            </Button>
            <Button variant="outlined" onClick={() => onNavigate('/progress')}>
              View Progress
            </Button>
          </Stack>
        </Stack>
      </Paper>
    );
  }

  const progressPct = totalCount > 0 ? Math.round((index / totalCount) * 100) : 0;

  return (
    <Stack spacing={2.5} sx={{ maxWidth: 740, mx: 'auto' }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Stack direction="row" sx={{ alignItems: 'center', gap: 1.25 }}>
          <Typography variant="h2">Active Recall</Typography>
          <Chip
            size="small"
            className="tabular-nums"
            label={`${Math.min(index + 1, totalCount)} of ${totalCount}`}
          />
          <Chip size="small" variant="outlined" label={schedulerKind.toUpperCase()} />
        </Stack>
        <IconButton aria-label="Exit review" onClick={() => onNavigate('/')}>
          <CloseIcon />
        </IconButton>
      </Stack>

      <LinearProgress
        variant="determinate"
        value={progressPct}
        aria-label="Review session progress"
        sx={{ height: 6, borderRadius: 3 }}
      />

      {current ? (
        <Paper sx={{ p: { xs: 2.5, sm: 4 } }}>
          <Stack spacing={2.5}>
            <NoteMetaBadges item={current} />

            <Typography variant="h1">{current.title}</Typography>

            {current.tags.length > 0 ? (
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                {current.tags.map((tag) => (
                  <Chip key={tag} size="small" label={`#${tag}`} />
                ))}
              </Stack>
            ) : null}

            {!revealed ? (
              <Box sx={{ pt: 1.5 }}>
                <Button
                  fullWidth
                  size="large"
                  variant="contained"
                  startIcon={<VisibilityIcon />}
                  onClick={() => setRevealed(true)}
                  sx={{ minHeight: 52 }}
                >
                  Show Answer (Space)
                </Button>
              </Box>
            ) : (
              <Stack spacing={2.5}>
                <MarkdownView content={current.content} />
                {current.codeSnippet ? (
                  <CodeBlock code={current.codeSnippet} language={current.language} />
                ) : null}

                <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1.5, pt: 1 }}>
                  <Button
                    fullWidth
                    size="large"
                    color="error"
                    variant="outlined"
                    startIcon={<CloseIcon />}
                    disabled={submitting}
                    onClick={() => void handleRate(1)}
                    className="tabular-nums"
                    sx={{ minHeight: 48 }}
                  >
                    Again (1) &middot; {intervals?.[1]}
                  </Button>
                  <Button
                    fullWidth
                    size="large"
                    color="warning"
                    variant="outlined"
                    startIcon={<HelpOutlinedIcon />}
                    disabled={submitting}
                    onClick={() => void handleRate(3)}
                    className="tabular-nums"
                    sx={{ minHeight: 48 }}
                  >
                    Hard (2) &middot; {intervals?.[3]}
                  </Button>
                  <Button
                    fullWidth
                    size="large"
                    color="primary"
                    variant="contained"
                    startIcon={<CheckCircleOutlinedIcon />}
                    disabled={submitting}
                    onClick={() => void handleRate(5)}
                    className="tabular-nums"
                    sx={{ minHeight: 48 }}
                  >
                    Good (3) &middot; {intervals?.[5]}
                  </Button>
                </Stack>
              </Stack>
            )}
          </Stack>
        </Paper>
      ) : null}
    </Stack>
  );
}
