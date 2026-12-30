/**
 * Cloud Functions do ZonaDub — tudo que envolve dinheiro (créditos),
 * contadores e notificações roda aqui, nunca no cliente.
 *
 * Deploy: `firebase deploy --only functions` (exige plano Blaze do Firebase,
 * que tem cota gratuita mensal; confira os limites atuais no console).
 */
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';

initializeApp();
const db = getFirestore();

export const CREDITS_PER_AD = 10;
export const FLYER_COST_CREDITS = 10;

async function creditUser(uid: string, amount: number, reason: string, refId: string) {
  const userRef = db.doc(`users/${uid}`);
  const ledgerRef = userRef.collection('creditLedger').doc(refId);
  await db.runTransaction(async (tx) => {
    const ledger = await tx.get(ledgerRef);
    if (ledger.exists) return; // idempotente: mesmo anúncio não credita duas vezes
    tx.set(ledgerRef, { amount, reason, createdAt: FieldValue.serverTimestamp() });
    tx.update(userRef, { credits: FieldValue.increment(amount) });
  });
}

/**
 * Callback SSV (server-side verification) do AdMob.
 * Configure esta URL no bloco de anúncio premiado do AdMob.
 * TODO: validar a assinatura ECDSA com as chaves públicas do Google
 * antes de creditar (passo obrigatório em produção).
 */
export const admobSsvCallback = onRequest(async (req, res) => {
  const uid = String(req.query.custom_data ?? '');
  const transactionId = String(req.query.transaction_id ?? '');
  if (!uid || !transactionId) {
    res.status(400).send('custom_data/transaction_id ausentes');
    return;
  }
  await creditUser(uid, CREDITS_PER_AD, 'ad-reward', `admob-${transactionId}`);
  res.status(200).send('ok');
});

/**
 * Publica flyer debitando créditos de forma atômica.
 * O cliente chama esta função; ele nunca cria o flyer nem mexe no saldo direto.
 */
export const publishFlyer = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Faça login para publicar.');
  const flyer = request.data as Record<string, unknown>;
  if (!flyer?.title || !flyer?.venueId) {
    throw new HttpsError('invalid-argument', 'Flyer incompleto.');
  }
  const userRef = db.doc(`users/${uid}`);
  const flyerRef = db.collection('flyers').doc();
  await db.runTransaction(async (tx) => {
    const user = await tx.get(userRef);
    const credits = (user.data()?.credits as number) ?? 0;
    if (credits < FLYER_COST_CREDITS) {
      throw new HttpsError('failed-precondition', 'Créditos insuficientes. Assista a um anúncio.');
    }
    tx.update(userRef, { credits: FieldValue.increment(-FLYER_COST_CREDITS) });
    tx.set(userRef.collection('creditLedger').doc(`flyer-${flyerRef.id}`), {
      amount: -FLYER_COST_CREDITS,
      reason: 'flyer-publish',
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.set(flyerRef, { ...flyer, authorUid: uid, createdAt: FieldValue.serverTimestamp() });
  });
  return { flyerId: flyerRef.id };
});

/** Notifica o dono do post quando alguém curte/comenta (via FCM). */
export const notifyOnComment = onDocumentCreated(
  'posts/{postId}/comments/{commentId}',
  async (event) => {
    const comment = event.data?.data();
    if (!comment) return;
    const post = await db.doc(`posts/${event.params.postId}`).get();
    const ownerUid = post.data()?.authorUid as string | undefined;
    if (!ownerUid || ownerUid === comment.authorUid) return;

    await db.collection(`users/${ownerUid}/notifications`).add({
      text: 'Comentaram no seu post',
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });

    const tokensSnap = await db.collection(`users/${ownerUid}/fcmTokens`).get();
    const tokens = tokensSnap.docs.map((d) => d.id);
    if (tokens.length) {
      await getMessaging().sendEachForMulticast({
        tokens,
        notification: { title: 'ZonaDub', body: 'Comentaram no seu post' },
      });
    }
  },
);

/**
 * Agrega estatísticas: soma os statsEvents do dia em users/{uid}/statsDaily/{data}
 * e limpa os eventos processados. Roda todo dia de madrugada (America/Sao_Paulo).
 */
export const aggregateStats = onSchedule(
  { schedule: 'every day 03:00', timeZone: 'America/Sao_Paulo' },
  async () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const dayKey = yesterday.toISOString().slice(0, 10);
    const events = await db
      .collection('statsEvents')
      .where('dayKey', '==', dayKey)
      .limit(5000)
      .get();

    const totals = new Map<string, Record<string, number>>();
    for (const doc of events.docs) {
      const { targetUid, type } = doc.data() as { targetUid: string; type: string };
      if (!targetUid || !type) continue;
      const entry = totals.get(targetUid) ?? {};
      entry[type] = (entry[type] ?? 0) + 1;
      totals.set(targetUid, entry);
    }

    const batch = db.batch();
    for (const [uid, entry] of totals) {
      const ref = db.doc(`users/${uid}/statsDaily/${dayKey}`);
      const increments: Record<string, FieldValue> = {};
      for (const [type, count] of Object.entries(entry)) {
        increments[type] = FieldValue.increment(count);
      }
      batch.set(ref, increments, { merge: true });
    }
    events.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  },
);
