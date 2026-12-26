import { describe, expect, it } from 'vitest';
import { authorName } from '@/features/discussions/lib/discussions';

const labels = { anonymous: 'Anonymous', deleted: 'Deleted', member: 'Member', you: 'you' };

describe('authorName', () => {
  it('shows the email when the API sends one', () => {
    expect(authorName({ email: 'a@example.com', anonymous: false, deleted: false }, false, labels)).toBe('a@example.com');
  });

  it('shows a neutral label when the email is withheld from a signed-out reader', () => {
    expect(authorName({ email: null, anonymous: false, deleted: false }, false, labels)).toBe('Member');
  });

  it('keeps anonymous and deleted authors apart from withheld ones', () => {
    expect(authorName({ email: null, anonymous: true, deleted: false }, true, labels)).toBe('Anonymous (you)');
    expect(authorName({ email: null, anonymous: false, deleted: true }, false, labels)).toBe('Deleted');
  });
});
