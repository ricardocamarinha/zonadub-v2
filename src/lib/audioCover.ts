/**
 * Capa e título embutidos no arquivo da música (o que o player do celular
 * mostra): ID3v2 APIC/TIT2 (MP3) e bloco PICTURE (FLAC). Leitura pura dos
 * primeiros bytes — sem biblioteca, sem baixar o arquivo inteiro de novo.
 */

export interface EmbeddedCover {
  mime: string;
  data: Uint8Array;
}

export interface EmbeddedTags {
  cover: EmbeddedCover | null;
  title: string | null;
}

const text = (bytes: Uint8Array, encoding: string) =>
  new TextDecoder(encoding).decode(bytes).replace(/\0+$/g, '').trim();

function decodeId3Text(bytes: Uint8Array): string {
  if (!bytes.length) return '';
  const enc = bytes[0];
  const body = bytes.subarray(1);
  if (enc === 1) {
    // UTF-16 com BOM
    const le = body[0] === 0xff && body[1] === 0xfe;
    return text(body.subarray(2), le ? 'utf-16le' : 'utf-16be');
  }
  if (enc === 2) return text(body, 'utf-16be');
  if (enc === 3) return text(body, 'utf-8');
  return text(body, 'iso-8859-1');
}

function parseApic(bytes: Uint8Array): EmbeddedCover | null {
  if (bytes.length < 4) return null;
  const enc = bytes[0];
  let i = 1;
  // MIME terminado em \0
  const mimeStart = i;
  while (i < bytes.length && bytes[i] !== 0) i += 1;
  const mime = text(bytes.subarray(mimeStart, i), 'iso-8859-1') || 'image/jpeg';
  i += 1; // \0
  i += 1; // tipo da imagem (3 = capa)
  // Descrição terminada em \0 (ou \0\0 no UTF-16)
  if (enc === 1 || enc === 2) {
    while (i + 1 < bytes.length && !(bytes[i] === 0 && bytes[i + 1] === 0)) i += 2;
    i += 2;
  } else {
    while (i < bytes.length && bytes[i] !== 0) i += 1;
    i += 1;
  }
  if (i >= bytes.length) return null;
  return { mime, data: bytes.subarray(i) };
}

function parseId3(bytes: Uint8Array): EmbeddedTags {
  const empty: EmbeddedTags = { cover: null, title: null };
  if (bytes.length < 10 || text(bytes.subarray(0, 3), 'iso-8859-1') !== 'ID3') return empty;
  const major = bytes[3];
  const tagSize =
    ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
  const end = Math.min(bytes.length, 10 + tagSize);
  let cover: EmbeddedCover | null = null;
  let title: string | null = null;
  let i = 10;
  while (i + 10 <= end) {
    const id = text(bytes.subarray(i, i + 4), 'iso-8859-1');
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const size =
      major >= 4
        ? ((bytes[i + 4] & 0x7f) << 21) |
          ((bytes[i + 5] & 0x7f) << 14) |
          ((bytes[i + 6] & 0x7f) << 7) |
          (bytes[i + 7] & 0x7f)
        : (bytes[i + 4] << 24) | (bytes[i + 5] << 16) | (bytes[i + 6] << 8) | bytes[i + 7];
    const body = bytes.subarray(i + 10, Math.min(end, i + 10 + size));
    if (id === 'APIC' && !cover) cover = parseApic(body);
    if (id === 'TIT2' && !title) title = decodeId3Text(body) || null;
    if (cover && title) break;
    i += 10 + size;
  }
  return { cover, title };
}

function parseFlac(bytes: Uint8Array): EmbeddedTags {
  const empty: EmbeddedTags = { cover: null, title: null };
  if (bytes.length < 4 || text(bytes.subarray(0, 4), 'iso-8859-1') !== 'fLaC') return empty;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let i = 4;
  while (i + 4 <= bytes.length) {
    const last = (bytes[i] & 0x80) !== 0;
    const type = bytes[i] & 0x7f;
    const size = (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
    const bodyStart = i + 4;
    if (type === 6 && bodyStart + size <= bytes.length) {
      // PICTURE: tipo(4) mimeLen(4) mime descLen(4) desc w/h/depth/colors(16) dataLen(4) data
      let p = bodyStart + 4;
      const mimeLen = view.getUint32(p);
      p += 4;
      const mime = text(bytes.subarray(p, p + mimeLen), 'iso-8859-1') || 'image/jpeg';
      p += mimeLen;
      const descLen = view.getUint32(p);
      p += 4 + descLen + 16;
      const dataLen = view.getUint32(p);
      p += 4;
      if (p + dataLen <= bytes.length) {
        return { cover: { mime, data: bytes.subarray(p, p + dataLen) }, title: null };
      }
      return empty;
    }
    i = bodyStart + size;
    if (last) break;
  }
  return empty;
}

/** Lê capa/título embutidos dos bytes iniciais do arquivo. */
export function parseEmbeddedTags(bytes: Uint8Array): EmbeddedTags {
  try {
    const id3 = parseId3(bytes);
    if (id3.cover || id3.title) return id3;
    return parseFlac(bytes);
  } catch {
    return { cover: null, title: null };
  }
}

/** Capa embutida como File de imagem, pronta pra preview e upload. */
export async function embeddedCoverFile(file: File): Promise<{ cover: File | null; title: string | null }> {
  try {
    // Capa mora no começo do arquivo; 4 MB cobrem qualquer tag razoável.
    const head = new Uint8Array(await file.slice(0, 4 * 1024 * 1024).arrayBuffer());
    const { cover, title } = parseEmbeddedTags(head);
    if (!cover || cover.data.length === 0) return { cover: null, title };
    const ext = cover.mime.includes('png') ? 'png' : cover.mime.includes('webp') ? 'webp' : 'jpg';
    return {
      cover: new File([cover.data as BlobPart], `capa-${file.name.replace(/\.\w+$/, '')}.${ext}`, {
        type: cover.mime,
      }),
      title,
    };
  } catch {
    return { cover: null, title: null };
  }
}
