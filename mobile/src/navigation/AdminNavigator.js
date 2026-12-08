// Admin app (superadmin / admin): three native tabs only, no web view.
//   Live      today's attendance, logins, hours, expenses, money in / out
//   Approvals everything waiting for the admin, approve / reject in place
//   Reports   daily report, office report (period) and cash book, PDF download
import { Alert, Pressable, Text, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Activity, ShieldCheck, FileText, Bell, LogOut } from 'lucide-react-native';
import { useAuth } from '../context/AuthContext';
import { colors } from '../theme';
import AdminLiveScreen from '../screens/admin/AdminLiveScreen';
import AdminApprovalsScreen from '../screens/admin/AdminApprovalsScreen';
import AdminReportsScreen from '../screens/admin/AdminReportsScreen';

const Tab = createBottomTabNavigator();

const TABS = [
  ['AdminLive', AdminLiveScreen, Activity, 'Live Control', 'Live'],
  ['AdminApprovals', AdminApprovalsScreen, ShieldCheck, 'Approvals', 'Approvals'],
  ['AdminReports', AdminReportsScreen, FileText, 'Reports', 'Reports'],
];

function HeaderTitle({ title }) {
  return (
    <View>
      <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 2, color: colors.forest }}>TRIKON | HOLDINGS ERP</Text>
      <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>{title}</Text>
    </View>
  );
}

export default function AdminNavigator({ navigation }) {
  const { logout } = useAuth();
  const confirmLogout = () => Alert.alert('Log out?', 'This phone will stop getting approval alerts until you sign in again.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Log out', style: 'destructive', onPress: logout },
  ]);
  return (
    <Tab.Navigator
      screenOptions={{
        tabBarActiveTintColor: colors.forest,
        tabBarInactiveTintColor: colors.faint,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.cream },
        sceneStyle: { backgroundColor: colors.cream },
        headerRight: () => (
          <View style={{ flexDirection: 'row', gap: 18, marginRight: 16 }}>
            <Pressable hitSlop={10} accessibilityLabel="Notifications" onPress={() => navigation.navigate('AdminNotifications')}><Bell size={20} color={colors.text2} /></Pressable>
            <Pressable hitSlop={10} accessibilityLabel="Log out" onPress={confirmLogout}><LogOut size={20} color={colors.text2} /></Pressable>
          </View>
        ),
      }}
    >
      {TABS.map(([name, component, Icon, title, label]) => (
        <Tab.Screen
          key={name}
          name={name}
          component={component}
          options={{
            title,
            headerTitle: () => <HeaderTitle title={title} />,
            tabBarLabel: label,
            tabBarIcon: ({ color, focused }) => <Icon size={21} color={color} strokeWidth={focused ? 2.4 : 2} />,
          }}
        />
      ))}
    </Tab.Navigator>
  );
}
