import type {
  CreateItemInput,
  RecallItem,
  ReviewQuality,
  SearchResultItem,
  TrackerStats,
  UpdateItemInput,
} from '@recallstack/shared';
import { isNativePlatform } from '../platform/env.js';
import {
  clearNativeBearerToken,
  readNativeBearerToken,
  saveNativeBearerToken,
} from '../platform/keystore.js';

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
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let memoryBearerToken: string | null = null;

function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? '';
  return configured.replace(/\/+$/, '');
}

async function resolveBearerToken(): Promise<string | null> {
  if (!isNativePlatform()) return null;
  if (memoryBearerToken) return memoryBearerToken;
  const { token } = await readNativeBearerToken();
  memoryBearerToken = token;
  return token;
}

export function clearMemoryBearerToken(): void {
  memoryBearerToken = null;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const headers = new Headers(init.headers);

  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = await resolveBearerToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: isNativePlatform() ? 'omit' : 'include',
  });

  const authHeader = res.headers.get('set-auth-token');
  if (authHeader && isNativePlatform()) {
    memoryBearerToken = authHeader;
    await saveNativeBearerToken(authHeader);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const errBody = (await res.json()) as { error?: string; message?: string; code?: string };
      message = errBody.error ?? errBody.message ?? message;
      code = errBody.code;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(message, res.status, code);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const apiClient = {
  async getSession(): Promise<AuthSessionUser | null> {
    try {
      const data = await apiFetch<{ user?: AuthSessionUser } | null>('/api/auth/get-session');
      return data?.user ?? null;
    } catch {
      return null;
    }
  },

  async signInEmail(email: string, password: string): Promise<AuthSessionUser> {
    const data = await apiFetch<{ user: AuthSessionUser; token?: string }>('/api/auth/sign-in/email', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data.token && isNativePlatform()) {
      memoryBearerToken = data.token;
      await saveNativeBearerToken(data.token);
    }
    return data.user;
  },

  async signUpEmail(name: string, email: string, password: string): Promise<AuthSessionUser> {
    const data = await apiFetch<{ user: AuthSessionUser; token?: string }>('/api/auth/sign-up/email', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    if (data.token && isNativePlatform()) {
      memoryBearerToken = data.token;
      await saveNativeBearerToken(data.token);
    }
    return data.user;
  },

  async signOut(): Promise<void> {
    try {
      await apiFetch('/api/auth/sign-out', { method: 'POST', body: '{}' });
    } finally {
      memoryBearerToken = null;
      await clearNativeBearerToken();
    }
  },

  async listItems(limit = 200): Promise<RecallItem[]> {
    const res = await apiFetch<{ items: RecallItem[] }>(`/api/items?limit=${limit}`);
    return res.items;
  },

  async createItem(input: CreateItemInput): Promise<{ item: RecallItem; created: boolean }> {
    return apiFetch<{ item: RecallItem; created: boolean }>('/api/items', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async updateItem(id: string, input: UpdateItemInput): Promise<RecallItem> {
    const res = await apiFetch<{ item: RecallItem }>(`/api/items/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return res.item;
  },

  async deleteItem(id: string): Promise<void> {
    await apiFetch(`/api/items/${id}`, { method: 'DELETE' });
  },

  async getRelated(id: string): Promise<RecallItem[]> {
    const res = await apiFetch<{ items: RecallItem[] }>(`/api/items/${id}/related`);
    return res.items;
  },

  async search(query: string, tag?: string): Promise<{
    items: SearchResultItem[];
    mode: string;
    semanticDegraded: boolean;
  }> {
    const params = new URLSearchParams({ q: query });
    if (tag) params.set('tag', tag);
    return apiFetch(`/api/search?${params.toString()}`);
  },

  async submitReview(id: string, quality: ReviewQuality, idempotencyKey: string): Promise<RecallItem> {
    const res = await apiFetch<{ item: RecallItem }>(`/api/review/${id}`, {
      method: 'POST',
      body: JSON.stringify({ quality, idempotencyKey }),
    });
    return res.item;
  },

  async getTrackerStats(): Promise<TrackerStats> {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const res = await apiFetch<{ stats: TrackerStats }>(
      `/api/tracker/stats?tz=${encodeURIComponent(tz)}`,
    );
    return res.stats;
  },

  async downloadExport(format: 'json' | 'markdown'): Promise<string> {
    const url = `${getApiBaseUrl()}/api/export?format=${format}`;
    const headers = new Headers();
    const token = await resolveBearerToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(url, {
      headers,
      credentials: isNativePlatform() ? 'omit' : 'include',
    });
    if (!res.ok) throw new ApiError('Export failed', res.status);
    return res.text();
  },
};
