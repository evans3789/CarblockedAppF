import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  PermissionsAndroid,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import messaging from '@react-native-firebase/messaging';
import notifee, {AndroidImportance} from '@notifee/react-native';
import {SectionCard} from './src/components/SectionCard';
import {TabButton} from './src/components/TabButton';
import {
  addVehicle,
  deleteVehicle,
  getCurrentUserProfile,
  loginUser,
  markAlertsRead,
  registerPushToken,
  sendBlockingAlert,
  signupUser,
  signOutUser,
  subscribeToAlerts,
  unregisterPushToken,
  updateProfile,
} from './src/services/firebaseApi';
import {
  AlertFeedItem,
  AlertResult,
  ProfileForm,
  SignupForm,
  UserProfile,
} from './src/types/models';

type AuthMode = 'login' | 'signup';
type AppTab = 'Notify' | 'Vehicles' | 'Inbox' | 'Sent' | 'Profile';

const tabs: AppTab[] = ['Notify', 'Vehicles', 'Inbox', 'Sent', 'Profile'];

const initialSignup: SignupForm = {
  name: '',
  email: '',
  password: '',
  phone: '',
  area: '',
  publicPhone: '',
  notificationsEnabled: true,
  vehicle: {
    plate: '',
    model: '',
    color: '',
  },
};

const initialProfileForm: ProfileForm = {
  name: '',
  phone: '',
  area: '',
  publicPhone: '',
  notificationsEnabled: true,
};

async function ensureNotificationPermission() {
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  await notifee.requestPermission();
  await messaging().requestPermission();
  await notifee.createChannel({
    id: 'alerts',
    name: 'Blocking alerts',
    importance: AndroidImportance.HIGH,
  });
}

async function displayRemoteMessage(remoteMessage: {notification?: {title?: string; body?: string}; data?: Record<string, string>}) {
  await notifee.createChannel({
    id: 'alerts',
    name: 'Blocking alerts',
    importance: AndroidImportance.HIGH,
  });
  await notifee.displayNotification({
    title: remoteMessage.notification?.title ?? 'Car blocked alert',
    body: remoteMessage.notification?.body ?? remoteMessage.data?.message ?? 'You have a new car blocking alert.',
    android: {
      channelId: 'alerts',
      smallIcon: 'ic_launcher',
      pressAction: {id: 'default'},
      importance: AndroidImportance.HIGH,
    },
  });
}

