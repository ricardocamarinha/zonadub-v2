import { describe, expect, it } from 'vitest';
import { cloudinaryResourceType } from './upload';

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
