// Admin notifications (the same list as the bell on the web topbar).
import { useEffect } from 'react';
import { View } from 'react-native';
import { getStaffNotifications, markStaffNotificationsRead } from '../../api/adminLive';
import { Card, Empty, ErrorBox, List, Loading, Sub, T, useAsync } from '../../components/ui';
import { colors } from '../../theme';
import { fmtDateTime } from '../../utils/format';

export default function AdminNotificationsScreen({ navigation }) {
  const { data, loading, error, refreshing, refresh, reload } = useAsync(getStaffNotifications);
  useEffect(() => { markStaffNotificationsRead().catch(() => {}); }, []);
  if (loading) return <Loading />;
  const list = Array.isArray(data) ? data : [];
  return (
    <List
      data={list}
      refreshing={refreshing}
      onRefresh={refresh}
      header={<ErrorBox message={error} onRetry={reload} />}
      empty={<Empty text="No notifications" />}
      renderItem={({ item: n }) => (
        <Card style={n.read === false ? { borderColor: colors.forest } : null} onPress={/Request$|Requisition/.test(n.type || '') ? () => navigation.navigate('AdminTabs', { screen: 'AdminApprovals' }) : undefined}>
          <T>{n.message}</T>
          <View style={{ height: 4 }} />
          <Sub>{fmtDateTime(n.createdAt)}</Sub>
        </Card>
      )}
    />
  );
}
