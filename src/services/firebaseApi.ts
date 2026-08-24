import type {FirebaseFirestoreTypes} from '@react-native-firebase/firestore';
import {auth, firestore} from './firebase';
import {
  AlertFeedItem,
  AlertResult,
  ProfileForm,
  SignupForm,
  UserProfile,
  Vehicle,
  VehicleForm,
} from '../types/models';

const usersCollection = firestore().collection('users');
const vehiclesCollection = firestore().collection('vehicles');
const alertsCollection = firestore().collection('alerts');
const attemptsCollection = firestore().collection('alertAttempts');

function normalizePlate(plate: string) {
  return plate.trim().toUpperCase();
}

function getCurrentUserOrThrow() {
  const user = auth().currentUser;
  if (!user) {
    throw new Error('You must be logged in.');
  }
  return user;
}

function mapUser(uid: string, email: string | null, data: FirebaseFirestoreTypes.DocumentData): UserProfile {
  return {
    id: uid,
    name: data.name ?? '',
    email: email ?? data.email ?? '',
    phone: data.phone ?? '',
    area: data.area ?? '',
    publicPhone: data.publicPhone ?? '',
    notificationsEnabled: Boolean(data.notificationsEnabled),
    vehicles: (data.vehicles ?? []) as Vehicle[],
    fcmTokens: (data.fcmTokens ?? []) as string[],
  };
}

function snapshotExists(snapshot: {exists?: boolean | (() => boolean)}) {
  return typeof snapshot.exists === 'function' ? snapshot.exists() : Boolean(snapshot.exists);
}

function timestampToMs(value: FirebaseFirestoreTypes.DocumentData['createdAt']) {
  const maybeDate = value?.toDate?.();
  return maybeDate instanceof Date ? maybeDate.getTime() : 0;
}

function mapAlert(
  doc: FirebaseFirestoreTypes.QueryDocumentSnapshot<FirebaseFirestoreTypes.DocumentData>,
  direction: 'received' | 'sent',
): AlertFeedItem {
  const data = doc.data();
  const createdAtMs = timestampToMs(data.createdAt);

  return {
    id: doc.id,
    senderName: data.senderName ?? 'Driver',
    recipientName: data.recipientName,
    targetPlate: data.targetPlate ?? '',
    location: data.location ?? '',
    message: data.message ?? '',
    isRead: Boolean(data.isRead),
    createdAtLabel: createdAtMs ? new Date(createdAtMs).toLocaleString() : 'Just now',
    createdAtMs,
    direction,
    delivery: data.delivery ?? 'queued',
    pushStatus: data.pushStatus,
  };
}

function sortAlerts(items: AlertFeedItem[]) {
  return [...items].sort((left, right) => right.createdAtMs - left.createdAtMs);
}

async function loadProfile(user: {uid: string; email: string | null}): Promise<UserProfile> {
  const snapshot = await usersCollection.doc(user.uid).get();
  if (!snapshotExists(snapshot)) {
    throw new Error('Profile not found in Firestore.');
  }
  return mapUser(user.uid, user.email, snapshot.data()!);
}

export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  const user = auth().currentUser;
  if (!user) {
    return null;
  }
  return loadProfile(user);
}

export async function signupUser(form: SignupForm): Promise<UserProfile> {
  const plate = normalizePlate(form.vehicle.plate);
  const credential = await auth().createUserWithEmailAndPassword(form.email.trim(), form.password);
  const user = credential.user;
  const vehicleId = usersCollection.doc().id;
  const vehicle: Vehicle = {
    id: vehicleId,
    plate,
    model: form.vehicle.model.trim(),
    color: form.vehicle.color.trim(),
  };

  try {
    await firestore().runTransaction(async transaction => {
      const vehicleRef = vehiclesCollection.doc(plate);
      const existingVehicle = await transaction.get(vehicleRef);
      if (snapshotExists(existingVehicle)) {
        throw new Error('That vehicle plate is already registered.');
      }

      const userRef = usersCollection.doc(user.uid);
      transaction.set(userRef, {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        area: form.area.trim(),
        publicPhone: form.publicPhone.trim(),
        notificationsEnabled: form.notificationsEnabled,
        fcmTokens: [],
        vehicles: [vehicle],
        createdAt: firestore.FieldValue.serverTimestamp(),
        updatedAt: firestore.FieldValue.serverTimestamp(),
      });
      transaction.set(vehicleRef, {
        ownerUid: user.uid,
        ownerName: form.name.trim(),
        ownerPublicPhone: form.publicPhone.trim(),
        ownerNotificationsEnabled: form.notificationsEnabled,
        plate,
        vehicleId,
        model: vehicle.model,
        color: vehicle.color,
        createdAt: firestore.FieldValue.serverTimestamp(),
        updatedAt: firestore.FieldValue.serverTimestamp(),
      });
    });
  } catch (error) {
    await user.delete();
    throw error;
  }

  return loadProfile(user);
}

