import type { OutboxMutation, RecallItem } from '@recallstack/shared';

export interface LocalStore {
  getItems(): Promise<RecallItem[]>;
  saveItems(items: RecallItem[]): Promise<void>;
  upsertItem(item: RecallItem): Promise<void>;
  removeItem(id: string): Promise<void>;
  replaceServerSnapshot(serverItems: RecallItem[]): Promise<void>;
  getOutbox(): Promise<OutboxMutation[]>;
  saveOutbox(mutations: OutboxMutation[]): Promise<void>;
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
  clearAll(): Promise<void>;
}
