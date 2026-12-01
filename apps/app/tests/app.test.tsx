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
    vi.spyOn(store, 'init').mockRejectedValue(new LocalDowngradeError(99, 3));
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
    ? { id: 'u-test', email: 'dev@recallstack.test', name: 'Dev' }
    : null;

  const api = {
    getSession: vi.fn(async () => mockUser),
    signIn: vi.fn(async () => ({ id: 'u-test', email: 'dev@recallstack.test', name: 'Dev' })),
    signUp: vi.fn(async () => ({ id: 'u-test', email: 'dev@recallstack.test', name: 'Dev' })),
    signOut: vi.fn(async () => undefined),
    syncPush: vi.fn(async () => []),
    syncPull: vi.fn(async () => ({ changes: [], nextCursor: 'c0', hasMore: false })),
    search: vi.fn(async () => ({ items: [], mode: 'keyword_fallback', semanticDegraded: false })),
    getRelated: vi.fn(async () => []),
    getTrackerStats: vi.fn(async () => ({
      currentStreak: 2,
      longestStreak: 5,
      dueTodayCount: 2,
      totalReviews: 7,
      mastery: { new: 1, practicing: 2, relearning: 0, confident: 1, total: 4 },
      heatmap: [{ date: '2026-11-30', count: 2 }],
      overdueItems: [],
    })),
    exportVault: vi.fn(async () => '# RecallStack Export'),
    deleteAccount: vi.fn(async () => undefined),
  } as unknown as ApiClient;

  return { store, api, platform, fileExportMock };
}

describe('RecallStack Material UI v9 app suite', () => {
  it('captures hints via debounced parser on Today, navigates Vault -> Item Edit -> Private toggle', async () => {
    const h = createTestHarness({ initialPath: '/' });
    render(<App platform={h.platform} initialPath="/" initialStore={h.store} initialApi={h.api} />);

    // Wait for boot & starter vault cards
    expect(await screen.findByText(/Due for Review/i)).toBeInTheDocument();

    // Quick Capture live debounced parsing
    const captureInput = screen.getByRole('textbox', { name: /Quick capture/i });
    fireEvent.change(captureInput, {
      target: {
        value: 'Stream compose logs cleanly\n```bash\ndocker compose logs -f api\n```\n#docker',
      },
    });

    // Wait > 80ms debounce for chips
    expect(await screen.findByText('#docker')).toBeInTheDocument();
    expect(screen.getByText('bash')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(async () => {
      const saved = await h.store.getItems(false);
      expect(saved.some((i) => i.tags.includes('docker'))).toBe(true);
    });

    // Navigate to Vault via nav item
    const vaultButtons = screen.getAllByRole('button', { name: /Vault/i });
    fireEvent.click(vaultButtons[0]!);

    const searchInput = await screen.findByRole('textbox', { name: /Search vault/i });
    fireEvent.change(searchInput, { target: { value: 'Stream compose logs' } });
    const hits = await screen.findAllByText(/^Stream compose logs cleanly$/i);
    expect(hits.length).toBeGreaterThan(0);

    // Click item to open ItemPage and edit + enable Private flag
    fireEvent.click(hits[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /Edit/i }));

    const privSwitch = screen.getByLabelText(/Private item/i);
    fireEvent.click(privSwitch);
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    expect(await screen.findByText(/Private \(local-only AI\)/i)).toBeInTheDocument();
    await h.store.close();
  });

  it('completes spaced repetition Review session and views Progress heatmap cleanly', async () => {
    const h = createTestHarness({ initialPath: '/review' });
    render(<App platform={h.platform} initialPath="/review" initialStore={h.store} initialApi={h.api} />);

    // Starter seeds contain 3 due items; reveal answer and rate Fresh
    const revealBtn = await screen.findByRole('button', { name: /Reveal Answer/i });
    fireEvent.click(revealBtn);

    const freshBtn = await screen.findByRole('button', { name: /Fresh \(3\)/i });
    fireEvent.click(freshBtn);

    // Next card should appear cleanly
    expect(await screen.findByRole('button', { name: /Reveal Answer/i })).toBeInTheDocument();

    // Navigate to Progress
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
      title: 'Unsynced note',
      content: 'Should trigger pending outbox warning on sign-out',
      codeSnippet: null,
      language: null,
      tags: ['test'],
      private: false,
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
      payload: { type: 'hint', title: 'Unsynced note', content: 'Body' },
      attempts: 0,
      createdAt: new Date().toISOString(),
      nextRetryAt: new Date().toISOString(),
    });

    render(<App platform={h.platform} initialPath="/settings" initialStore={h.store} initialApi={h.api} />);

    // Toggle FSRS scheduler
    const fsrsBtn = await screen.findByRole('button', { name: /FSRS-6/i });
    fireEvent.click(fsrsBtn);
    await waitFor(async () => {
      expect(await h.store.getMeta('recallstack.scheduler')).toBe('fsrs');
    });

    // Export Markdown invokes platform.fileExport
    fireEvent.click(screen.getByRole('button', { name: /Export Markdown/i }));
    await waitFor(() => {
      expect(h.fileExportMock).toHaveBeenCalledTimes(1);
    });

    // Sign out with pending item triggers confirmation dialog instead of wiping silently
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
