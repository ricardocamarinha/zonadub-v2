import { describe, expect, it } from 'vitest';
import { cloudinaryResourceType, uploadLimitError } from './upload';

const file = (type: string) => new File(['x'], 'arquivo', { type });

describe('cloudinaryResourceType', () => {
  it('imagem vai como image', () => {
    expect(cloudinaryResourceType(file('image/jpeg'))).toBe('image');
  });
  it('vídeo e áudio vão como video (áudio no Cloudinary é video)', () => {
    expect(cloudinaryResourceType(file('video/mp4'))).toBe('video');
    expect(cloudinaryResourceType(file('audio/mpeg'))).toBe('video');
  });
  it('outros tipos vão como raw', () => {
    expect(cloudinaryResourceType(file('application/pdf'))).toBe('raw');
  });
});

describe('uploadLimitError', () => {
  const sized = (type: string, mb: number) =>
    new File([new Uint8Array(mb * 1024 * 1024)], 'arquivo', { type });
  it('música pesada é aceita (comprime no aparelho); acima de 100 MB recusa', () => {
    expect(uploadLimitError(sized('audio/mpeg', 60))).toBeNull();
    expect(uploadLimitError(sized('audio/wav', 101))).toContain('100 MB');
  });
  it('foto acima de 10 MB e vídeo acima de 50 MB são recusados', () => {
    expect(uploadLimitError(sized('image/jpeg', 11))).toContain('10 MB');
    expect(uploadLimitError(sized('video/mp4', 51))).toContain('50 MB');
  });
});
