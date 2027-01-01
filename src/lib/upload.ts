import { isFirebaseConfigured } from '../services/firebase/env';
import { compressAudioFile, needsAudioCompression } from './audioCompress';
import { compressImage } from './image';

export type UploadFolder = 'photos' | 'videos' | 'tunes' | 'flyers' | 'profile';

/** Progresso real, 0–100, com a etapa atual (comprimindo ou enviando). */
export type UploadProgress = (percent: number, stage?: 'compress' | 'upload') => void;

const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim();
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim();

/** Cloudinary só entra no modo real (Firebase ligado) e com as 2 variáveis. */
export const isCloudinaryConfigured = Boolean(
  isFirebaseConfigured && cloudName && uploadPreset,
);

/**
 * Limites claros por tipo. Música aceita arquivo bem mais pesado (100 MB)
 * porque comprime no aparelho pra MP3 128 kbps antes de subir; foto/vídeo
 * gigantes pesam o site e a cota. Acima do limite, nem começa.
 */
export const UPLOAD_LIMITS_MB = { image: 10, audio: 100, video: 50 } as const;

export function uploadLimitError(file: File): string | null {
  const kind = file.type.startsWith('image/')
    ? 'image'
    : file.type.startsWith('audio/')
      ? 'audio'
      : file.type.startsWith('video/')
        ? 'video'
        : null;
  if (!kind) return null;
  const limitMb = UPLOAD_LIMITS_MB[kind];
  if (file.size <= limitMb * 1024 * 1024) return null;
  const label = kind === 'image' ? 'Foto' : kind === 'audio' ? 'Música' : 'Vídeo';
  return kind === 'audio'
    ? `Música muito grande: o máximo é ${limitMb} MB (a gente comprime antes de enviar).`
    : `${label} muito grande: o máximo é ${limitMb} MB. Tenta um arquivo menor.`;
}

/** No Cloudinary, áudio sobe como "video"; o resto segue o tipo do arquivo. */
export function cloudinaryResourceType(file: File): 'image' | 'video' | 'raw' {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/') || file.type.startsWith('audio/')) return 'video';
  return 'raw';
}

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler o arquivo'));
    reader.readAsDataURL(file);
  });
}

/**
 * Upload unsigned pro Cloudinary (plano gratuito, sem cartão — o Firebase
 * Storage passou a exigir o plano Blaze). Via XHR para ter o progresso
 * real do envio (fetch não expõe upload progress). Devolve a secure_url.
 */
function uploadToCloudinary(
  uid: string,
  folder: UploadFolder,
  file: File,
  onProgress?: UploadProgress,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    form.append('upload_preset', uploadPreset as string);
    form.append('folder', `zonadub/${uid}/${folder}`);
    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      `https://api.cloudinary.com/v1_1/${cloudName}/${cloudinaryResourceType(file)}/upload`,
    );
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      let data: { secure_url?: string } | null = null;
      try {
        data = JSON.parse(xhr.responseText) as { secure_url?: string };
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.secure_url) {
        onProgress?.(100);
        resolve(data.secure_url);
      } else {
        reject(new Error('Não consegui enviar o arquivo. Tenta de novo.'));
      }
    };
    xhr.onerror = () =>
      reject(new Error('Não consegui enviar o arquivo. Confere a conexão e tenta de novo.'));
    xhr.onabort = () => reject(new Error('Envio cancelado.'));
    onProgress?.(0);
    xhr.send(form);
  });
}

/**
 * Envio real de mídia, na ordem: Cloudinary (se configurado) → Firebase
 * Storage (fallback, se um dia o Blaze for ativado). Imagem comprime antes
 * se pedido. Sem modo real/usuário, devolve null e quem chamou decide o
 * comportamento local (data URL ou URL de objeto, como sempre foi).
 */
/**
 * Prepara o arquivo antes de subir: imagem comprime se pedido; música
 * pesada vira MP3 128 kbps no aparelho (progresso na etapa 'compress').
 * Falha na compressão devolve o original — entrega segue leve no Cloudinary.
 */
async function prepareFile(
  file: File,
  compress: boolean,
  onProgress?: UploadProgress,
): Promise<File> {
  if (needsAudioCompression(file)) {
    onProgress?.(0, 'compress');
    const light = await compressAudioFile(file, (percent) => onProgress?.(percent, 'compress'));
    onProgress?.(0, 'upload');
    return light;
  }
  return compress ? compressImage(file) : file;
}

async function uploadReal(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress: boolean,
  onProgress?: UploadProgress,
): Promise<{ url: string | null; file: File }> {
  const limitError = uploadLimitError(file);
  if (limitError) throw new Error(limitError);
  const finalFile = await prepareFile(file, compress, onProgress);
  if (!isFirebaseConfigured || !uid) {
    // Sem modo real: quem chamou usa o arquivo já leve localmente.
    return { url: null, file: finalFile };
  }
  const uploadProgress: UploadProgress = (percent) => onProgress?.(percent, 'upload');
  const url = isCloudinaryConfigured
    ? await uploadToCloudinary(uid, folder, finalFile, uploadProgress)
    : await (await import('../services/firebase/storage')).uploadUserFile(
        uid,
        folder,
        finalFile,
        uploadProgress,
      );
  return { url, file: finalFile };
}

/** Sem usuário logado: data URL local (persiste no aparelho). */
export async function uploadOrDataUrl(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress = false,
  onProgress?: UploadProgress,
): Promise<string> {
  const { url, file: finalFile } = await uploadReal(uid, folder, file, compress, onProgress);
  if (url) return url;
  onProgress?.(100, 'upload');
  return readAsDataUrl(finalFile);
}

/** Sem usuário logado: URL local do arquivo (some ao recarregar). */
export async function uploadMedia(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress = false,
  onProgress?: UploadProgress,
): Promise<string> {
  const { url, file: finalFile } = await uploadReal(uid, folder, file, compress, onProgress);
  if (url) return url;
  onProgress?.(100, 'upload');
  return URL.createObjectURL(finalFile);
}
