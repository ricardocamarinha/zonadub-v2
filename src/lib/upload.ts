import { isFirebaseConfigured } from '../services/firebase/env';
import { compressImage } from './image';

export type UploadFolder = 'photos' | 'videos' | 'tunes' | 'flyers' | 'profile';

const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim();
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim();

/** Cloudinary só entra no modo real (Firebase ligado) e com as 2 variáveis. */
export const isCloudinaryConfigured = Boolean(
  isFirebaseConfigured && cloudName && uploadPreset,
);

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
 * Storage passou a exigir o plano Blaze). Devolve a secure_url pública.
 * Qualquer falha vira erro curto em português, que quem chamou mostra
 * como toast, igual ao comportamento anterior.
 */
async function uploadToCloudinary(
  uid: string,
  folder: UploadFolder,
  file: File,
): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  form.append('upload_preset', uploadPreset as string);
  form.append('folder', `zonadub/${uid}/${folder}`);
  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/${cloudinaryResourceType(file)}/upload`,
      { method: 'POST', body: form },
    );
  } catch {
    throw new Error('Não consegui enviar o arquivo. Confere a conexão e tenta de novo.');
  }
  const data = (await response.json().catch(() => null)) as {
    secure_url?: string;
  } | null;
  if (!response.ok || !data?.secure_url) {
    throw new Error('Não consegui enviar o arquivo. Tenta de novo.');
  }
  return data.secure_url;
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
): Promise<string | null> {
  if (!isFirebaseConfigured || !uid) return null;
  const finalFile = compress ? await compressImage(file) : file;
  if (isCloudinaryConfigured) return uploadToCloudinary(uid, folder, finalFile);
  const storage = await import('../services/firebase/storage');
  return storage.uploadUserFile(uid, folder, finalFile);
}

/** Modo demo/sem usuário: data URL local (persiste no aparelho). */
export async function uploadOrDataUrl(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress = false,
): Promise<string> {
  return (await uploadReal(uid, folder, file, compress)) ?? readAsDataUrl(file);
}

/** Modo demo/sem usuário: URL local do arquivo (some ao recarregar). */
export async function uploadMedia(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress = false,
): Promise<string> {
  return (await uploadReal(uid, folder, file, compress)) ?? URL.createObjectURL(file);
}
