// Dashboard card: next working day's lunch menu + Eating / Not eating (port of web LunchTodayCard.jsx).
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ArrowRight, Lock, UtensilsCrossed } from 'lucide-react-native';
import { getLunch, setLunchAttendance } from '../portal/api/portalEmployee';
import { Card, Row, Sub, T } from './ui';
import LunchToggle from './LunchToggle';
import { colors } from '../theme';
import { errMsg } from '../utils/format';

const fmtDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });

export default function LunchCard({ onOpen }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let alive = true;
    getLunch(1).then((d) => alive && setData(d)).catch(() => alive && setData(null));
    return () => { alive = false; };
  }, []));

  const day = data?.days?.[0];
  if (!data?.settings?.enabled || !day) return null;
  const isToday = day.date === data.today;

  async function answer(attending) {
    setBusy(true);
    setError('');
    try {
      const r = await setLunchAttendance(day.date, attending);
      setData((d) => ({ ...d, days: [{ ...day, attending: r.attending, answered: true }] }));
    } catch (err) {
      setError(errMsg(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ marginBottom: 14, padding: 16 }}>
      <Row between style={{ alignItems: 'flex-start', marginBottom: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: colors.faint, marginBottom: 4 }}>{isToday ? "TODAY'S LUNCH" : 'NEXT LUNCH'}</Text>
          <Sub>{fmtDay(day.date)}</Sub>
        </View>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
          <UtensilsCrossed size={17} color={colors.forest} />
        </View>
      </Row>
      {day.noLunch ? (
        <T>No office lunch on this day.{day.note ? ` ${day.note}` : ''}</T>
      ) : (
        <>
          {day.items.length ? <T bold>{day.items.join(' · ')}</T> : <Sub>Menu not posted yet</Sub>}
          {day.note ? <Sub style={{ marginTop: 2 }}>{day.note}</Sub> : null}
          <View style={{ marginTop: 12 }}>
            <LunchToggle attending={day.attending} disabled={day.locked} busy={busy} onChange={answer} />
          </View>
          <Row gap={4} style={{ marginTop: 8 }}>
            {day.locked ? <Lock size={11} color={colors.faint} /> : null}
            <Sub style={{ fontSize: 11 }}>
              {day.locked
                ? `Closed for changes${isToday ? ` (cut-off ${data.settings.cutoffTime})` : ''}`
                : `${day.answered ? 'Saved.' : data.settings.defaultAttending ? 'Counted as eating unless you change it.' : 'Counted as not eating unless you change it.'}${isToday ? ` Change before ${data.settings.cutoffTime}.` : ''}`}
            </Sub>
          </Row>
        </>
      )}
      {error ? <Text style={{ color: colors.red, fontSize: 12, marginTop: 6 }}>{error}</Text> : null}
      <Pressable onPress={onOpen} style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.borderLight }}>
        <Row between><T small bold style={{ color: colors.text2 }}>This week&apos;s menu</T><ArrowRight size={14} color={colors.muted} /></Row>
      </Pressable>
    </Card>
  );
}
