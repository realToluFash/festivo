import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  documentName: undefined as { of: (uri: string) => string | null } | undefined,
}));

vi.mock('../../modules/document-name/index.ts', () => ({
  get documentName() {
    return native.documentName;
  },
}));

const { pickedName } = await import('./pickedName.ts');

const picked = {
  uri: 'content://com.android.providers.downloads.documents/document/document%3A48',
  name: 'document:48',
} as Parameters<typeof pickedName>[0];

describe('pickedName', () => {
  beforeEach(() => {
    native.documentName = undefined;
  });

  it('answers the name the provider shows for the document', () => {
    native.documentName = { of: vi.fn(() => 'metadata3.xml') };

    expect(pickedName(picked)).toBe('metadata3.xml');
    expect(native.documentName.of).toHaveBeenCalledWith(picked.uri);
  });

  it('answers the file’s own name where the provider has none', () => {
    native.documentName = { of: () => null };

    expect(pickedName(picked)).toBe('document:48');
  });

  it('answers the file’s own name on iOS and on a build without the module', () => {
    expect(pickedName(picked)).toBe('document:48');
  });

  it('answers the file’s own name when the provider refuses the query', () => {
    native.documentName = {
      of: () => {
        throw new Error('permission revoked');
      },
    };

    expect(pickedName(picked)).toBe('document:48');
  });
});
