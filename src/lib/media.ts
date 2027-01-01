/**
 * Entrega leve de mídia do Cloudinary: a URL gravada no Firestore continua
 * sendo a original; só na hora de exibir/tocar inserimos a transformação
 * (f_auto/q_auto, largura máxima ou bitrate de áudio) depois de `/upload/`.
 * URL de outra origem (data URL, Firebase Storage, Google) passa intacta —
 * nada quebra para mídia antiga ou externa.
 */

const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/(?:image|video|raw)\/upload\/)(.+)$/;

function withTransform(url: string | undefined, transform: string): string | undefined {
  if (!url) return url;
  const match = CLOUDINARY_UPLOAD.exec(url);
  if (!match) return url;
  const [, prefix, rest] = match;
  // Já transformada (ex.: URL salva com f_auto): não empilha de novo.
  if (
    /^(?:[a-z]{1,3}_[^,/]+,)*[a-z]{1,3}_[^,/]+\//.test(rest) &&
    (rest.includes('f_auto') || rest.includes('f_mp3') || rest.includes('br_'))
  ) {
    return url;
  }
  // Versão (v1234567890/) fica depois da transformação, como o Cloudinary espera.
  return `${prefix}${transform}/${rest}`;
}

/** Imagem leve: formato/qualidade automáticos e largura máxima do uso. */
export function lightImageUrl(url: string | undefined, width = 800): string | undefined {
  return withTransform(url, `f_auto,q_auto,w_${width},c_limit`);
}

/**
 * Áudio leve: entrega em MP3 a 128 kbps (WAV/FLAC/MP3 320 viram arquivo
 * bem menor, sem diferença prática no celular). Quem toca deve cair para
 * a URL original se a transformada falhar (ex.: transformação restrita).
 */
export function lightAudioUrl(url: string | undefined): string | undefined {
  return withTransform(url, 'f_mp3,br_128k');
}

/** Vídeo leve: formato/qualidade automáticos, largura máxima de celular. */
export function lightVideoUrl(url: string | undefined, width = 720): string | undefined {
  return withTransform(url, `f_auto,q_auto,w_${width},c_limit`);
}
