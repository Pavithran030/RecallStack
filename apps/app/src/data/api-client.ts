import {
  LEGAL_POLICY_VERSION,
  RECALLSTACK_LEGAL_DOCS,
  type CreateItemInput,
  type LegalBundle,
  type RecallItem,
  type ReviewQuality,
  type SchedulerKind,
  type SearchResultItem,
  type TrackerStats,
  type UpdateItemInput,
} from '@recallstack/shared';
import type { PlatformCapabilities } from '../platform/types.js';

const NATIVE_SERVER_URL_KEY = 'recallstack.live_server_url';

export interface AuthSessionUser {
  id: string;
  email: string;
  name: string;
  emailVerified?: boolean;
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

export function getBuildConfiguredApiUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? '';
  return configured.replace(/\/+$/, '');
}

/**
 * Validate a live HTTPS online backend endpoint (loopback HTTP allowed strictly on non-native web dev).
 */
export function normalizeServerUrl(raw: string, allowLoopbackHttp = false): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    if (parsed.protocol === 'https:') {
      return `${parsed.origin}${cleanPath}`;
    }
    if (
      allowLoopbackHttp &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return `${parsed.origin}${cleanPath}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function getApiBaseUrl(isNative = false): string {
  const built = getBuildConfiguredApiUrl();
  if (built) return built;
  if (isNative && typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem(NATIVE_SERVER_URL_KEY) ?? '';
    return normalizeServerUrl(saved, false) ?? '';
  }
  return '';
}

export function saveNativeServerUrl(raw: string): string {
  const normalized = normalizeServerUrl(raw, false);
  if (!normalized) {
    throw new Error('Enter a valid live HTTPS backend URL (for example https://your-app.vercel.app).');
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(NATIVE_SERVER_URL_KEY, normalized);
  }
  return normalized;
}

export function clearNativeServerUrl(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(NATIVE_SERVER_URL_KEY);
  }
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

  getServerEndpoint(): string {
    return getApiBaseUrl(this.platform.isNative);
  }

  hasReachableEndpointConfig(): boolean {
    if (!this.platform.isNative) return true;
    return this.getServerEndpoint().length > 0;
  }

  private async resolveBearerToken(): Promise<string | null> {
    if (this.platform.auth.mode !== 'bearer') return null;
    if (this.memoryBearerToken) return this.memoryBearerToken;
    const { token } = await this.platform.auth.getToken();
    this.memoryBearerToken = token;
    return token;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const baseUrl = this.getServerEndpoint();
    if (this.platform.isNative && !baseUrl) {
      throw new ApiError(
        'Live HTTPS server URL is not configured on this APK.',
        0,
        'SERVER_URL_MISSING',
      );
    }

    const url = `${baseUrl}${path}`;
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

  async checkHealth(deep: boolean = true): Promise<{
    status: string;
    dbLatencyMs?: number;
    protocol?: number;
  }> {
    return this.request(`/api/health${deep ? '?deep=1' : ''}`);
  }

  async getLegalDocs(): Promise<LegalBundle> {
    try {
      return await this.request<LegalBundle>('/api/legal');
    } catch {
      return RECALLSTACK_LEGAL_DOCS;
    }
  }

  async getSession(): Promise<AuthSessionUser | null> {
    if (this.platform.auth.mode === 'bearer') {
      const token = await this.resolveBearerToken();
      if (!token) return null;
    }
    try {
      const data = await this.request<{ user?: AuthSessionUser } | null>('/api/auth/get-session');
      return data?.user ?? null;
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        return null;
      }
      throw err;
    }
  }

  async signIn(email: string, password: string): Promise<AuthSessionUser> {
    const res = await this.request<{ user: AuthSessionUser }>('/api/auth/sign-in/email', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.user;
  }

  async signUp(
    name: string,
    email: string,
    password: string,
    termsAccepted: boolean = true,
    inviteCode?: string,
  ): Promise<AuthSessionUser> {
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
        termsAccepted,
        legalVersion: LEGAL_POLICY_VERSION,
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

  async listAllItems(): Promise<RecallItem[]> {
    const all: RecallItem[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 50; page += 1) {
      const qs = new URLSearchParams({ limit: '200' });
      if (cursor) qs.set('cursor', cursor);
      const res = await this.request<{ items: RecallItem[]; nextCursor: string | null }>(
        `/api/items?${qs.toString()}`,
      );
      all.push(...res.items);
      if (!res.nextCursor) break;
      cursor = res.nextCursor;
    }
    return all;
  }

  async createItem(input: CreateItemInput): Promise<RecallItem> {
    const res = await this.request<{ item: RecallItem }>('/api/items', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.item;
  }

  async updateItem(id: string, patch: UpdateItemInput): Promise<RecallItem> {
    const res = await this.request<{ item: RecallItem }>(`/api/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return res.item;
  }

  async deleteItem(id: string, expectedVersion?: number): Promise<void> {
    const qs = expectedVersion !== undefined ? `?expectedVersion=${expectedVersion}` : '';
    await this.request(`/api/items/${id}${qs}`, {
      method: 'DELETE',
    });
  }

  async submitReview(
    id: string,
    input: {
      quality: ReviewQuality;
      idempotencyKey: string;
      reviewedAt?: string;
      scheduler?: SchedulerKind;
    },
  ): Promise<RecallItem> {
    const res = await this.request<{ item: RecallItem }>(`/api/review/${id}`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.item;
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

export async function checkLatestGithubRelease(
  repo = 'Pavithran030/RecallStack',
): Promise<{ tagName: string; htmlUrl: string } | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { tag_name?: string; html_url?: string };
    if (!data.tag_name || !data.html_url) return null;
    return { tagName: data.tag_name, htmlUrl: data.html_url };
  } catch {
    return null;
  }
}