export async function loginUser(email: string, password: string): Promise<UserProfile> {
  const credential = await auth().signInWithEmailAndPassword(email.trim(), password);
  return loadProfile(credential.user);
}

export async function signOutUser() {
  await auth().signOut();
}

export async function updateProfile(form: ProfileForm): Promise<UserProfile> {
  const user = getCurrentUserOrThrow();
  const profile = await loadProfile(user);

  await firestore().runTransaction(async transaction => {
    transaction.update(usersCollection.doc(user.uid), {
      name: form.name.trim(),
      phone: form.phone.trim(),
      area: form.area.trim(),
      publicPhone: form.publicPhone.trim(),
      notificationsEnabled: form.notificationsEnabled,
      updatedAt: firestore.FieldValue.serverTimestamp(),
    });

    profile.vehicles.forEach(vehicle => {
      transaction.update(vehiclesCollection.doc(vehicle.plate), {
        ownerName: form.name.trim(),
        ownerPublicPhone: form.publicPhone.trim(),
        ownerNotificationsEnabled: form.notificationsEnabled,
        updatedAt: firestore.FieldValue.serverTimestamp(),
      });
    });
  });

  return loadProfile(user);
}

export async function addVehicle(vehicleForm: VehicleForm): Promise<UserProfile> {
  const user = getCurrentUserOrThrow();

  const plate = normalizePlate(vehicleForm.plate);
  const vehicleId = usersCollection.doc().id;
  const userRef = usersCollection.doc(user.uid);
  const vehicleRef = vehiclesCollection.doc(plate);

  await firestore().runTransaction(async transaction => {
    const userSnap = await transaction.get(userRef);
    const vehicleSnap = await transaction.get(vehicleRef);
    if (!snapshotExists(userSnap)) {
      throw new Error('Profile not found.');
    }
    if (snapshotExists(vehicleSnap)) {
      throw new Error('That vehicle plate is already registered.');
    }

    const data = userSnap.data()!;
    const currentVehicles = (data.vehicles ?? []) as Vehicle[];
    const newVehicle: Vehicle = {
      id: vehicleId,
      plate,
      model: vehicleForm.model.trim(),
      color: vehicleForm.color.trim(),
    };

    transaction.update(userRef, {
      vehicles: [...currentVehicles, newVehicle],
      updatedAt: firestore.FieldValue.serverTimestamp(),
    });
    transaction.set(vehicleRef, {
      ownerUid: user.uid,
      ownerName: data.name,
      ownerPublicPhone: data.publicPhone ?? '',
      ownerNotificationsEnabled: Boolean(data.notificationsEnabled),
      plate,
      vehicleId,
      model: newVehicle.model,
      color: newVehicle.color,
      createdAt: firestore.FieldValue.serverTimestamp(),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    });
  });

  return loadProfile(user);
}

export async function deleteVehicle(vehicleId: string): Promise<UserProfile> {
  const user = getCurrentUserOrThrow();

  const userRef = usersCollection.doc(user.uid);

  await firestore().runTransaction(async transaction => {
    const userSnap = await transaction.get(userRef);
    if (!snapshotExists(userSnap)) {
      throw new Error('Profile not found.');
    }

    const data = userSnap.data()!;
    const currentVehicles = (data.vehicles ?? []) as Vehicle[];
    if (currentVehicles.length <= 1) {
      throw new Error('At least one vehicle must remain on the account.');
    }

    const vehicle = currentVehicles.find(item => item.id === vehicleId);
    if (!vehicle) {
      throw new Error('Vehicle not found.');
    }

    transaction.update(userRef, {
      vehicles: currentVehicles.filter(item => item.id !== vehicleId),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    });
    transaction.delete(vehiclesCollection.doc(vehicle.plate));
  });

  return loadProfile(user);
}

export async function registerPushToken(token: string) {
  const user = getCurrentUserOrThrow();
  await usersCollection.doc(user.uid).set(
    {
      fcmTokens: firestore.FieldValue.arrayUnion(token),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    },
    {merge: true},
  );
}

