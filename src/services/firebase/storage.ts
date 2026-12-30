import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { storage } from './config';

/**
 * Upload para o Firebase Storage em users/{uid}/... (fallback: o caminho
 * principal de mídia é o Cloudinary, ver src/lib/upload.ts).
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

export { compressImage } from '../../lib/image';
