// Push notifications for admin phones (expo-notifications).
// Android channels (created here, used by the server's pushes):
//   approvals - new requests: max importance, sound, vibration, heads-up
//   urgent    - urgent requests: alarm-style, long vibration, bypasses Do Not Disturb when allowed
//   updates   - everything else (daily report etc.)
// Real phone calls are not used (they would need a paid service such as Twilio).
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { registerPushToken, unregisterPushToken } from '../api/adminLive';
import { getItem, setItem, removeItem } from '../storage/tokenStore';

const FOREST = '#0f3d33';
// Values of expo-notifications' AndroidImportance / AndroidNotificationVisibility enums.
const IMPORTANCE_MAX = 7;
const IMPORTANCE_DEFAULT = 5;
const VISIBILITY_PUBLIC = 1;

// Show the banner + sound even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true,
  }),
});

async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('approvals', {
    name: 'Approval requests',
    description: 'New requests that need admin approval',
    importance: IMPORTANCE_MAX,
    sound: 'default',
    vibrationPattern: [0, 400, 250, 400, 250, 400],
    lightColor: FOREST,
    lockscreenVisibility: VISIBILITY_PUBLIC,
    enableVibrate: true,
  });
  await Notifications.setNotificationChannelAsync('urgent', {
    name: 'Urgent alerts',
    description: 'Urgent requests: rings like an alarm',
    importance: IMPORTANCE_MAX,
    sound: 'default',
    vibrationPattern: [0, 1000, 500, 1000, 500, 1000, 500, 1000],
    lightColor: '#dc2626',
    lockscreenVisibility: VISIBILITY_PUBLIC,
    bypassDnd: true,
    enableVibrate: true,
  });
  await Notifications.setNotificationChannelAsync('updates', {
    name: 'Updates and reports',
    importance: IMPORTANCE_DEFAULT,
    sound: 'default',
  });
}

// Asks for permission, gets the Expo push token and saves it on the server.
// Returns the token or null. Never throws (push is a bonus, the app works without it).
export async function registerForAdminPush() {
  try {
    await ensureChannels();
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') ({ status } = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: true, allowCriticalAlerts: true } }));
    if (status !== 'granted') return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    if (!token) return null;
    await registerPushToken({ token, platform: Platform.OS, deviceName: Constants.deviceName || '' });
    await setItem('pushToken', token);
    return token;
  } catch (err) {
    console.warn('Push registration skipped:', err?.message || err);
    return null;
  }
}

// Call before the staff token is removed (logout), so this phone stops ringing.
export async function unregisterPush() {
  const token = getItem('pushToken');
  if (!token) return;
  try { await unregisterPushToken(token); } catch { /* offline: server drops dead tokens later */ }
  try { await removeItem('pushToken'); } catch { /* ignore */ }
}

// Tap on a notification -> callback(data). Also handles the tap that opened the app.
export function onNotificationTap(callback) {
  const sub = Notifications.addNotificationResponseReceivedListener((res) => callback(res?.notification?.request?.content?.data || {}));
  Promise.resolve()
    .then(() => Notifications.getLastNotificationResponseAsync())
    .then((res) => {
      if (!res) return;
      callback(res.notification?.request?.content?.data || {});
      return Notifications.clearLastNotificationResponseAsync?.();
    })
    .catch(() => {});
  return () => sub.remove();
}