export async function unregisterPushToken(token: string) {
  const user = auth().currentUser;
  if (!user) {
    return;
  }

  await usersCollection.doc(user.uid).set(
    {
      fcmTokens: firestore.FieldValue.arrayRemove(token),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    },
    {merge: true},
  );
}

export function subscribeToAlerts(
  userId: string,
  onInbox: (items: AlertFeedItem[]) => void,
  onSent: (items: AlertFeedItem[]) => void,
) {
  const unsubscribeInbox = alertsCollection.where('recipientUserId', '==', userId).onSnapshot(snapshot => {
    const items = sortAlerts(snapshot.docs.map(doc => mapAlert(doc, 'received')));
    onInbox(items);
  });

  const unsubscribeSent = alertsCollection.where('senderUserId', '==', userId).onSnapshot(snapshot => {
    const items = sortAlerts(snapshot.docs.map(doc => mapAlert(doc, 'sent')));
    onSent(items);
  });

  return () => {
    unsubscribeInbox();
    unsubscribeSent();
  };
}

export async function markAlertsRead(alertIds: string[]) {
  if (alertIds.length === 0) {
    return;
  }

  const batch = firestore().batch();
  alertIds.forEach(alertId => {
    batch.update(alertsCollection.doc(alertId), {isRead: true});
  });
  await batch.commit();
}

export async function sendBlockingAlert(payload: {plate: string; location: string; message: string}): Promise<AlertResult> {
  const user = getCurrentUserOrThrow();

  const plate = normalizePlate(payload.plate);
  const senderProfile = await loadProfile(user);
  const vehicleSnap = await vehiclesCollection.doc(plate).get();
  if (!snapshotExists(vehicleSnap)) {
    throw new Error('No owner was found for that vehicle plate.');
  }

  const vehicleData = vehicleSnap.data()!;
  const recipientUid = vehicleData.ownerUid;
  if (recipientUid === user.uid) {
    throw new Error('You cannot send an alert to your own car.');
  }

  const recipientRef = usersCollection.doc(recipientUid);
  const attemptRef = attemptsCollection.doc(`${user.uid}_${recipientUid}_${plate}`);
  const alertRef = alertsCollection.doc();

  return firestore().runTransaction(async transaction => {
    const recipientSnap = await transaction.get(recipientRef);
    if (!snapshotExists(recipientSnap)) {
      throw new Error('The vehicle owner profile could not be found.');
    }

    const recipientData = recipientSnap.data()!;
    const notificationsEnabled = Boolean(recipientData.notificationsEnabled);
    const fcmTokens = Array.isArray(recipientData.fcmTokens) ? (recipientData.fcmTokens as string[]) : [];
    const canQueuePush = notificationsEnabled && fcmTokens.length > 0;

    let attemptCount = 0;
    let fallbackPhone: string | undefined;
    let delivery: AlertResult['delivery'] = 'queued';
    let statusText = 'Alert saved and queued for push delivery.';

    if (canQueuePush) {
      transaction.delete(attemptRef);
    } else {
      const attemptSnap = await transaction.get(attemptRef);
      const existingAttempts = snapshotExists(attemptSnap) ? attemptSnap.data()?.attempts ?? 0 : 0;
      attemptCount = existingAttempts + 1;
      transaction.set(
        attemptRef,
        {
          senderUid: user.uid,
          recipientUid,
          plate,
          attempts: attemptCount,
          updatedAt: firestore.FieldValue.serverTimestamp(),
        },
        {merge: true},
      );

      if (attemptCount >= 2) {
        fallbackPhone = recipientData.publicPhone ?? vehicleData.ownerPublicPhone;
        delivery = 'fallback_unlocked';
        statusText = 'Push is unavailable after two attempts. The fallback phone is now visible.';
      } else {
        delivery = 'delivery_unavailable';
        statusText = 'Push is unavailable right now. Retry once more to reveal the fallback phone.';
      }
    }

    transaction.set(alertRef, {
      senderUserId: user.uid,
      senderName: senderProfile.name,
      recipientUserId: recipientUid,
      recipientName: recipientData.name ?? vehicleData.ownerName ?? 'Owner',
      targetPlate: plate,
      location: payload.location.trim(),
      message: payload.message.trim(),
      delivery,
      pushStatus: canQueuePush ? 'queued' : 'unavailable',
      isRead: false,
      createdAt: firestore.FieldValue.serverTimestamp(),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    });

    return {
      delivery,
      statusText,
      targetPlate: plate,
      attemptCount,
      fallbackPhone,
    };
  });
}
