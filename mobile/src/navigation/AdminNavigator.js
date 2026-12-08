// Admin app (superadmin / admin): three native tabs, no web view.
//   Live · Approvals (badge = waiting count) · Reports
import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Activity, ShieldCheck, FileText, Bell, LogOut } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { getStaffNotifications } from '../api/adminLive';
import AdminLiveScreen from '../screens/admin/AdminLiveScreen';
import AdminApprovalsScreen from '../screens/admin/AdminApprovalsScreen';
import AdminReportsScreen from '../screens/admin/AdminReportsScreen';
import { K, TINT, BadgeContext } from '../screens/admin/kit';

const Tab = createBottomTabNavigator();

const TABS = [
  ['AdminLive', AdminLiveScreen, Activity, 'Live'],
  ['AdminApprovals', AdminApprovalsScreen, ShieldCheck, 'Approvals'],
  ['AdminReports', AdminReportsScreen, FileText, 'Reports'],
];

function HeaderTitle({ title }) {
  return (
    <View>
      <Text style={{ fontSize: 9.5, fontWeight: '800', letterSpacing: 2, color: K.forest }}>TRIKON | HOLDINGS</Text>
      <Text style={{ fontSize: 22, fontWeight: '800', color: K.ink, letterSpacing: -0.4 }}>{title}</Text>
    </View>
  );
}

function RoundIcon({ icon: Icon, onPress, label, dot }) {
  return (
    <Pressable hitSlop={8} accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 20, backgroundColor: K.card, borderWidth: 1, borderColor: K.line, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}>
      <Icon size={19} color={K.ink2} />
      {dot ? <View style={{ position: 'absolute', top: 8, right: 9, width: 9, height: 9, borderRadius: 5, backgroundColor: TINT.rose[0], borderWidth: 2, borderColor: '#fff' }} /> : null}
    </Pressable>
  );
}

export default function AdminNavigator({ navigation }) {
  const { logout } = useAuth();
  const [approvals, setApprovals] = useState(0);
  const [unread, setUnread] = useState(0);
  const badge = useMemo(() => ({ setApprovals }), []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    const load = () => getStaffNotifications()
      .then((list) => alive && setUnread(Array.isArray(list) ? list.filter((n) => n.read === false).length : 0))
      .catch(() => {});
    load();
    const id = setInterval(load, 60000);
    return () => { alive = false; clearInterval(id); };
  }, []));

  const confirmLogout = () => Alert.alert('Log out?', 'Approval alerts stop on this phone until you sign in again.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Log out', style: 'destructive', onPress: logout },
  ]);

  return (
    <BadgeContext.Provider value={badge}>
      <Tab.Navigator
        screenOptions={{
          tabBarActiveTintColor: K.forest,
          tabBarInactiveTintColor: K.faint,
          tabBarLabelStyle: { fontSize: 11.5, fontWeight: '700' },
          tabBarStyle: { backgroundColor: '#ffffff', borderTopColor: K.line },
          tabBarBadgeStyle: { backgroundColor: TINT.rose[0], color: '#fff', fontSize: 10, fontWeight: '800' },
          headerShadowVisible: false,
          headerStyle: { backgroundColor: K.page },
          headerTitleAlign: 'left',
          sceneStyle: { backgroundColor: K.page },
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 10, marginRight: 16 }}>
              <RoundIcon icon={Bell} label="Notifications" dot={unread > 0} onPress={() => { setUnread(0); navigation.navigate('AdminNotifications'); }} />
              <RoundIcon icon={LogOut} label="Log out" onPress={confirmLogout} />
            </View>
          ),
        }}
      >
        {TABS.map(([name, component, Icon, title]) => (
          <Tab.Screen
            key={name}
            name={name}
            component={component}
            options={{
              title,
              headerTitle: () => <HeaderTitle title={title} />,
              tabBarLabel: title,
              tabBarBadge: name === 'AdminApprovals' && approvals > 0 ? approvals : undefined,
              tabBarIcon: ({ color, focused }) => <Icon size={22} color={color} strokeWidth={focused ? 2.5 : 2} />,
            }}
          />
        ))}
      </Tab.Navigator>
    </BadgeContext.Provider>
  );
}
