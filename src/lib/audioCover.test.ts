import { describe, expect, it } from 'vitest';
import { parseEmbeddedTags } from './audioCover';

const ascii = (s: string) => new TextEncoder().encode(s);

function frame(id: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(10 + body.length);
  out.set(ascii(id), 0);
  // ID3v2.3: tamanho comum de 32 bits
  out[4] = (body.length >> 24) & 0xff;
  out[5] = (body.length >> 16) & 0xff;
  out[6] = (body.length >> 8) & 0xff;
  out[7] = body.length & 0xff;
  out.set(body, 10);
  return out;
}

function id3File(frames: Uint8Array[]): Uint8Array {
  const body = frames.reduce((acc, f) => acc + f.length, 0);
  const out = new Uint8Array(10 + body);
  out.set(ascii('ID3'), 0);
  out[3] = 3; // v2.3
  out[6] = (body >> 21) & 0x7f;
  out[7] = (body >> 14) & 0x7f;
  out[8] = (body >> 7) & 0x7f;
  out[9] = body & 0x7f;
  let i = 10;
  for (const f of frames) {
    out.set(f, i);
    i += f.length;
  }
  return out;
}

describe('parseEmbeddedTags (ID3)', () => {
  it('extrai capa APIC e título TIT2', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
    const apicBody = new Uint8Array([
      3, // UTF-8
      ...ascii('image/jpeg'),
      0,
      3, // capa frontal
      0, // descrição vazia
      ...jpeg,
    ]);
    const tit2Body = new Uint8Array([3, ...ascii('Pedrada Dub')]);
    const tags = parseEmbeddedTags(id3File([frame('TIT2', tit2Body), frame('APIC', apicBody)]));
    expect(tags.title).toBe('Pedrada Dub');
    expect(tags.cover?.mime).toBe('image/jpeg');
    expect([...(tags.cover?.data ?? [])]).toEqual([...jpeg]);
  });

  it('sem tag: capa e título nulos', () => {
    expect(parseEmbeddedTags(ascii('nada aqui'))).toEqual({ cover: null, title: null });
  });
});

describe('parseEmbeddedTags (FLAC)', () => {
  it('extrai capa do bloco PICTURE', () => {
    const mime = ascii('image/png');
    const img = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const body = new Uint8Array(4 + 4 + mime.length + 4 + 16 + 4 + img.length);
    const view = new DataView(body.buffer);
    view.setUint32(0, 3); // capa frontal
    view.setUint32(4, mime.length);
    body.set(mime, 8);
    const p = 8 + mime.length;
    view.setUint32(p, 0); // descrição vazia
    view.setUint32(p + 4 + 16, img.length);
    body.set(img, p + 4 + 16 + 4);
    const out = new Uint8Array(4 + 4 + body.length);
    out.set(ascii('fLaC'), 0);
    out[4] = 0x80 | 6; // último bloco, tipo PICTURE
    out[5] = (body.length >> 16) & 0xff;
    out[6] = (body.length >> 8) & 0xff;
    out[7] = body.length & 0xff;
    out.set(body, 8);
    const tags = parseEmbeddedTags(out);
    expect(tags.cover?.mime).toBe('image/png');
    expect([...(tags.cover?.data ?? [])]).toEqual([...img]);
  });
});
