import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './config';

/**
 * Upload para o Firebase Storage em users/{uid}/...
 * Fotos devem ser comprimidas no aparelho antes (canvas) para economizar
 * banda e cota; vídeos/áudios sobem como estão, com progresso.
 */
export async function uploadUserFile(
  uid: string,
  folder: 'photos' | 'videos' | 'tunes' | 'flyers' | 'profile',
  file: File,
  onProgress?: (percent: number) => void,
): Promise<string> {
  if (!storage) {
    // Modo demo: usa URL local do arquivo (some ao recarregar).
    return URL.createObjectURL(file);
  }
  const path = `users/${uid}/${folder}/${Date.now()}-${file.name}`;
  const task = uploadBytesResumable(ref(storage, path), file);
  await new Promise<void>((resolve, reject) => {
    task.on(
      'state_changed',
      (snap) => onProgress?.(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
      reject,
      () => resolve(),
    );
  });
  return getDownloadURL(task.snapshot.ref);
}

/** Comprime imagem no navegador (máx. 1280px, JPEG 0.82) antes do upload. */
export async function compressImage(file: File, maxSize = 1280): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 400_000) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.82),
  );
  return blob
    ? new File([blob], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' })
    : file;
}
