const admin = require('firebase-admin');
const {onDocumentCreated} = require('firebase-functions/v2/firestore');
const logger = require('firebase-functions/logger');

admin.initializeApp();

const db = admin.firestore();
const messaging = admin.messaging();

exports.sendAlertPush = onDocumentCreated('alerts/{alertId}', async event => {
  const snapshot = event.data;
  if (!snapshot) {
    return;
  }

  const alert = snapshot.data();
  const alertRef = snapshot.ref;

  if (!alert || !alert.recipientUserId) {
    logger.warn('Alert missing recipientUserId', {alertId: event.params.alertId});
    await alertRef.set(
      {
        pushStatus: 'invalid_alert',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      {merge: true},
    );
    return;
  }

  if (alert.pushStatus && alert.pushStatus !== 'queued') {
    logger.info('Skipping alert because pushStatus is not queued', {
      alertId: event.params.alertId,
      pushStatus: alert.pushStatus,
    });
    return;
  }

  const recipientRef = db.collection('users').doc(alert.recipientUserId);
  const recipientSnap = await recipientRef.get();
  if (!recipientSnap.exists) {
    await alertRef.set(
      {
        pushStatus: 'recipient_missing',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      {merge: true},
    );
    return;
  }

  const recipient = recipientSnap.data() || {};
  const notificationsEnabled = Boolean(recipient.notificationsEnabled);
  const tokens = Array.isArray(recipient.fcmTokens)
    ? recipient.fcmTokens.filter(token => typeof token === 'string' && token.length > 0)
    : [];

  if (!notificationsEnabled) {
    await alertRef.set(
      {
        pushStatus: 'notifications_disabled',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      {merge: true},
    );
    return;
  }

  if (tokens.length === 0) {
    await alertRef.set(
      {
        pushStatus: 'no_token',
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      {merge: true},
    );
    return;
  }

  const title = 'Your car may be blocking someone';
  const body = `${alert.senderName || 'Another driver'} says: ${alert.message || 'Please move your car.'}`;

  const response = await messaging.sendEachForMulticast({
    tokens,
    notification: {
      title,
      body,
    },
    data: {
      alertId: event.params.alertId,
      targetPlate: String(alert.targetPlate || ''),
      location: String(alert.location || ''),
      message: String(alert.message || ''),
      senderName: String(alert.senderName || ''),
      recipientUserId: String(alert.recipientUserId || ''),
    },
    android: {
      priority: 'high',
      notification: {
        channelId: 'alerts',
        priority: 'high',
        defaultSound: true,
      },
    },
  });

  const invalidTokens = [];
  response.responses.forEach((result, index) => {
    if (!result.success && result.error) {
      const code = result.error.code || '';
      if (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token')) {
        invalidTokens.push(tokens[index]);
      }
    }
  });

  if (invalidTokens.length > 0) {
    await recipientRef.set(
      {
        fcmTokens: admin.firestore.FieldValue.arrayRemove(...invalidTokens),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      {merge: true},
    );
  }

  const successCount = response.responses.filter(result => result.success).length;
  const failureCount = response.responses.length - successCount;

  await alertRef.set(
    {
      pushStatus: successCount > 0 ? 'sent' : 'failed',
      pushSuccessCount: successCount,
      pushFailureCount: failureCount,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    {merge: true},
  );

  logger.info('Processed alert push', {
    alertId: event.params.alertId,
    successCount,
    failureCount,
  });
});
