import { Capacitor } from '@capacitor/core';

/**
 * Anúncios premiados que geram créditos (monetização do ZonaDub):
 * assistir a 1 anúncio = +10 créditos; publicar 1 flyer = 10 créditos.
 *
 * IMPORTANTE: o crédito NUNCA é dado pelo cliente. O fluxo real é:
 * 1) app exibe o anúncio premiado (AdMob no Android, AdSense H5 na web);
 * 2) a rede de anúncios chama a Cloud Function `admobSsvCallback`
 *    (verificação servidor-a-servidor) ou o app chama `claimAdReward`
 *    com a prova da recompensa;
 * 3) a função credita +10 no Firestore e registra no creditLedger.
 *
 * Sem IDs configurados (.env), roda o anúncio SIMULADO do modo demo.
 */

export const CREDITS_PER_AD = 10;
export const FLYER_COST_CREDITS = 10;

export function isAdsConfigured(): boolean {
  const env = import.meta.env;
  return Capacitor.isNativePlatform()
    ? Boolean(env.VITE_ADMOB_REWARDED_ANDROID)
    : Boolean(env.VITE_ADSENSE_REWARDED_WEB);
}

/**
 * Exibe o anúncio premiado. Resolve `true` se a recompensa foi conquistada.
 * A integração nativa usa o plugin @capacitor-community/admob (instalar e
 * configurar o App ID no AndroidManifest — passo a passo no README).
 * Aqui fica a interface pronta; no demo, quem chama mostra a tela simulada.
 */
export async function showRewardedAd(): Promise<boolean> {
  if (!isAdsConfigured()) return false; // chamador cai para o anúncio simulado (demo)
  // TODO(integração): chamar o plugin AdMob (Android) ou o AdSense H5 (web)
  // e só retornar true no evento de recompensa. A confirmação de verdade
  // acontece no servidor (Cloud Functions), nunca aqui.
  return false;
}
