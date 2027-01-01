import { describe, expect, it } from 'vitest';
import { lightAudioUrl, lightImageUrl, lightVideoUrl } from './media';

const img = 'https://res.cloudinary.com/demo/image/upload/v123/zonadub/u1/photos/foto.jpg';
const audio = 'https://res.cloudinary.com/demo/video/upload/v123/zonadub/u1/tunes/musica.wav';

describe('mídia leve do Cloudinary', () => {
  it('imagem ganha f_auto/q_auto e largura máxima', () => {
    expect(lightImageUrl(img, 400)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_400,c_limit/v123/zonadub/u1/photos/foto.jpg',
    );
  });

  it('áudio é entregue em MP3 128 kbps', () => {
    expect(lightAudioUrl(audio)).toBe(
      'https://res.cloudinary.com/demo/video/upload/f_mp3,br_128k/v123/zonadub/u1/tunes/musica.wav',
    );
  });

  it('vídeo ganha f_auto/q_auto e largura máxima', () => {
    expect(lightVideoUrl(audio.replace('musica.wav', 'clipe.mp4'))).toContain(
      '/upload/f_auto,q_auto,w_720,c_limit/',
    );
  });

  it('URL fora do Cloudinary passa intacta', () => {
    expect(lightImageUrl('data:image/png;base64,abc')).toBe('data:image/png;base64,abc');
    expect(lightAudioUrl('https://firebasestorage.googleapis.com/v0/b/x/o/y')).toBe(
      'https://firebasestorage.googleapis.com/v0/b/x/o/y',
    );
    expect(lightImageUrl(undefined)).toBeUndefined();
  });

  it('não empilha transformação em URL já transformada', () => {
    const already =
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800,c_limit/v1/foto.jpg';
    expect(lightImageUrl(already)).toBe(already);
  });
});
