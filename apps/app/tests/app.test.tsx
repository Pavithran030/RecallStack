import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../src/App.js';
import { getLocalStore } from '../src/storage/store.js';

describe('RecallStack UI integration', () => {
  beforeEach(async () => {
    await getLocalStore().clearAll();
  });

  it('loads the initial obsidian vault and allows 3-second inline Quick Hint capture', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Undo last commit without losing staged changes')).toBeInTheDocument();
    });

    const input = screen.getByLabelText('Inline quick hint capture');
    fireEvent.change(input, {
      target: { value: '> hint rust: Handle Result gracefully -> unwrap_or_else' },
    });
    fireEvent.submit(input.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText('Handle Result gracefully')).toBeInTheDocument();
      expect(screen.getByText('unwrap_or_else')).toBeInTheDocument();
    });
  });

  it('supports keyboard Ctrl+K Command Palette capture and Review Deck rating', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Capture fast. Retain permanently.')).toBeInTheDocument();
    });

    // Open Command Palette via Ctrl+K
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const paletteInput = await screen.findByLabelText('Quick hint input');
    fireEvent.change(paletteInput, {
      target: { value: '> hint sql: Inspect index usage -> EXPLAIN (ANALYZE, BUFFERS)' },
    });
    fireEvent.keyDown(paletteInput, { key: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText('Inspect index usage')).toBeInTheDocument();
    });

    // Navigate to Review Deck and grade top due item
    fireEvent.click(screen.getAllByRole('button', { name: /Review/i })[0]!);

    const revealBtn = await screen.findByRole('button', { name: /Reveal Answer/i });
    fireEvent.click(revealBtn);

    const freshBtn = await screen.findByRole('button', { name: /Fresh/i });
    fireEvent.click(freshBtn);

    await waitFor(() => {
      expect(screen.getByText(/1 reviewed this session/i)).toBeInTheDocument();
    });

    // Navigate to Tracker and check 365-day SVG heatmap renders
    fireEvent.click(screen.getAllByRole('button', { name: /Tracker/i })[0]!);
    await waitFor(() => {
      expect(screen.getByRole('img', { name: /365 day review and capture heatmap/i })).toBeInTheDocument();
    });
  });
});
