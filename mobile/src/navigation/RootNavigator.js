import { useEffect } from 'react';
import { NavigationContainer, DefaultTheme, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import { colors } from '../theme';
import { Loading } from '../components/ui';
import LoginScreen from '../screens/auth/LoginScreen';
import StaffHomeScreen from '../screens/staff/StaffHomeScreen';
import ErpWebViewScreen from '../screens/staff/ErpWebViewScreen';
import PortalNavigator from './PortalNavigator';
import AdminNavigator from './AdminNavigator';
import AdminNotificationsScreen from '../screens/admin/AdminNotificationsScreen';
import { onNotificationTap } from '../utils/push';

const Stack = createNativeStackNavigator();
const navRef = createNavigationContainerRef();
const isAdmin = (user) => ['superadmin', 'admin'].includes(user?.role);

const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.primary, card: colors.white, text: colors.text, border: colors.border } };

export default function RootNavigator() {
  const { ready, session } = useAuth();
  const admin = session?.kind === 'staff' && isAdmin(session.user);

  // Tapping a push opens the matching admin tab (approvals by default).
  useEffect(() => {
    if (!admin) return undefined;
    return onNotificationTap((data) => {
      const target = data?.screen === 'AdminLive' ? 'AdminLive' : data?.type === 'DailyReport' ? 'AdminReports' : 'AdminApprovals';
      const go = () => (navRef.isReady() ? navRef.navigate('AdminTabs', { screen: target }) : setTimeout(go, 300));
      go();
    });
  }, [admin]);

  if (!ready) return <Loading text="Starting Trikon ERP…" />;

  return (
    <NavigationContainer ref={navRef} theme={theme}>
      <Stack.Navigator
        initialRouteName={admin ? 'AdminTabs' : undefined}
        screenOptions={{ headerShadowVisible: false, headerTitleStyle: { fontWeight: '700' } }}
      >
        {!session ? (
          <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        ) : admin ? (
          // Admin app: native Live / Approvals / Reports only (no web view).
          <>
            <Stack.Screen name="AdminTabs" component={AdminNavigator} options={{ headerShown: false }} />
            <Stack.Screen name="AdminNotifications" component={AdminNotificationsScreen} options={{ title: 'Notifications', headerStyle: { backgroundColor: '#f6f5f0' }, headerShadowVisible: false }} />
          </>
        ) : session.kind === 'staff' ? (
          <>
            <Stack.Screen name="StaffHome" component={StaffHomeScreen} options={{ title: 'Trikon ERP' }} />
            <Stack.Screen name="ErpWeb" component={ErpWebViewScreen} options={({ route }) => ({ title: route.params?.title || 'ERP' })} />
          </>
        ) : (
          <Stack.Screen name="Portal" component={PortalNavigator} options={{ headerShown: false }} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
