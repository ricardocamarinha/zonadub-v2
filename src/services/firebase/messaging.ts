import { Capacitor } from '@capacitor/core';
import { app, vapidKey } from './config';

/**
 * Push (FCM):
 * - Android (Capacitor): plugin @capacitor/push-notifications + google-services.json.
 * - Web: Firebase Cloud Messaging com service worker e chave VAPID.
 * O token deve ser salvo em users/{uid}/fcmTokens para as Cloud Functions enviarem.
 */
export async function registerPushToken(): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    const { PushNotifications } = await import('@capacitor/push-notifications');
    const permission = await PushNotifications.requestPermissions();
    if (permission.receive !== 'granted') return null;
    await PushNotifications.register();
    return new Promise((resolve) => {
      void PushNotifications.addListener('registration', (token) => resolve(token.value));
      void PushNotifications.addListener('registrationError', () => resolve(null));
    });
  }

  if (!app || !vapidKey || !('serviceWorker' in navigator) || !('Notification' in window)) {
    return null;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return null;
  const { getMessaging, getToken } = await import('firebase/messaging');
  const registration = await navigator.serviceWorker.ready;
  return getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: registration });
}
