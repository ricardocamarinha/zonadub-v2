import { describe, expect, it } from 'vitest';
import { compressedName, estimateMp3Bytes, needsAudioCompression } from './audioCompress';

const MB = 1024 * 1024;

describe('needsAudioCompression', () => {
  it('MP3 leve sobe como está; MP3 pesado comprime', () => {
    expect(needsAudioCompression({ type: 'audio/mpeg', size: 4 * MB, name: 'a.mp3' })).toBe(false);
    expect(needsAudioCompression({ type: 'audio/mpeg', size: 30 * MB, name: 'a.mp3' })).toBe(true);
  });
  it('WAV/FLAC sempre comprimem, mesmo pequenos', () => {
    expect(needsAudioCompression({ type: 'audio/wav', size: 2 * MB, name: 'a.wav' })).toBe(true);
    expect(needsAudioCompression({ type: '', size: 2 * MB, name: 'a.flac' })).toBe(true);
  });
  it('não-áudio nunca comprime aqui', () => {
    expect(needsAudioCompression({ type: 'image/jpeg', size: 30 * MB, name: 'a.jpg' })).toBe(false);
  });
});

describe('estimateMp3Bytes / compressedName', () => {
  it('3 min a 128 kbps ≈ 2,9 MB', () => {
    expect(estimateMp3Bytes(180)).toBe(2_880_000);
  });
  it('troca a extensão pra .mp3', () => {
    expect(compressedName('pedrada.wav')).toBe('pedrada.mp3');
    expect(compressedName('sem-extensao')).toBe('sem-extensao.mp3');
  });
});
