// Port of PortalLunchPage.jsx — menu for the coming working days + Eating / Not eating.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Lock, UtensilsCrossed } from 'lucide-react-native';
import { getLunch, setLunchAttendance } from '../../portal/api/portalEmployee';
import { Card, Empty, ErrorBox, Loading, Row, Screen, Sub, T, useAsync } from '../../components/ui';
import LunchToggle from '../../components/LunchToggle';
import LunchCreditsCard from '../../components/LunchCreditsCard';
import { colors } from '../../theme';
import { errMsg } from '../../utils/format';

const fmtDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });

export default function LunchScreen() {
  const { data, setData, loading, error, reload, refreshing, refresh } = useAsync(() => getLunch(6));
  const [busyDate, setBusyDate] = useState('');
  const [rowError, setRowError] = useState({});

  async function answer(day, attending) {
    setBusyDate(day.date);
    setRowError((e) => ({ ...e, [day.date]: '' }));
    try {
      const r = await setLunchAttendance(day.date, attending);
      setData((d) => ({ ...d, days: d.days.map((x) => (x.date === day.date ? { ...x, attending: r.attending, answered: true } : x)) }));
    } catch (err) {
      setRowError((e) => ({ ...e, [day.date]: errMsg(err, 'Could not save.') }));
    } finally {
      setBusyDate('');
    }
  }

  if (loading) return <Loading />;
  const days = data?.days || [];
  const eating = days.filter((d) => d.attending && !d.noLunch).length;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <ErrorBox message={error} onRetry={reload} />
      {data && !data.settings.enabled ? <Empty text="Office lunch booking is turned off right now." /> : null}
      {data?.settings.enabled ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.forest, borderRadius: 16, padding: 14, marginBottom: 14 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
              <UtensilsCrossed size={18} color={colors.forest} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>Eating on {eating} of {days.length} days</Text>
              <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 12 }}>Today&apos;s answer can be changed until {data.settings.cutoffTime}.</Text>
            </View>
          </View>
          {days.map((day) => (
            <Card key={day.date} style={{ marginBottom: 12 }}>
              <Row between style={{ marginBottom: 8 }}>
                <Row gap={6}>
                  <T bold>{fmtDay(day.date)}</T>
                  {day.date === data.today ? (
                    <View style={{ backgroundColor: colors.lime, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: colors.forest }}>TODAY</Text>
                    </View>
                  ) : null}
                </Row>
                {day.locked && !day.noLunch ? <Lock size={13} color={colors.faint} /> : null}
              </Row>
              {day.noLunch ? (
                <Sub>No office lunch.{day.note ? ` ${day.note}` : ''}</Sub>
              ) : (
                <>
                  {day.items.length ? day.items.map((it) => (
                    <Row key={it} gap={8} style={{ marginBottom: 4 }}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.forest }} />
                      <T>{it}</T>
                    </Row>
                  )) : <Sub>Menu not posted yet</Sub>}
                  {day.note ? <Sub style={{ marginTop: 2 }}>{day.note}</Sub> : null}
                  <View style={{ marginTop: 10 }}>
                    <LunchToggle attending={day.attending} disabled={day.locked} busy={busyDate === day.date} onChange={(v) => answer(day, v)} />
                  </View>
                  {rowError[day.date] ? <Text style={{ color: colors.red, fontSize: 12, marginTop: 6 }}>{rowError[day.date]}</Text> : null}
                </>
              )}
            </Card>
          ))}
        </>
      ) : null}
      <LunchCreditsCard key={refreshing ? 'r' : 'n'} />
    </Screen>
  );
}
