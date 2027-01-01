/**
 * Música pesada não trava mais o envio: antes de subir, o aparelho
 * decodifica e reencoda pra MP3 128 kbps (mesma qualidade da entrega leve
 * do Cloudinary), em pedaços com respiro pra interface não congelar.
 * O encoder (lamejs) só baixa quando precisa comprimir de verdade.
 * Se qualquer etapa falhar, devolve o arquivo original — o envio segue e
 * a entrega continua leve pela transformação do Cloudinary.
 */

export const COMPRESSED_KBPS = 128;
const TARGET_SAMPLE_RATE = 44100;
/** Acima disso, mesmo MP3 vale reencodar; abaixo, sobe como está. */
export const COMPRESS_ABOVE_MB = 8;
/** Formatos sem compressão/lossless: sempre vale reencodar. */
const HEAVY_TYPES = /audio\/(wav|x-wav|wave|flac|x-flac|aiff|x-aiff|pcm)/i;
const HEAVY_EXT = /\.(wav|flac|aiff?|pcm)$/i;

export function needsAudioCompression(file: { type: string; size: number; name: string }): boolean {
  if (!file.type.startsWith('audio/') && !HEAVY_EXT.test(file.name)) return false;
  if (HEAVY_TYPES.test(file.type) || HEAVY_EXT.test(file.name)) return true;
  return file.size > COMPRESS_ABOVE_MB * 1024 * 1024;
}

/** Tamanho estimado do MP3 final, pra decidir se vale trocar o original. */
export function estimateMp3Bytes(durationSec: number, kbps = COMPRESSED_KBPS): number {
  return Math.round((durationSec * kbps * 1000) / 8);
}

export function compressedName(name: string): string {
  return `${name.replace(/\.\w+$/, '') || 'musica'}.mp3`;
}

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function floatToInt16(samples: Float32Array, from: number, to: number): Int16Array {
  const out = new Int16Array(to - from);
  for (let i = from; i < to; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i - from] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/**
 * Comprime se precisar; devolve o arquivo final (MP3 leve ou o original).
 * onProgress: 0–100 da compressão. Nunca lança: falha = original.
 */
export async function compressAudioFile(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<File> {
  if (!needsAudioCompression(file)) return file;
  try {
    onProgress?.(2);
    const raw = await file.arrayBuffer();
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return file;
    const ctx = new AudioCtx();
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(raw);
    } finally {
      void ctx.close().catch(() => undefined);
    }
    // Se o MP3 estimado não fica menor que o original, não vale o esforço.
    if (estimateMp3Bytes(decoded.duration) >= file.size * 0.95) return file;

    // Reamostra pra 44,1 kHz e no máximo estéreo, fora da thread de pintura.
    const channels = Math.min(2, decoded.numberOfChannels);
    const frames = Math.ceil(decoded.duration * TARGET_SAMPLE_RATE);
    const offline = new OfflineAudioContext(channels, frames, TARGET_SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const rendered = await offline.startRendering();
    const left = rendered.getChannelData(0);
    const right = channels > 1 ? rendered.getChannelData(1) : null;

    const { Mp3Encoder } = await import('@breezystack/lamejs');
    const encoder = new Mp3Encoder(channels, TARGET_SAMPLE_RATE, COMPRESSED_KBPS);
    const parts: Uint8Array[] = [];
    const CHUNK = 1152 * 64; // ~1,7s de áudio por pedaço
    for (let offset = 0; offset < rendered.length; offset += CHUNK) {
      const end = Math.min(rendered.length, offset + CHUNK);
      const encoded = right
        ? encoder.encodeBuffer(floatToInt16(left, offset, end), floatToInt16(right, offset, end))
        : encoder.encodeBuffer(floatToInt16(left, offset, end));
      if (encoded.length) parts.push(encoded);
      onProgress?.(Math.min(99, Math.round((end / rendered.length) * 100)));
      await yieldToUi(); // celular continua responsivo durante a compressão
    }
    const tail = encoder.flush();
    if (tail.length) parts.push(tail);
    onProgress?.(100);

    const blob = new Blob(parts as BlobPart[], { type: 'audio/mpeg' });
    if (blob.size === 0 || blob.size >= file.size) return file;
    return new File([blob], compressedName(file.name), { type: 'audio/mpeg' });
  } catch {
    return file; // compressão falhou: original sobe e a entrega segue leve
  }
}
