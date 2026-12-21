// "More" tab: the remaining portal pages for the signed-in role + logout.
// Employees get every feature as an icon grid (the bottom bar keeps only Dashboard, Tasks, More).
import { useState } from 'react';
import { Alert, View, Text, Pressable } from 'react-native';
import {
  Bell, Receipt, MessageSquare, CalendarDays, Banknote, Clock, ClipboardList, User, LogOut,
  ChevronRight, Wallet, LineChart, CalendarCheck, ListChecks, PackageOpen, UtensilsCrossed, IdCard, Camera,
} from 'lucide-react-native';
import { useAuth } from '../../context/AuthContext';
import { Card, Row, Screen, T, Sub } from '../../components/ui';
import IdCardSheet from '../../components/IdCardSheet';
import { getEmployeeProfile } from '../../portal/api/portalEmployee';
import { colors } from '../../theme';
import { initials } from '../../utils/format';

// [screen, label, Icon, [iconColor, tileBg]]
const EMPLOYEE_GRID = [
  ['AttendancePage', 'Attendance', CalendarCheck, [colors.emerald, colors.emeraldSoft]],
  ['Leave', 'Day Off', CalendarDays, [colors.sky, colors.skySoft]],
  ['Advance', 'Advance', Banknote, [colors.amber, colors.amberSoft]],
  ['MyRequestsPage', 'My Requests', ListChecks, [colors.forest, colors.forestSoft]],
  ['WorkLog', 'Work Log', Clock, [colors.sky, colors.skySoft]],
  ['Supplies', 'Supplies', PackageOpen, [colors.forest, colors.lime]],
  ['Lunch', 'Lunch', UtensilsCrossed, [colors.forest, colors.lime]],
  ['SiteWork', 'Site Work', ClipboardList, [colors.amber, colors.amberSoft]],
  ['@idcard', 'ID Card', IdCard, [colors.amber, colors.amberSoft]],
  ['Notifications', 'Notifications', Bell, [colors.text2, colors.bg]],
  ['EmployeeProfile', 'Profile & Photo', Camera, [colors.forest, colors.forestSoft]],
];

const ITEMS = {
  customer: [
    ['MyProperty', 'My Flat / Dues', Receipt],
    ['Notifications', 'Notifications', Bell],
  ],
  supplier: [
    ['InvoicesPage', 'Invoices', Receipt],
    ['RequestsPage', 'Requests', MessageSquare],
    ['Notifications', 'Notifications', Bell],
  ],
  investor: [
    ['InvestorPayments', 'Payouts received', Wallet],
    ['InvestorCompare', 'Projections', LineChart],
    ['InvestorProfile', 'Profile & password', User],
  ],
};
ITEMS.vendor = ITEMS.supplier;

export default function MoreScreen({ navigation }) {
  const { session, logout } = useAuth();
  const user = session?.user;
  const isEmployee = user?.role === 'employee';
  const items = ITEMS[user?.role] || ITEMS.customer;
  const [idProfile, setIdProfile] = useState(null);
  const [idOpen, setIdOpen] = useState(false);

  const confirmLogout = () =>
    Alert.alert('Log out?', 'You will need to sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: logout },
    ]);

  const openIdCard = async () => {
    try {
      setIdProfile(idProfile || (await getEmployeeProfile()));
      setIdOpen(true);
    } catch {
      Alert.alert('ID card', 'Could not load your details. Please try again.');
    }
  };

  return (
    <Screen>
      <Card style={{ marginBottom: 16 }}>
        <Row gap={12}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: isEmployee ? colors.forest : colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.white, fontWeight: '700' }}>{initials(user?.name)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <T bold numberOfLines={1}>{user?.name}</T>
            <Sub>{user?.email || user?.username} · {String(user?.role || '').toUpperCase()}</Sub>
          </View>
        </Row>
      </Card>

      {isEmployee ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {EMPLOYEE_GRID.map(([screen, label, Icon, [fg, bg]]) => (
            <Pressable
              key={screen}
              onPress={() => (screen === '@idcard' ? openIdCard() : navigation.navigate(screen))}
              style={({ pressed }) => [tile, pressed && { opacity: 0.8 }]}
            >
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={20} color={fg} />
              </View>
              <Text style={{ marginTop: 8, fontSize: 12, fontWeight: '600', color: colors.text2, textAlign: 'center' }} numberOfLines={2}>{label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={confirmLogout} style={({ pressed }) => [tile, pressed && { opacity: 0.8 }]}>
            <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.redSoft, alignItems: 'center', justifyContent: 'center' }}>
              <LogOut size={20} color={colors.red} />
            </View>
            <Text style={{ marginTop: 8, fontSize: 12, fontWeight: '600', color: colors.red }}>Log out</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {items.map(([screen, label, Icon]) => (
            <Card key={screen} onPress={() => navigation.navigate(screen)} style={{ marginBottom: 10, paddingVertical: 14 }}>
              <Row>
                <Icon size={18} color={colors.text} />
                <T bold style={{ flex: 1 }}>{label}</T>
                <ChevronRight size={16} color={colors.faint} />
              </Row>
            </Card>
          ))}
          <Card onPress={confirmLogout} style={{ marginTop: 6, paddingVertical: 14 }}>
            <Row><LogOut size={18} color={colors.red} /><T bold style={{ color: colors.red }}>Log out</T></Row>
          </Card>
        </>
      )}

      {isEmployee && <IdCardSheet visible={idOpen} profile={idProfile} onClose={() => setIdOpen(false)} />}
    </Screen>
  );
}

const tile = {
  width: '31%', flexGrow: 1, maxWidth: '33%', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 6,
  backgroundColor: colors.white, borderRadius: 16, borderWidth: 1, borderColor: colors.border,
};
