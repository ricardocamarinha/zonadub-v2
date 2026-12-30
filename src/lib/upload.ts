import { isFirebaseConfigured } from '../services/firebase/env';

export type UploadFolder = 'photos' | 'videos' | 'tunes' | 'flyers' | 'profile';

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler o arquivo'));
    reader.readAsDataURL(file);
  });
}

/**
 * Com Firebase configurado e usuário logado, sobe o arquivo pro Storage
 * (comprimindo imagem se pedido) e devolve a URL pública. Sem Firebase
 * (modo demo) ou sem usuário, devolve data URL local, como sempre foi.
 * O SDK do Firebase só baixa no import dinâmico, quando há upload real.
 */
export async function uploadOrDataUrl(
  uid: string | null | undefined,
  folder: UploadFolder,
  file: File,
  compress = false,
): Promise<string> {
  if (isFirebaseConfigured && uid) {
    const storage = await import('../services/firebase/storage');
    const finalFile = compress ? await storage.compressImage(file) : file;
    return storage.uploadUserFile(uid, folder, finalFile);
  }
  return readAsDataUrl(file);
}
