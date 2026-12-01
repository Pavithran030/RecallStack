import type {
  RecallItem,
  SearchResultItem,
  SyncPullResponse,
  SyncPushMutation,
  SyncPushResult,
  TrackerStats,
} from '@recallstack/shared';
import type { PlatformCapabilities } from '../platform/types.js';

export interface AuthSessionUser {
  id: string;
  email: string;
  name: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly minProtocol?: number,
    public readonly serverItem?: RecallItem,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? '';
  return configured.replace(/\/+$/, '');
}

export class ApiClient {
  private memoryBearerToken: string | null = null;

  constructor(
    private readonly platform: PlatformCapabilities,
    private readonly hooks: {
      onUpgradeRequired?: (minProtocol: number) => void;
    } = {},
  ) {}

  clearCachedBearer(): void {
    this.memoryBearerToken = null;
  }

  private async resolveBearerToken(): Promise<string | null> {
    if (this.platform.auth.mode !== 'bearer') return null;
    if (this.memoryBearerToken) return this.memoryBearerToken;
    const { token } = await this.platform.auth.getToken();
    this.memoryBearerToken = token;
    return token;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const url = `${getApiBaseUrl()}${path}`;
    const headers = new Headers(init.headers);

    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    headers.set('X-Client-Version', this.platform.appVersion);
    headers.set('X-Client-Platform', this.platform.kind);
    headers.set('X-Sync-Protocol', String(this.platform.syncProtocol));

    const bearer = await this.resolveBearerToken();
    if (bearer) {
      headers.set('Authorization', `Bearer ${bearer}`);
    }

    const res = await fetch(url, {
      ...init,
      headers,
      credentials: this.platform.auth.mode === 'bearer' ? 'omit' : 'include',
    });

    if (this.platform.auth.mode === 'bearer') {
      const authHeaderToken = res.headers.get('set-auth-token');
      if (authHeaderToken) {
        this.memoryBearerToken = authHeaderToken;
        await this.platform.auth.setToken(authHeaderToken);
      }
    }

    const contentType = res.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');

    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      let code: string | undefined;
      let minProtocol: number | undefined;
      let serverItem: RecallItem | undefined;

      if (isJson) {
        const body = (await res.json()) as {
          error?: { code?: string; message?: string; minProtocol?: number } | string;
          message?: string;
          code?: string;
          server?: RecallItem;
        };
        if (body.error && typeof body.error === 'object') {
          code = body.error.code;
          message = body.error.message ?? message;
          minProtocol = body.error.minProtocol;
        } else if (typeof body.error === 'string') {
          message = body.error;
          code = body.code;
        } else if (body.message) {
          message = body.message;
          code = body.code;
        }
        serverItem = body.server;
      } else {
        const text = await res.text().catch(() => '');
        if (text) message = text.slice(0, 200);
      }

      if (res.status === 426) {
        this.hooks.onUpgradeRequired?.(minProtocol ?? this.platform.syncProtocol + 1);
      }

      throw new ApiError(message, res.status, code, minProtocol, serverItem);
    }

    if (isJson) {
      return (await res.json()) as T;
    }
    return (await res.text()) as unknown as T;
  }

  async getSession(): Promise<AuthSessionUser | null> {
    if (this.platform.auth.mode === 'bearer') {
      const token = await this.resolveBearerToken();
      if (!token) return null;
    }
    try {
      const data = await this.request<{ user?: AuthSessionUser } | null>('/api/auth/get-session');
      return data?.user ?? null;
    } catch {
      return null;
    }
  }

  async signIn(email: string, password: string): Promise<AuthSessionUser> {
    const res = await this.request<{ user: AuthSessionUser }>('/api/auth/sign-in/email', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.user;
  }

  async signUp(name: string, email: string, password: string, inviteCode?: string): Promise<AuthSessionUser> {
    const headers: Record<string, string> = {};
    if (inviteCode?.trim()) {
      headers['X-Invite-Code'] = inviteCode.trim();
    }
    const res = await this.request<{ user: AuthSessionUser }>('/api/auth/sign-up/email', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name,
        email,
        password,
        ...(inviteCode?.trim() ? { inviteCode: inviteCode.trim() } : {}),
      }),
    });
    return res.user;
  }

  async signOut(): Promise<void> {
    try {
      await this.request('/api/auth/sign-out', {
        method: 'POST',
        body: JSON.stringify({}),
      });
    } finally {
      this.clearCachedBearer();
      if (this.platform.auth.mode === 'bearer') {
        await this.platform.auth.clearToken();
      }
    }
  }

  async syncPush(mutations: readonly SyncPushMutation[]): Promise<SyncPushResult[]> {
    const res = await this.request<{ results: SyncPushResult[] }>('/api/sync/push', {
      method: 'POST',
      body: JSON.stringify({ mutations }),
    });
    return res.results;
  }

  async syncPull(cursor?: string, overlapSeconds: number = 0, limit: number = 100): Promise<SyncPullResponse> {
    const qs = new URLSearchParams();
    if (cursor) qs.set('cursor', cursor);
    if (overlapSeconds > 0) qs.set('overlap', String(overlapSeconds));
    qs.set('limit', String(limit));
    return this.request<SyncPullResponse>(`/api/sync/pull?${qs.toString()}`);
  }

  async search(
    query: string,
    tag?: string | null,
    limit: number = 25,
  ): Promise<{ items: SearchResultItem[]; mode: string; semanticDegraded: boolean }> {
    const qs = new URLSearchParams();
    if (query.trim()) qs.set('q', query.trim());
    if (tag) qs.set('tag', tag);
    qs.set('limit', String(limit));
    return this.request(`/api/search?${qs.toString()}`);
  }

  async getRelated(itemId: string): Promise<RecallItem[]> {
    const res = await this.request<{ items: RecallItem[] }>(`/api/items/${itemId}/related`);
    return res.items;
  }

  async getTrackerStats(timezone?: string): Promise<TrackerStats> {
    const qs = timezone ? `?tz=${encodeURIComponent(timezone)}` : '';
    const res = await this.request<{ stats: TrackerStats }>(`/api/tracker/stats${qs}`);
    return res.stats;
  }

  async exportVault(format: 'json' | 'markdown'): Promise<string> {
    return this.request<string>(`/api/export?format=${format}`);
  }

  async deleteAccount(): Promise<void> {
    await this.request('/api/account', {
      method: 'DELETE',
    });
    this.clearCachedBearer();
    if (this.platform.auth.mode === 'bearer') {
      await this.platform.auth.clearToken();
    }
  }

  async logClientError(entry: { route: string; message: string; stack?: string }): Promise<void> {
    await this.request('/api/log', {
      method: 'POST',
      body: JSON.stringify({
        route: entry.route.slice(0, 120),
        message: entry.message.slice(0, 2000),
        stack: entry.stack?.slice(0, 2000),
        clientVersion: this.platform.appVersion,
      }),
    });
  }
}
