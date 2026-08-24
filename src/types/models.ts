export type Vehicle = {
  id: string;
  plate: string;
  model: string;
  color: string;
};

export type UserProfile = {
  id: string;
  name: string;
  email: string;
  phone: string;
  area: string;
  publicPhone: string;
  notificationsEnabled: boolean;
  vehicles: Vehicle[];
  fcmTokens?: string[];
};

export type SignupForm = {
  name: string;
  email: string;
  password: string;
  phone: string;
  area: string;
  publicPhone: string;
  notificationsEnabled: boolean;
  vehicle: VehicleForm;
};

export type ProfileForm = {
  name: string;
  phone: string;
  area: string;
  publicPhone: string;
  notificationsEnabled: boolean;
};

export type VehicleForm = {
  plate: string;
  model: string;
  color: string;
};

export type AlertDeliveryState = 'queued' | 'delivery_unavailable' | 'fallback_unlocked';

export type AlertResult = {
  delivery: AlertDeliveryState;
  statusText: string;
  targetPlate: string;
  attemptCount: number;
  fallbackPhone?: string;
};

export type AlertFeedItem = {
  id: string;
  senderName: string;
  recipientName?: string;
  targetPlate: string;
  location: string;
  message: string;
  isRead: boolean;
  createdAtLabel: string;
  createdAtMs: number;
  direction: 'received' | 'sent';
  delivery: string;
  pushStatus?: string;
};
