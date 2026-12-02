import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { uuidv7 } from '@recallstack/shared';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import type { ApiClient } from '../src/data/api-client.js';
import { IndexedDbLocalStore } from '../src/data/local-store/idb-adapter.js';
import { LocalDowngradeError, type LocalStore } from '../src/data/local-store/types.js';
import { createWebPlatform } from '../src/platform/web.js';

let testDbCounter = 0;

function createTestHarness(opts: {
  signedIn?: boolean;
  webViewWarning?: string | null;
  downgradeError?: boolean;
  initialPath?: string;
} = {}) {
  testDbCounter += 1;
  const store = new IndexedDbLocalStore(`recallstack_ui_test_${testDbCounter}_${Date.now()}`);
  if (opts.downgradeError) {
    vi.spyOn(store, 'init').mockRejectedValue(new LocalDowngradeError(99, 4));
  }

  const fileExportMock = vi.fn(async () => undefined);
  const base = createWebPlatform();
  const platform = {
    ...base,
    webViewWarning: opts.webViewWarning ?? null,
    fileExport: fileExportMock,
    network: {
      isOnline: async () => true,
      subscribe: () => () => undefined,
    },
  };

  const mockUser = opts.signedIn
    ? { id: 'u-test', email: 'reader@recallstack.test', name: 'Reader' }
    : null;

  const api = {
    getSession: vi.fn(async () => mockUser),
    signIn: vi.fn(async () => ({ id: 'u-test', email: 'reader@recallstack.test', name: 'Reader' })),
    signUp: vi.fn(async () => ({ id: 'u-test', email: 'reader@recallstack.test', name: 'Reader' })),
    signOut: vi.fn(async () => undefined),
    syncPush: vi.fn(async () => []),
    syncPull: vi.fn(async () => ({ changes: [], nextCursor: 'c0', hasMore: false })),
    search: vi.fn(async () => ({ items: [], mode: 'keyword_fallback', semanticDegraded: false })),
    getRelated: vi.fn(async () => []),
    getTrackerStats: vi.fn(async () => ({
      currentStreak: 2,
      longestStreak: 5,
      dueTodayCount: 3,
      totalReviews: 7,
      mastery: { new: 1, practicing: 2, relearning: 1, confident: 2, total: 6 },
      heatmap: [{ date: '2026-11-30', count: 2 }],
      overdueItems: [],
    })),
    exportVault: vi.fn(async () => '# RecallStack Export'),
    deleteAccount: vi.fn(async () => undefined),
  } as unknown as ApiClient;

  return { store, api, platform, fileExportMock };
}

