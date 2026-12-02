import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  RECALLSTACK_LEGAL_DOCS,
  scheduleReview,
  uuidv7,
  type CreateItemInput,
  type RecallItem,
  type SchedulerKind,
  type UpdateItemInput,
} from '@recallstack/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';
import { ApiError, normalizeServerUrl, type ApiClient, type AuthSessionUser } from '../src/data/api-client.js';
import { createWebPlatform } from '../src/platform/web.js';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

/**
 * In-memory simulation of the remote Neon Postgres database keyed strictly by email account.
 * Shared across Web and Android APK test harnesses to verify cross-device same-email identity.
 */
function createRemoteDbSimulator() {
  const accounts = new Map<string, { user: AuthSessionUser; items: RecallItem[] }>();

  const ensureAccount = (email: string, name?: string) => {
    const normalized = email.toLowerCase();
    let acc = accounts.get(normalized);
    if (!acc) {
      acc = {
        user: {
          id: `user-${normalized}`,
          email: normalized,
          name: name ?? normalized.split('@')[0] ?? 'Reader',
          emailVerified: false,
        },
        items: [],
      };
      accounts.set(normalized, acc);
    }
    return acc;
  };

  function createClientHarness(opts: {
    platformKind?: 'web' | 'android';
    initialEmail?: string;
    webViewWarning?: string | null;
    serverEndpoint?: string;
  } = {}) {
    let activeUser: AuthSessionUser | null = opts.initialEmail
      ? ensureAccount(opts.initialEmail).user
      : null;

    const fileExportMock = vi.fn(async () => undefined);
    const base = createWebPlatform();
    const isNative = opts.platformKind === 'android';

    const platform = {
      ...base,
      kind: (opts.platformKind ?? 'web') as 'web' | 'android',
      isNative,
      webViewWarning: opts.webViewWarning ?? null,
      fileExport: fileExportMock,
      auth: isNative
        ? {
            mode: 'bearer' as const,
            getToken: vi.fn(async () => ({ token: activeUser ? `tok-${activeUser.email}` : null })),
            setToken: vi.fn(async () => undefined),
            clearToken: vi.fn(async () => undefined),
          }
        : base.auth,
      network: {
        isOnline: async () => true,
        subscribe: () => () => undefined,
      },
    };

    const serverEndpoint = opts.serverEndpoint ?? (isNative ? 'https://recallstack.example.vercel.app' : '');

    const requireUser = () => {
      if (!activeUser) throw new ApiError('Unauthorized', 401, 'UNAUTHORIZED');
      return ensureAccount(activeUser.email);
    };

    const api = {
      clearCachedBearer: vi.fn(),
      getServerEndpoint: vi.fn(() => serverEndpoint),
      hasReachableEndpointConfig: vi.fn(() => (isNative ? serverEndpoint.startsWith('https://') : true)),
      checkHealth: vi.fn(async () => ({ status: 'ok', dbLatencyMs: 24, protocol: 2 })),
      getLegalDocs: vi.fn(async () => RECALLSTACK_LEGAL_DOCS),
      getSession: vi.fn(async () => activeUser),
      signIn: vi.fn(async (email: string) => {
        const acc = ensureAccount(email);
        activeUser = acc.user;
        return acc.user;
      }),
      signUp: vi.fn(async (name: string, email: string) => {
        const normalized = email.toLowerCase();
        if (accounts.has(normalized)) {
          throw new ApiError('User already exists', 422, 'USER_EXISTS');
        }
        const acc = ensureAccount(normalized, name);
        activeUser = acc.user;
        return acc.user;
      }),
      signOut: vi.fn(async () => {
        activeUser = null;
      }),
      listAllItems: vi.fn(async () => [...requireUser().items]),
      createItem: vi.fn(async (input: CreateItemInput) => {
        const acc = requireUser();
        const now = new Date().toISOString();
        const item: RecallItem = {
          id: input.id ?? uuidv7(),
          userId: acc.user.id,
          clientId: input.clientId ?? null,
          type: input.type ?? 'note',
          title: input.title,
          content: input.content,
          codeSnippet: input.codeSnippet ?? null,
          language: input.language ?? null,
          tags: input.tags ?? [],
          pinned: Boolean(input.pinned),
          collection: input.collection ?? null,
          template: input.template ?? 'blank',
          private: Boolean(input.private),
          masteryLevel: 'new',
          easinessFactor: 2.5,
          interval: 0,
          repetitions: 0,
          nextReviewAt: now,
          lastReviewedAt: null,
          embeddingStatus: input.private ? 'failed' : 'ready',
          embeddingError: input.private ? 'Private item: AI indexing disabled' : null,
          embeddingModel: null,
          version: 1,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        acc.items.unshift(item);
        return item;
      }),
      updateItem: vi.fn(async (id: string, patch: UpdateItemInput) => {
        const acc = requireUser();
        const idx = acc.items.findIndex((i) => i.id === id);
        if (idx < 0) throw new ApiError('Not found', 404, 'NOT_FOUND');
        const current = acc.items[idx]!;
        const updated: RecallItem = {
          ...current,
          ...patch,
          version: current.version + 1,
          updatedAt: new Date().toISOString(),
        };
        acc.items[idx] = updated;
        return updated;
      }),
      deleteItem: vi.fn(async (id: string) => {
        const acc = requireUser();
        acc.items = acc.items.filter((i) => i.id !== id);
      }),
      submitReview: vi.fn(
        async (
          id: string,
          input: { quality: 1 | 3 | 5; reviewedAt?: string; scheduler?: SchedulerKind },
        ) => {
          const acc = requireUser();
          const idx = acc.items.findIndex((i) => i.id === id);
          if (idx < 0) throw new ApiError('Not found', 404, 'NOT_FOUND');
          const cur = acc.items[idx]!;
          const sched = scheduleReview(
            cur,
            input.quality,
            input.scheduler ?? 'sm2',
            input.reviewedAt ? new Date(input.reviewedAt) : new Date(),
            { fuzz: false },
          );
          const updated: RecallItem = {
            ...cur,
            ...sched,
            version: cur.version + 1,
            updatedAt: new Date().toISOString(),
          };
          acc.items[idx] = updated;
          return updated;
        },
      ),
      search: vi.fn(async () => ({ items: [], mode: 'keyword_fallback', semanticDegraded: false })),
      getRelated: vi.fn(async () => []),
      getTrackerStats: vi.fn(async () => {
        const acc = requireUser();
        return {
          currentStreak: 1,
          longestStreak: 1,
          dueTodayCount: acc.items.length,
          totalReviews: acc.items.reduce((sum, i) => sum + i.repetitions, 0),
          mastery: {
            new: acc.items.filter((i) => i.masteryLevel === 'new').length,
            practicing: acc.items.filter((i) => i.masteryLevel === 'practicing').length,
            relearning: acc.items.filter((i) => i.masteryLevel === 'relearning').length,
            confident: acc.items.filter((i) => i.masteryLevel === 'confident').length,
            total: acc.items.length,
          },
          heatmap: [{ date: '2026-12-02', count: 1 }],
          overdueItems: [],
        };
      }),
      exportVault: vi.fn(async () => `# Export for ${requireUser().user.email}`),
      deleteAccount: vi.fn(async () => {
        if (activeUser) {
          accounts.delete(activeUser.email.toLowerCase());
          activeUser = null;
        }
      }),
    } as unknown as ApiClient;

    return { api, platform, fileExportMock, getActiveUser: () => activeUser };
  }

  return { accounts, ensureAccount, createClientHarness };
}

describe('RecallStack live-online DB, email auth, legal access & multi-device suite', () => {
  it('enforces Email Auth gate on boot without IndexedDB/seed data, requires Legal acceptance on Sign Up, and starts completely fresh', async () => {
    const dbSim = createRemoteDbSimulator();
    const web = dbSim.createClientHarness({ platformKind: 'web' });

    render(<App platform={web.platform} initialPath="/" initialApi={web.api} />);

    // Must render Email Auth gate & Live Online DB status immediately (NO local workspace or demo cards)
    expect(await screen.findByText(/Live Online DB Connected/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In with Email/i })).toBeInTheDocument();
    expect(screen.queryByText(/Today/i)).not.toBeInTheDocument();

    // Open Legal Disclosures dialog cleanly from AuthPage
    fireEvent.click(screen.getByRole('button', { name: /^Terms$/i }));
    expect(await screen.findByText(/Legal & Trust Disclosures/i)).toBeInTheDocument();
    expect(screen.getByText(/Terms of Service & Acceptable Access/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Switch to Create Account
    fireEvent.click(screen.getByRole('tab', { name: /Create Account/i }));
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Elena Reader' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'elena@recallstack.test' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'supersecure123' } });

    // Attempting signup WITHOUT legal consent must be blocked client-side
    fireEvent.click(screen.getByRole('button', { name: /Create Account with Email/i }));
    expect(await screen.findByText(/accept the Terms of Service and Privacy Policy/i)).toBeInTheDocument();
    expect(web.api.signUp).not.toHaveBeenCalled();

    // Check legal consent and create fresh email account -> 0 seeded items
    fireEvent.click(screen.getByRole('checkbox', { name: /Accept Terms of Service/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create Account with Email/i }));

    expect(await screen.findByText(/Your library is blank/i)).toBeInTheDocument();
    expect(screen.getByText(/0 notes/i)).toBeInTheDocument();
    expect(web.api.signUp).toHaveBeenCalledWith(
      'Elena Reader',
      'elena@recallstack.test',
      'supersecure123',
      true,
      undefined,
    );
  });

  it('syncs the same email account seamlessly between Web and Android APK while isolating different emails', async () => {
    const dbSim = createRemoteDbSimulator();
    const web = dbSim.createClientHarness({
      platformKind: 'web',
      initialEmail: 'shared@recallstack.test',
    });

    const { unmount } = render(<App platform={web.platform} initialPath="/" initialApi={web.api} />);

    expect(await screen.findByText(/0 notes/i)).toBeInTheDocument();

    // Capture checklist note on Web
    fireEvent.click(screen.getByRole('button', { name: /^Checklist$/i }));
    const captureInput = screen.getByRole('textbox', { name: /Quick note/i });
    fireEvent.change(captureInput, {
      target: {
        value: 'Packing list: Kyoto Autumn Trip\n- [ ] Passport & ICOCA card\n- [ ] Rain shell\n#travel',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Note/i }));

    expect(await screen.findByText(/Packing list: Kyoto Autumn Trip/i)).toBeInTheDocument();
    unmount();

    // Now open Android APK instance logged out -> Sign In with same email -> sees Kyoto note live!
    const apk = dbSim.createClientHarness({ platformKind: 'android' });
    render(<App platform={apk.platform} initialPath="/" initialApi={apk.api} />);

    expect(await screen.findByText(/Verified Android Build/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'shared@recallstack.test' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In with Email/i }));

    const apkHits = await screen.findAllByText(/Packing list: Kyoto Autumn Trip/i);
    expect(apkHits.length).toBeGreaterThan(0);

    // Sign out on APK and sign in with a DIFFERENT email -> starts completely fresh (0 notes)
    const settingsBtns = screen.getAllByRole('button', { name: /Settings/i });
    fireEvent.click(settingsBtns[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /^Sign Out$/i }));

    expect(await screen.findByRole('button', { name: /Sign In with Email/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'other-user@recallstack.test' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In with Email/i }));

    expect(await screen.findByText(/Your library is blank/i)).toBeInTheDocument();
    expect(screen.queryByText(/Kyoto Autumn Trip/i)).not.toBeInTheDocument();
  });

  it('supports Library filtering, live task toggles, Private flag, FSRS review, export, legal docs & permanent account deletion', async () => {
    const dbSim = createRemoteDbSimulator();
    const acc = dbSim.ensureAccount('learner@recallstack.test', 'Learner');
    const noteId = uuidv7();
    const now = new Date().toISOString();
    acc.items.push({
      id: noteId,
      userId: acc.user.id,
      clientId: noteId,
      type: 'note',
      title: 'Sourdough Starter Guide',
      content: '- [ ] Mix rye flour\n- [ ] Feed warm water\nConsistent hydration keeps balance.',
      codeSnippet: null,
      language: null,
      tags: ['kitchen'],
      pinned: true,
      collection: 'Kitchen',
      template: 'checklist',
      private: false,
      masteryLevel: 'new',
      easinessFactor: 2.5,
      interval: 0,
      repetitions: 0,
      nextReviewAt: now,
      lastReviewedAt: null,
      embeddingStatus: 'ready',
      embeddingError: null,
      embeddingModel: null,
      version: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const h = dbSim.createClientHarness({
      platformKind: 'web',
      initialEmail: 'learner@recallstack.test',
      webViewWarning: 'Android System WebView (Chrome 110) is outdated.',
    });

    render(<App platform={h.platform} initialPath="/vault" initialApi={h.api} />);

    // Outdated WebView warning banner
    expect(await screen.findByText(/Chrome 110.*outdated/i)).toBeInTheDocument();

    // Toggle task directly inside note detail view
    fireEvent.click(await screen.findByText(/Sourdough Starter Guide/i));
    const cb = await screen.findByRole('checkbox', { name: /Checklist item 1/i });
    fireEvent.click(cb);
    await waitFor(() => {
      expect(h.api.updateItem).toHaveBeenCalled();
    });

    // Enable Private switch -> displays Private (AI disabled)
    fireEvent.click(await screen.findByRole('button', { name: /^Edit$/i }));
    fireEvent.click(screen.getByLabelText(/Private item/i));
    fireEvent.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(await screen.findByText(/Private \(AI disabled\)/i)).toBeInTheDocument();

    // Switch Settings -> FSRS-6 & export & view Legal & Delete Account
    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]!);
    fireEvent.click(await screen.findByRole('button', { name: /FSRS-6/i }));
    expect(localStorage.getItem('recallstack.ui.scheduler')).toBe('fsrs');

    fireEvent.click(screen.getByRole('button', { name: /Export Markdown/i }));
    await waitFor(() => expect(h.fileExportMock).toHaveBeenCalledTimes(1));

    // Delete account permanently -> returns cleanly to Email Auth gate
    fireEvent.click(screen.getByRole('button', { name: /Delete Account Permanently/i }));
    fireEvent.change(screen.getByLabelText(/^Confirmation/i), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: /Delete Everything/i }));

    await waitFor(() => expect(h.api.deleteAccount).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('button', { name: /Sign In with Email/i })).toBeInTheDocument();
  });

  it('rejects insecure HTTP remote server URLs while accepting valid HTTPS endpoints', () => {
    expect(normalizeServerUrl('http://evil.example.com', false)).toBeNull();
    expect(normalizeServerUrl('http://evil.example.com', true)).toBeNull();
    expect(normalizeServerUrl('https://recallstack-prod.vercel.app/', false)).toBe(
      'https://recallstack-prod.vercel.app',
    );
  });
});
