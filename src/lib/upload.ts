import { isFirebaseConfigured } from '../services/firebase/env';
import { compressImage } from './image';

export type UploadFolder = 'photos' | 'videos' | 'tunes' | 'flyers' | 'profile';

/** Progresso real do envio, 0–100. */
export type UploadProgress = (percent: number) => void;

const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim();
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim();

/** Cloudinary só entra no modo real (Firebase ligado) e com as 2 variáveis. */
export const isCloudinaryConfigured = Boolean(
  isFirebaseConfigured && cloudName && uploadPreset,
);

/**
 * Limites claros por tipo: música/foto/vídeo gigantes pesam o site, a
 * cota gratuita e o celular de quem ouve. Acima do limite, o envio nem
 * começa e a mensagem diz o tamanho máximo.
 */
export const UPLOAD_LIMITS_MB = { image: 10, audio: 20, video: 50 } as const;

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
  return `${label} muito grande: o máximo é ${limitMb} MB. Tenta um arquivo menor.`;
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
async function uploadReal(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress: boolean,
  onProgress?: UploadProgress,
): Promise<string | null> {
  const limitError = uploadLimitError(file);
  if (limitError) throw new Error(limitError);
  if (!isFirebaseConfigured || !uid) return null;
  const finalFile = compress ? await compressImage(file) : file;
  if (isCloudinaryConfigured) return uploadToCloudinary(uid, folder, finalFile, onProgress);
  const storage = await import('../services/firebase/storage');
  return storage.uploadUserFile(uid, folder, finalFile, onProgress);
}

/** Sem usuário logado: data URL local (persiste no aparelho). */
export async function uploadOrDataUrl(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress = false,
  onProgress?: UploadProgress,
): Promise<string> {
  const uploaded = await uploadReal(uid, folder, file, compress, onProgress);
  if (uploaded) return uploaded;
  onProgress?.(100);
  return readAsDataUrl(file);
}

/** Sem usuário logado: URL local do arquivo (some ao recarregar). */
export async function uploadMedia(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress = false,
  onProgress?: UploadProgress,
): Promise<string> {
  const uploaded = await uploadReal(uid, folder, file, compress, onProgress);
  if (uploaded) return uploaded;
  onProgress?.(100);
  return URL.createObjectURL(file);
}