describe('RecallStack universal notes & Botanical Field Folio UI suite', () => {
  it('captures checklist notes with formatting/collections, navigates Library -> interactive task toggle -> Item Edit -> Private toggle', async () => {
    const h = createTestHarness({ initialPath: '/' });
    render(<App platform={h.platform} initialPath="/" initialStore={h.store} initialApi={h.api} />);

    expect(await screen.findByText(/Due for Review/i)).toBeInTheDocument();

    // Pick Checklist template in composer
    fireEvent.click(screen.getByRole('button', { name: /^Checklist$/i }));

    const captureInput = screen.getByRole('textbox', { name: /Quick note/i });
    fireEvent.change(captureInput, {
      target: {
        value: 'Packing list: Kyoto Autumn Trip\n- [ ] Passport & ICOCA card\n- [ ] Rain shell\n#travel',
      },
    });

    expect(await screen.findByText('#travel')).toBeInTheDocument();
    expect(screen.getByText('0/2 tasks')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save Note/i }));

    await waitFor(async () => {
      const saved = await h.store.getItems(false);
      expect(saved.some((i) => i.tags.includes('travel') && i.template === 'checklist')).toBe(true);
    });

    // Navigate to Library via nav item
    const libraryButtons = screen.getAllByRole('button', { name: /Library/i });
    fireEvent.click(libraryButtons[0]!);

    const searchInput = await screen.findByRole('textbox', { name: /Search library/i });
    fireEvent.change(searchInput, { target: { value: 'Kyoto Autumn Trip' } });
    const hits = await screen.findAllByText(/Packing list: Kyoto Autumn Trip/i);
    expect(hits.length).toBeGreaterThan(0);

    // Open note reading view and click first live Markdown checkbox
    fireEvent.click(hits[0]!);
    const firstTaskCheckbox = await screen.findByRole('checkbox', { name: /Checklist item 1/i });
    expect(firstTaskCheckbox).not.toBeChecked();
    fireEvent.click(firstTaskCheckbox);

    await waitFor(async () => {
      const stored = (await h.store.getItems(false)).find((i) => i.tags.includes('travel'));
      expect(stored?.content).toContain('- [x] Passport & ICOCA card');
    });

    // Switch into Edit mode, reveal Private switch & save
    fireEvent.click(await screen.findByRole('button', { name: /^Edit$/i }));
    const privSwitch = screen.getByLabelText(/Private item/i);
    fireEvent.click(privSwitch);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    expect(await screen.findByText(/Private \(local-only AI\)/i)).toBeInTheDocument();
    await h.store.close();
  });

  it('completes spaced repetition Review session and renders Progress ledger & heatmap cleanly', async () => {
    const h = createTestHarness({ initialPath: '/review' });
    render(<App platform={h.platform} initialPath="/review" initialStore={h.store} initialApi={h.api} />);

    const showAnswerBtn = await screen.findByRole('button', { name: /Show Answer/i });
    fireEvent.click(showAnswerBtn);

    const goodBtn = await screen.findByRole('button', { name: /Good \(3\)/i });
    fireEvent.click(goodBtn);

    expect(await screen.findByRole('button', { name: /Show Answer/i })).toBeInTheDocument();

    const progressButtons = screen.getAllByRole('button', { name: /Progress/i });
    fireEvent.click(progressButtons[0]!);

    expect(await screen.findByLabelText(/12-week review activity heatmap/i)).toBeInTheDocument();
    expect(screen.getByText(/Mastery Breakdown/i)).toBeInTheDocument();
    await h.store.close();
  });

  it('supports Settings FSRS toggle, export, and pending-outbox Sign Out confirmation guard (S-05)', async () => {
    const h = createTestHarness({ signedIn: true, initialPath: '/settings' });
    await h.store.init();
    const pendingId = uuidv7();
    await h.store.upsertItem({
      id: pendingId,
      userId: 'u-test',
      clientId: pendingId,
      type: 'hint',
      title: 'Unsynced study card',
      content: 'Should trigger pending outbox warning on sign-out',
      codeSnippet: null,
      language: null,
      tags: ['test'],
      private: false,
      pinned: false,
      collection: 'Study',
      template: 'study-card',
      masteryLevel: 'new',
      easinessFactor: 2.5,
      interval: 0,
      repetitions: 0,
      nextReviewAt: new Date().toISOString(),
      lastReviewedAt: null,
      embeddingStatus: 'pending',
      embeddingError: null,
      embeddingModel: null,
      version: 1,
      deletedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      syncState: 'pending',
    });
    await h.store.enqueueOutbox({
      id: uuidv7(),
      entityId: pendingId,
      kind: 'create',
      payload: { type: 'hint', title: 'Unsynced study card', content: 'Body' },
      attempts: 0,
      createdAt: new Date().toISOString(),
      nextRetryAt: new Date().toISOString(),
    });

    render(<App platform={h.platform} initialPath="/settings" initialStore={h.store} initialApi={h.api} />);

    const fsrsBtn = await screen.findByRole('button', { name: /FSRS-6/i });
    fireEvent.click(fsrsBtn);
    await waitFor(async () => {
      expect(await h.store.getMeta('recallstack.scheduler')).toBe('fsrs');
    });

    fireEvent.click(screen.getByRole('button', { name: /Export Markdown/i }));
    await waitFor(() => {
      expect(h.fileExportMock).toHaveBeenCalledTimes(1);
    });

    fireEvent.click(screen.getByRole('button', { name: /^Sign Out$/i }));
    expect(await screen.findByText(/Unsynced Changes Remaining/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sign Out & Discard/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Unsynced Changes Remaining/i)).not.toBeInTheDocument();
    });
    await h.store.close();
  });

  it('displays WebView update warning banner (A-06) and LocalDowngradeError rescue screen (X-03)', async () => {
    const hWarn = createTestHarness({
      webViewWarning: 'Android System WebView (Chrome 110) is outdated.',
    });
    render(<App platform={hWarn.platform} initialPath="/" initialStore={hWarn.store} initialApi={hWarn.api} />);
    expect(await screen.findByText(/Chrome 110.*outdated/i)).toBeInTheDocument();
    await hWarn.store.close();

    const hErr = createTestHarness({ downgradeError: true });
    render(
      <App
        platform={hErr.platform}
        initialPath="/"
        initialStore={hErr.store as unknown as LocalStore}
        initialApi={hErr.api}
      />,
    );
    expect(await screen.findByText(/Local Vault Needs Attention/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download JSON Backup/i })).toBeInTheDocument();
  });
});