export default function App() {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('Notify');
  const [pushReady, setPushReady] = useState(false);

  const [loginForm, setLoginForm] = useState({email: '', password: ''});
  const [signupForm, setSignupForm] = useState<SignupForm>(initialSignup);
  const [profileForm, setProfileForm] = useState<ProfileForm>(initialProfileForm);
  const [notifyForm, setNotifyForm] = useState({plate: '', location: '', message: ''});
  const [vehicleForm, setVehicleForm] = useState({plate: '', model: '', color: ''});
  const [inbox, setInbox] = useState<AlertFeedItem[]>([]);
  const [sentAlerts, setSentAlerts] = useState<AlertFeedItem[]>([]);
  const [lastAlertResult, setLastAlertResult] = useState<AlertResult | null>(null);

  useEffect(() => {
    let mounted = true;
    const bootstrap = async () => {
      try {
        const current = await getCurrentUserProfile();
        if (mounted) {
          setUser(current);
        }
      } catch (_error) {
        if (mounted) {
          setUser(null);
        }
      }
    };
    void bootstrap();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      setProfileForm({
        name: user.name,
        phone: user.phone,
        area: user.area,
        publicPhone: user.publicPhone,
        notificationsEnabled: user.notificationsEnabled,
      });
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setInbox([]);
      setSentAlerts([]);
      setPushReady(false);
      return;
    }

    const unsubscribeAlerts = subscribeToAlerts(user.id, async nextInbox => {
      setInbox(nextInbox);
      const unreadIds = nextInbox.filter(item => !item.isRead).map(item => item.id);
      if (unreadIds.length > 0) {
        await markAlertsRead(unreadIds);
      }
    }, setSentAlerts);

    let unsubscribeForeground = () => {};
    let unsubscribeTokenRefresh = () => {};
    let activeToken: string | null = null;

    const initPush = async () => {
      try {
        await ensureNotificationPermission();
        activeToken = await messaging().getToken();
        if (activeToken) {
          await registerPushToken(activeToken);
        }
        setPushReady(true);
      } catch (error) {
        console.warn('Push setup failed', error);
        setPushReady(false);
      }

      unsubscribeForeground = messaging().onMessage(async remoteMessage => {
        await displayRemoteMessage(remoteMessage as never);
      });

      unsubscribeTokenRefresh = messaging().onTokenRefresh(async token => {
        activeToken = token;
        await registerPushToken(token);
      });
    };

    void initPush();

    return () => {
      unsubscribeAlerts();
      unsubscribeForeground();
      unsubscribeTokenRefresh();
    };
  }, [user]);

  const unreadCount = useMemo(() => inbox.filter(item => !item.isRead).length, [inbox]);

  const handleLogin = async () => {
    if (!loginForm.email || !loginForm.password) {
      Alert.alert('Missing details', 'Enter your email and password.');
      return;
    }

    try {
      setLoading(true);
      const profile = await loginUser(loginForm.email, loginForm.password);
      setUser(profile);
    } catch (error) {
      Alert.alert('Login failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    const {name, email, password, phone, publicPhone, vehicle} = signupForm;
    if (!name || !email || !password || !phone || !publicPhone) {
      Alert.alert('Missing details', 'Complete your profile and public fallback phone.');
      return;
    }
    if (!vehicle.plate || !vehicle.model || !vehicle.color) {
      Alert.alert('Vehicle required', 'Signup must include at least one car.');
      return;
    }

    try {
      setLoading(true);
      const profile = await signupUser(signupForm);
      setUser(profile);
    } catch (error) {
      Alert.alert('Signup failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleProfileUpdate = async () => {
    try {
      setLoading(true);
      const profile = await updateProfile(profileForm);
      setUser(profile);
      Alert.alert('Saved', 'Your details were updated.');
    } catch (error) {
      Alert.alert('Update failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVehicleAdd = async () => {
    if (!vehicleForm.plate || !vehicleForm.model || !vehicleForm.color) {
      Alert.alert('Incomplete vehicle', 'Enter plate, model, and color.');
      return;
    }

    try {
      setLoading(true);
      const profile = await addVehicle(vehicleForm);
      setUser(profile);
      setVehicleForm({plate: '', model: '', color: ''});
      Alert.alert('Vehicle added', 'The vehicle was saved to Firebase.');
    } catch (error) {
      Alert.alert('Vehicle not added', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVehicleDelete = async (vehicleId: string) => {
    try {
      setLoading(true);
      const profile = await deleteVehicle(vehicleId);
      setUser(profile);
    } catch (error) {
      Alert.alert('Delete failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendAlert = async () => {
    if (!notifyForm.plate || !notifyForm.location || !notifyForm.message) {
      Alert.alert('Incomplete alert', 'Enter the car plate, location, and message.');
      return;
    }

    try {
      setLoading(true);
      const result = await sendBlockingAlert(notifyForm);
      setLastAlertResult(result);
      setNotifyForm({plate: '', location: '', message: ''});
      if (result.delivery === 'queued') {
        Alert.alert('Alert queued', 'The alert was stored and queued for push delivery.');
      } else if (result.fallbackPhone) {
        Alert.alert('Fallback number unlocked', `Public phone: ${result.fallbackPhone}`);
      } else {
        Alert.alert('Delivery not available', result.statusText);
      }
      setActiveTab('Sent');
    } catch (error) {
      Alert.alert('Alert failed', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    const currentToken = await messaging().getToken().catch(() => null);
    if (currentToken) {
      await unregisterPushToken(currentToken);
    }
    await signOutUser();
    setUser(null);
    setInbox([]);
    setSentAlerts([]);
    setLastAlertResult(null);
    setLoginForm({email: '', password: ''});
  };

  const renderAuth = () => (
    <ScrollView contentContainerStyle={styles.scrollContent}>
      <View style={styles.hero}>
        <Text style={styles.heroEyebrow}>Firebase app</Text>
        <Text style={styles.heroTitle}>CarblockedAppF</Text>
        <Text style={styles.heroText}>
          A Firebase Auth, Firestore, and FCM build for real devices with live inbox and sent-alert streams.
        </Text>
      </View>

      <View style={styles.authSwitchRow}>
        <TabButton label="Login" active={authMode === 'login'} onPress={() => setAuthMode('login')} />
        <TabButton label="Sign Up" active={authMode === 'signup'} onPress={() => setAuthMode('signup')} />
      </View>

      {authMode === 'login' ? (
        <SectionCard title="Welcome back" subtitle="Sign in with Firebase Auth." accent="#0B6E4F">
          <Input label="Email" value={loginForm.email} onChangeText={value => setLoginForm(current => ({...current, email: value}))} placeholder="driver@example.com" keyboardType="email-address" />
          <Input label="Password" value={loginForm.password} onChangeText={value => setLoginForm(current => ({...current, password: value}))} placeholder="Enter your password" secureTextEntry />
          <PrimaryButton label="Log In" onPress={handleLogin} />
        </SectionCard>
      ) : (
        <SectionCard title="Create account" subtitle="Signup writes your profile, first vehicle, and push-ready account to Firebase." accent="#A44A3F">
          <Input label="Full name" value={signupForm.name} onChangeText={value => setSignupForm(current => ({...current, name: value}))} placeholder="Jamie Evans" />
          <Input label="Email" value={signupForm.email} onChangeText={value => setSignupForm(current => ({...current, email: value}))} placeholder="jamie@example.com" keyboardType="email-address" />
          <Input label="Password" value={signupForm.password} onChangeText={value => setSignupForm(current => ({...current, password: value}))} placeholder="Create a password" secureTextEntry />
          <Input label="Primary phone" value={signupForm.phone} onChangeText={value => setSignupForm(current => ({...current, phone: value}))} placeholder="+254 700 000 000" keyboardType="phone-pad" />
          <Input label="Public fallback phone" value={signupForm.publicPhone} onChangeText={value => setSignupForm(current => ({...current, publicPhone: value}))} placeholder="Shown after two failed delivery attempts" keyboardType="phone-pad" />
          <Input label="Area" value={signupForm.area} onChangeText={value => setSignupForm(current => ({...current, area: value}))} placeholder="Westlands" />
          <SwitchRow label="Notifications enabled" value={signupForm.notificationsEnabled} onValueChange={value => setSignupForm(current => ({...current, notificationsEnabled: value}))} />
          <Text style={styles.subsectionTitle}>First vehicle</Text>
          <Input label="Plate" value={signupForm.vehicle.plate} onChangeText={value => setSignupForm(current => ({...current, vehicle: {...current.vehicle, plate: value.toUpperCase()}}))} placeholder="KDA 123A" autoCapitalize="characters" />
          <Input label="Model" value={signupForm.vehicle.model} onChangeText={value => setSignupForm(current => ({...current, vehicle: {...current.vehicle, model: value}}))} placeholder="Toyota Axio" />
          <Input label="Color" value={signupForm.vehicle.color} onChangeText={value => setSignupForm(current => ({...current, vehicle: {...current.vehicle, color: value}}))} placeholder="Silver" />
          <PrimaryButton label="Create Account" onPress={handleSignup} />
        </SectionCard>
      )}
    </ScrollView>
  );

  const renderNotify = (profile: UserProfile) => (
    <>
      <SectionCard title="Send blocking alert" subtitle="Push notifications are queued through Firebase. Foreground messages display instantly on Android." accent="#A44A3F">
        <Input label="Target plate" value={notifyForm.plate} onChangeText={value => setNotifyForm(current => ({...current, plate: value.toUpperCase()}))} placeholder="KDA 123A" autoCapitalize="characters" />
        <Input label="Location" value={notifyForm.location} onChangeText={value => setNotifyForm(current => ({...current, location: value}))} placeholder="Gate 3 loading bay" />
        <Input label="Custom message" value={notifyForm.message} onChangeText={value => setNotifyForm(current => ({...current, message: value}))} placeholder="Your car is blocking access. Please move it when you can." multiline />
        <PrimaryButton label="Send Alert" onPress={handleSendAlert} />
      </SectionCard>

      {lastAlertResult ? (
        <SectionCard title="Last delivery result" subtitle={lastAlertResult.statusText} accent="#355070">
          <Text style={styles.bodyText}>Target: {lastAlertResult.targetPlate}</Text>
          <Text style={styles.bodyText}>Attempts: {lastAlertResult.attemptCount}</Text>
          <Text style={styles.bodyText}>Status: {lastAlertResult.delivery}</Text>
          <Text style={styles.bodyText}>Public call number: {lastAlertResult.fallbackPhone ?? 'Not available yet'}</Text>
        </SectionCard>
      ) : null}

      <SectionCard title="Push readiness" subtitle="Device registration and fallback info for the current account." accent="#0B6E4F">
        <Text style={styles.bodyText}>Driver: {profile.name}</Text>
        <Text style={styles.bodyText}>Public fallback phone: {profile.publicPhone}</Text>
        <Text style={styles.bodyText}>Notifications enabled: {profile.notificationsEnabled ? 'Yes' : 'No'}</Text>
        <Text style={styles.bodyText}>Push token status: {pushReady ? 'Registered' : 'Not ready yet'}</Text>
      </SectionCard>
    </>
  );

  const renderVehicles = (profile: UserProfile) => (
    <>
      <SectionCard title="Add one vehicle" subtitle="Vehicle ownership is mirrored to the Firestore vehicle index one at a time." accent="#0B6E4F">
        <Input label="Plate" value={vehicleForm.plate} onChangeText={value => setVehicleForm(current => ({...current, plate: value.toUpperCase()}))} placeholder="KDA 123A" autoCapitalize="characters" />
        <Input label="Model" value={vehicleForm.model} onChangeText={value => setVehicleForm(current => ({...current, model: value}))} placeholder="Mazda Demio" />
        <Input label="Color" value={vehicleForm.color} onChangeText={value => setVehicleForm(current => ({...current, color: value}))} placeholder="Blue" />
        <PrimaryButton label="Add Vehicle" onPress={handleVehicleAdd} />
      </SectionCard>

      {profile.vehicles.map(vehicle => (
        <SectionCard key={vehicle.id} title={`${vehicle.plate} Â· ${vehicle.model}`} subtitle={`Color: ${vehicle.color}`} accent="#355070">
          <Pressable style={styles.secondaryButton} onPress={() => handleVehicleDelete(vehicle.id)}>
            <Text style={styles.secondaryButtonText}>Remove Vehicle</Text>
          </Pressable>
        </SectionCard>
      ))}
    </>
  );

  const renderAlertList = (title: string, subtitle: string, items: AlertFeedItem[], accent: string, emptyMessage: string) => (
    <SectionCard title={title} subtitle={subtitle} accent={accent}>
      {items.length === 0 ? (
        <Text style={styles.bodyText}>{emptyMessage}</Text>
      ) : (
        items.map(item => (
          <View key={item.id} style={styles.inboxItem}>
            <Text style={styles.inboxTitle}>{item.targetPlate} at {item.location}</Text>
            <Text style={styles.bodyText}>{item.message}</Text>
            <Text style={styles.inboxMeta}>{item.direction === 'received' ? `From: ${item.senderName}` : `To: ${item.recipientName ?? 'Owner'}`}</Text>
            <Text style={styles.inboxMeta}>Push status: {item.pushStatus ?? item.delivery}</Text>
            <Text style={styles.inboxMeta}>{item.createdAtLabel}</Text>
          </View>
        ))
      )}
    </SectionCard>
  );

  const renderProfile = () => (
    <SectionCard title="Update details" subtitle="Profile changes sync to Firestore and affect fallback and push behavior." accent="#F4A261">
      <Input label="Full name" value={profileForm.name} onChangeText={value => setProfileForm(current => ({...current, name: value}))} placeholder="Jamie Evans" />
      <Input label="Phone" value={profileForm.phone} onChangeText={value => setProfileForm(current => ({...current, phone: value}))} placeholder="+254 700 000 000" keyboardType="phone-pad" />
      <Input label="Area" value={profileForm.area} onChangeText={value => setProfileForm(current => ({...current, area: value}))} placeholder="Westlands" />
      <Input label="Public fallback phone" value={profileForm.publicPhone} onChangeText={value => setProfileForm(current => ({...current, publicPhone: value}))} placeholder="+254 711 000 000" keyboardType="phone-pad" />
      <SwitchRow label="Notifications enabled" value={profileForm.notificationsEnabled} onValueChange={value => setProfileForm(current => ({...current, notificationsEnabled: value}))} />
      <PrimaryButton label="Save Profile" onPress={handleProfileUpdate} />
    </SectionCard>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8F5F0" />
      <View style={styles.backgroundOrbTop} />
      <View style={styles.backgroundOrbBottom} />
      <ScrollView contentContainerStyle={styles.container}>
        {user ? (
          <>
            <View style={styles.dashboardHeader}>
              <View>
                <Text style={styles.dashboardTitle}>Hello, {user.name}</Text>
                <Text style={styles.dashboardSubtitle}>Firebase Auth + Firestore + FCM workflow for real devices.</Text>
              </View>
              <Pressable style={styles.secondaryButton} onPress={() => void logout()}>
                <Text style={styles.secondaryButtonText}>Log Out</Text>
              </Pressable>
            </View>

            <View style={styles.tabRow}>
              {tabs.map(tab => (
                <TabButton key={tab} label={tab} active={tab === activeTab} onPress={() => setActiveTab(tab)} />
              ))}
            </View>

            {activeTab === 'Notify' ? renderNotify(user) : null}
            {activeTab === 'Vehicles' ? renderVehicles(user) : null}
            {activeTab === 'Inbox' ? renderAlertList('Received alerts', `${unreadCount} unread alerts`, inbox, '#7B2CBF', 'No received alerts yet.') : null}
            {activeTab === 'Sent' ? renderAlertList('Sent alerts', `${sentAlerts.length} alerts you have sent`, sentAlerts, '#1D3557', 'No sent alerts yet.') : null}
            {activeTab === 'Profile' ? renderProfile() : null}
          </>
        ) : (
          renderAuth()
        )}
      </ScrollView>

      {loading ? (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#0B6E4F" />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

type InputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  secureTextEntry?: boolean;
};

function Input({label, value, onChangeText, placeholder, multiline, keyboardType = 'default', autoCapitalize = 'sentences', secureTextEntry}: InputProps) {
  return (
    <View style={styles.inputWrap}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#7B8794"
        style={[styles.input, multiline ? styles.inputMultiline : null]}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        secureTextEntry={secureTextEntry}
      />
    </View>
  );
}

function SwitchRow({label, value, onValueChange}: {label: string; value: boolean; onValueChange: (next: boolean) => void}) {
  return (
    <View style={styles.switchRow}>
      <Text style={styles.switchLabel}>{label}</Text>
      <Switch value={value} onValueChange={onValueChange} />
    </View>
  );
}

function PrimaryButton({label, onPress}: {label: string; onPress: () => void}) {
  return (
    <Pressable style={styles.primaryButton} onPress={onPress}>
      <Text style={styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {flex: 1, backgroundColor: '#F8F5F0'},
  container: {padding: 20, paddingBottom: 40},
  scrollContent: {paddingBottom: 24},
  backgroundOrbTop: {position: 'absolute', top: -40, right: -20, width: 180, height: 180, backgroundColor: '#E9C46A', borderRadius: 90, opacity: 0.22},
  backgroundOrbBottom: {position: 'absolute', bottom: 120, left: -60, width: 220, height: 220, backgroundColor: '#2A9D8F', borderRadius: 110, opacity: 0.14},
  hero: {backgroundColor: '#1D3557', padding: 22, borderRadius: 28, marginBottom: 18},
  heroEyebrow: {color: '#F1FAEE', textTransform: 'uppercase', letterSpacing: 1, fontWeight: '700', marginBottom: 8},
  heroTitle: {color: '#FFFFFF', fontSize: 32, fontWeight: '800', marginBottom: 10},
  heroText: {color: '#E0FBFC', lineHeight: 22},
  authSwitchRow: {flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12},
  dashboardHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 12},
  dashboardTitle: {fontSize: 28, fontWeight: '800', color: '#1F2933'},
  dashboardSubtitle: {color: '#52606D', marginTop: 4, maxWidth: 240},
  tabRow: {flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14},
  inputWrap: {marginBottom: 14},
  inputLabel: {marginBottom: 6, color: '#334E68', fontWeight: '700'},
  input: {borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D9E2EC', paddingHorizontal: 14, paddingVertical: 12, color: '#102A43'},
  inputMultiline: {minHeight: 100, textAlignVertical: 'top'},
  primaryButton: {backgroundColor: '#A44A3F', borderRadius: 18, paddingVertical: 14, alignItems: 'center'},
  primaryButtonText: {color: '#FFFFFF', fontWeight: '800', fontSize: 15},
  secondaryButton: {backgroundColor: '#E5E7EB', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', alignSelf: 'flex-start'},
  secondaryButtonText: {color: '#1F2933', fontWeight: '700'},
  subsectionTitle: {fontSize: 16, fontWeight: '800', color: '#1F2933', marginBottom: 10},
  switchRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16},
  switchLabel: {fontWeight: '700', color: '#334E68', flex: 1, paddingRight: 12},
  bodyText: {color: '#334E68', lineHeight: 22, marginBottom: 8},
  inboxItem: {paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#E5E7EB'},
  inboxTitle: {fontWeight: '800', color: '#1F2933', marginBottom: 6},
  inboxMeta: {color: '#7B8794', marginTop: 4},
  loadingOverlay: {...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(248,245,240,0.72)', alignItems: 'center', justifyContent: 'center'},
});
