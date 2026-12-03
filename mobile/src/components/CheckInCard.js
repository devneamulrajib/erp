// Port of portal/components/CheckInCard.jsx — same "Today's attendance / Mark Present" design as the web portal.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';
import { CheckCircle2, Fingerprint, LogOut } from 'lucide-react-native';
import { getTodayAttendance, checkInAttendance } from '../portal/api/portalEmployee';
import { checkOutAttendance, fmtTime } from '../portal/api/portalTasks';
import { Card, ErrorBox, Sub, T } from './ui';
import { colors } from '../theme';
import { errMsg } from '../utils/format';

export default function CheckInCard({ onChange }) {
  const [today, setToday] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => getTodayAttendance().then(setToday).catch(() => setError("Could not load today's status.")), []);
  useEffect(() => { load(); }, [load]);

  async function run(fn, fallback) {
    setBusy(true);
    setError('');
    try { await fn(); await load(); onChange?.(); } catch (err) { setError(errMsg(err, fallback)); } finally { setBusy(false); }
  }

  const dateLabel = today?.date
    ? new Date(`${today.date}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' })
    : new Date().toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
  const status = today?.status;

  return (
    <Card style={{ marginBottom: 14, padding: 16 }}>
      <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: colors.faint, marginBottom: 4 }}>TODAY&apos;S ATTENDANCE</Text>
      <Text style={{ fontSize: 14, color: colors.muted, marginBottom: 14 }}>{dateLabel}</Text>
      <ErrorBox message={error} />

      {status === 'Present' ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={20} color={colors.emerald} />
            <Text style={{ color: colors.emerald, fontWeight: '700', fontSize: 14 }}>You&apos;re marked present today</Text>
          </View>
          <Sub>
            In: <T bold>{fmtTime(today.checkInAt)}</T>
            {today.checkOutAt ? <Sub>  ·  Out: <T bold>{fmtTime(today.checkOutAt)}</T></Sub> : null}
          </Sub>
          {!today.checkOutAt && (
            <Pressable
              disabled={busy}
              onPress={() => Alert.alert('Check out for today?', 'Any running task timer will be stopped.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Check out', onPress: () => run(checkOutAttendance, 'Could not check out. Please try again.') },
              ])}
              style={({ pressed }) => [btn, { backgroundColor: colors.white, borderWidth: 1, borderColor: '#cbd5e1' }, (pressed || busy) && { opacity: 0.7 }]}
            >
              {busy ? <ActivityIndicator color={colors.text2} /> : <LogOut size={18} color={colors.text2} />}
              <Text style={{ color: colors.text2, fontWeight: '700', fontSize: 14 }}>{busy ? 'Please wait…' : 'Check out'}</Text>
            </Pressable>
          )}
        </View>
      ) : status ? (
        <T>Today is recorded as <T bold>{status}</T>.</T>
      ) : today?.weeklyOff ? (
        <T>Today is your weekly off day.</T>
      ) : (
        <Pressable
          disabled={busy || !today}
          onPress={() => run(checkInAttendance, 'Could not mark attendance. Please try again.')}
          style={({ pressed }) => [btn, { backgroundColor: colors.forest }, (pressed || busy || !today) && { opacity: 0.75 }]}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Fingerprint size={18} color="#fff" />}
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{busy ? 'Marking…' : 'Mark Present'}</Text>
        </Pressable>
      )}
    </Card>
  );
}

const btn = { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 15 };
