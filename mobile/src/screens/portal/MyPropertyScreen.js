import { View } from 'react-native';
import { getPortalProperties } from '../../portal/api/portalProperties';
import { Card, Empty, ErrorBox, H2, Loading, Row, Screen, Sub, T, useAsync } from '../../components/ui';
import { money } from '../../utils/format';

export default function MyPropertyScreen() {
  const { data, loading, error, refreshing, refresh, reload } = useAsync(getPortalProperties);
  if (loading) return <Loading text="Loading your property records…" />;

  const flats = data?.flats || [];
  const lands = data?.lands || [];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <ErrorBox message={error} onRetry={reload} />
      <Card style={{ marginBottom: 12 }}>
        <H2>My Flat / Installments / Dues</H2>
        <Sub>Paid {money(data?.totals?.paid)} · Due {money(data?.totals?.due)}</Sub>
      </Card>
      {!flats.length && !lands.length ? <Empty text="No flat or land sales are linked to this account yet." /> : null}
      {flats.map((sale) => (
        <Card key={`flat-${sale.id}`} style={{ marginBottom: 12 }}>
          <T bold>{sale.unit || sale.code}</T>
          <Sub>{sale.projectName || 'Project'} · {sale.status}</Sub>
          <Row gap={12} style={{ marginTop: 8 }}>
            <Sub>Paid {money(sale.paid)}</Sub>
            <Sub>Due {money(sale.due)}</Sub>
          </Row>
          {(sale.installments || []).map((row) => (
            <View key={row.id} style={{ marginTop: 8 }}>
              <T>{row.type} · {row.date || '—'}</T>
              <Sub>{money(row.recovered)} paid · {money(row.due)} due</Sub>
            </View>
          ))}
        </Card>
      ))}
      {lands.map((sale) => (
        <Card key={`land-${sale.id}`} style={{ marginBottom: 12 }}>
          <T bold>{sale.unit || sale.code}</T>
          <Sub>{sale.projectName || 'Land'} · {sale.status}</Sub>
          <Sub>Received {money(sale.paid)} · Due {money(sale.due)}</Sub>
        </Card>
      ))}
    </Screen>
  );
}
