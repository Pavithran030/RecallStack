import { describe, expect, it } from 'vitest';
import { isUuid, uuidv7 } from '../src/id.js';

describe('uuidv7 (S-02)', () => {
  it('generates RFC-valid lowercase UUIDv7 identifiers in non-decreasing timestamp order', async () => {
    const a = uuidv7();
    await new Promise((r) => setTimeout(r, 2));
    const b = uuidv7();

    expect(isUuid(a)).toBe(true);
    expect(isUuid(b)).toBe(true);
    expect(a[14]).toBe('7');
    expect(['8', '9', 'a', 'b']).toContain(a[19]);
    expect(a < b).toBe(true);
  });

  it('rejects malformed UUID strings', () => {
    expect(isUuid('local-1234')).toBe(false);
    expect(isUuid('not-a-uuid')).toBe(false);
  });
});
