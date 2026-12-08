// Admin · Notifications (same list as the bell on the web). Tap a request to open Approvals.
import { useEffect } from 'react';
import { View } from 'react-native';
import { Bell, BellOff, FileText } from 'lucide-react-native';
import { getStaffNotifications, markStaffNotificationsRead } from '../../api/adminLive';
import { useAsync } from '../../components/ui';
import { K, TINT, Page, Group, ListRow, IconTile, EmptyState, ErrorLine, Skeleton, typeLook, when } from './kit';

const isRequest = (t) => /Request$|Requisition|Expense|Voucher|Leave|Advance|Correction|Lunch|Budget/.test(t || '');

export default function AdminNotificationsScreen({ navigation }) {
  const { data, error, refreshing, refresh, reload } = useAsync(getStaffNotifications);
  useEffect(() => { markStaffNotificationsRead().catch(() => {}); }, []);
  const list = Array.isArray(data) ? data : null;
  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      <ErrorLine message={error} onRetry={reload} />
      {!list ? <Skeleton rows={6} /> : list.length === 0 ? <EmptyState icon={BellOff} title="No notifications" tint={TINT.slate} /> : (
        <Group>
          {list.map((n) => {
            const l = typeLook(n.type);
            const icon = l.Icon === FileText ? Bell : l.Icon;
            const go = isRequest(n.type) ? () => navigation.navigate('AdminTabs', { screen: 'AdminApprovals' }) : undefined;
            return (
              <ListRow key={n.id} leading={<IconTile icon={icon} tint={l.Icon === FileText ? TINT.sky : l.tint} />}
                title={n.message} titleLines={2} subtitle={when(n.createdAt)} onPress={go}
                right={n.read === false ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: K.forest }} /> : null} />
            );
          })}
        </Group>
      )}
    </Page>
  );
}
