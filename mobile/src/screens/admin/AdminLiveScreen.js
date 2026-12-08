// Admin Live Control Center (native). Same data as the web page /admin/live:
// pending approvals, today's attendance (in / out / hours), expenses, money in
// vs out, daily report and database backup. Refreshes every 30 s while open.
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  ShieldCheck, UserCheck, Timer, Wallet, Activity, ChevronLeft, ChevronRight, Bell, Database, Send, LayoutGrid,
} from 'lucide-react-native';
import { getLiveSnapshot, getReportPreview, sendDailyReport, startBackup, sendTestPush } from '../../api/adminLive';
import { Badge, Button, Card, ErrorBox, Loading, Row, Screen, Segmented, Sub, T, Empty, useAsync } from '../../components/ui';
import { colors, radius } from '../../theme';
import { money, errMsg } from '../../utils/format';

const TZ = 'Asia/Dhaka';
const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const shift = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const time = (d) => (d ? new Date(d).toLocaleTimeString('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }) : '—');
const hrs = (m) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : '—');
const TONE = {
  Working: [colors.forest, colors.lime], Present: [colors.emerald, colors.emeraldSoft], Absent: [colors.red, colors.redSoft],
  Leave: [colors.amber, colors.amberSoft], Off: [colors.muted, colors.bg], Holiday: [colors.muted, colors.bg],
  approved: [colors.emerald, colors.emeraldSoft], pending: [colors.amber, colors.amberSoft], rejected: [colors.red, colors.redSoft],
};

function Kpi({ icon: Icon, label, value, sub, onPress, tone = colors.forestSoft }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.kpi, pressed && { opacity: 0.8 }]}>
      <View style={[st.kpiIcon, { backgroundColor: tone }]}><Icon size={16} color={colors.forest} /></View>
      <Text style={st.kpiLabel}>{label}</Text>
      <Text style={st.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={st.kpiSub} numberOfLines={1}>{sub}</Text> : null}
    </Pressable>
  );
}

export default function AdminLiveScreen({ navigation }) {
  const [date, setDate] = useState(todayDhaka());
  const [tab, setTab] = useState('attendance');
  const { data, error, refreshing, refresh, reload } = useAsync(() => getLiveSnapshot(date), [date]);
  const snap = data && data.attendance ? data : null;
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState('');
  const isToday = date === todayDhaka();

  useFocusEffect(useCallback(() => {
    if (!isToday) return undefined;
    const id = setInterval(reload, 30000);
    return () => clearInterval(id);
  }, [isToday, reload]));
  useEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Row gap={18}>
          <Pressable hitSlop={10} onPress={() => navigation.navigate('AdminNotifications')}><Bell size={20} color={colors.text2} /></Pressable>
          <Pressable hitSlop={10} onPress={() => navigation.navigate('StaffHome')}><LayoutGrid size={20} color={colors.text2} /></Pressable>
        </Row>
      ),
    });
  }, [navigation]);
  useEffect(() => {
    if (tab !== 'report') return;
    getReportPreview(date)
      .then((r) => setReport({ ...r, key: date }))
      .catch((e) => setReport({ text: errMsg(e), key: date }));
  }, [tab, date]);

  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (e) { Alert.alert('Could not finish', errMsg(e)); } finally { setBusy(''); }
  };

  if (!snap && !error) return <Loading text="Loading live view…" />;
  const a = snap?.attendance?.summary || {};
  const p = snap?.approvals || {};
  const m = snap?.money || {};

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} style={{ backgroundColor: colors.cream }}>
      <Row between style={{ marginBottom: 12 }}>
        <Pressable hitSlop={10} onPress={() => setDate(shift(date, -1))} style={st.dayBtn}><ChevronLeft size={18} color={colors.forest} /></Pressable>
        <View style={{ alignItems: 'center' }}>
          <T bold>{isToday ? 'Today' : date}</T>
          <Sub>{isToday ? 'Live · updates every 30 s' : 'Past day'}</Sub>
        </View>
        <Pressable hitSlop={10} disabled={isToday} onPress={() => setDate(shift(date, 1))} style={[st.dayBtn, isToday && { opacity: 0.3 }]}><ChevronRight size={18} color={colors.forest} /></Pressable>
      </Row>
      <ErrorBox message={error} onRetry={reload} />
      {snap && (
        <>
          <Pressable onPress={() => navigation.navigate('AdminApprovals')} style={({ pressed }) => [st.approvals, pressed && { opacity: 0.9 }]}>
            <View style={st.approvalsIcon}><ShieldCheck size={22} color={colors.forest} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.white, fontSize: 13, fontWeight: '600' }}>Pending approvals</Text>
              <Text style={{ color: colors.lime, fontSize: 24, fontWeight: '800' }}>{p.countExcludingPayroll || 0}</Text>
              <Text style={{ color: '#cfe3da', fontSize: 12 }}>{p.urgent ? `${p.urgent} urgent · ` : ''}{money(p.totalAmount)}</Text>
            </View>
            <Text style={{ color: colors.white, fontWeight: '700' }}>Review ›</Text>
          </Pressable>
          <View style={st.grid}>
            <Kpi icon={UserCheck} label="Present" value={`${a.present}/${a.totalEmployees}`} sub={`${a.working || 0} working · ${a.late} late · ${a.absent} absent`} onPress={() => setTab('attendance')} />
            <Kpi icon={Timer} label="Work hours" value={hrs(a.totalWorkedMinutes)} sub={`Avg ${hrs(a.avgWorkedMinutes)}`} onPress={() => setTab('attendance')} />
            <Kpi icon={Wallet} label="Expenses" value={money(snap.expenses.total)} sub={`${snap.expenses.count} entries`} onPress={() => setTab('expenses')} tone={colors.redSoft} />
            <Kpi icon={Activity} label="Net today" value={money(m.today.net)} sub={`In ${money(m.today.in)} · Out ${money(m.today.out)}`} onPress={() => setTab('money')} tone={colors.lime} />
          </View>

          <Segmented accent={colors.forest} value={tab} onChange={setTab} options={[['attendance', 'Attendance'], ['expenses', 'Expenses'], ['money', 'Money'], ['report', 'Report & backup']]} />

          {tab === 'attendance' && (
            snap.attendance.rows.length === 0 ? <Empty text="No employees" /> : snap.attendance.rows.map((r) => (
              <Card key={r.employeeId} style={{ marginBottom: 8 }}>
                <Row between>
                  <View style={{ flex: 1 }}>
                    <T bold numberOfLines={1}>{r.name}</T>
                    <Sub>In {time(r.checkInAt)} · Out {r.checkOutAt ? time(r.checkOutAt) : r.missingCheckout ? 'missing' : '—'} · {hrs(r.workedMinutes)}</Sub>
                  </View>
                  <Row gap={4}>
                    {r.late ? <Badge label="Late" tone={TONE.pending} /> : null}
                    <Badge label={r.status === 'Working' ? 'Working' : r.status} tone={TONE[r.status]} />
                  </Row>
                </Row>
              </Card>
            ))
          )}

          {tab === 'expenses' && (
            <>
              <Card style={{ marginBottom: 8 }}><Row between><T bold>Total</T><T bold>{money(snap.expenses.total)}</T></Row><Sub>Approved {money(snap.expenses.approved)} · Pending {money(snap.expenses.pending)}</Sub></Card>
              {snap.expenses.rows.length === 0 ? <Empty text="No expenses this day" /> : snap.expenses.rows.map((r) => (
                <Card key={r.key} style={{ marginBottom: 8 }}>
                  <Row between><T bold numberOfLines={1} style={{ flex: 1 }}>{r.title}</T><T bold>{money(r.amount)}</T></Row>
                  <Row between><Sub numberOfLines={1} style={{ flex: 1 }}>{r.reference} · {r.category} · {r.addedBy || '—'}</Sub><Badge label={r.status} tone={TONE[r.status]} /></Row>
                </Card>
              ))}
            </>
          )}

          {tab === 'money' && (
            <>
              <Card style={{ marginBottom: 8 }}>
                <T bold>Today</T>
                <Row between style={{ marginTop: 6 }}><Sub>Money in</Sub><T bold style={{ color: colors.emerald }}>{money(m.today.in)}</T></Row>
                <Row between><Sub>Money out</Sub><T bold style={{ color: colors.red }}>{money(m.today.out)}</T></Row>
                <Row between><Sub>Net</Sub><T bold>{money(m.today.net)}</T></Row>
              </Card>
              <Card style={{ marginBottom: 8 }}>
                <T bold>This month ({m.month.from} to {m.month.to})</T>
                <Row between style={{ marginTop: 6 }}><Sub>Money in</Sub><T bold style={{ color: colors.emerald }}>{money(m.month.in)}</T></Row>
                <Row between><Sub>Money out</Sub><T bold style={{ color: colors.red }}>{money(m.month.out)}</T></Row>
                <Row between><Sub>Net</Sub><T bold>{money(m.month.net)}</T></Row>
              </Card>
              {(m.today.rows || []).map((r) => (
                <Card key={r.key} style={{ marginBottom: 8 }}>
                  <Row between>
                    <T numberOfLines={1} style={{ flex: 1 }}>{r.description}</T>
                    <T bold style={{ color: r.direction === 'in' ? colors.emerald : colors.red }}>{r.direction === 'in' ? '+' : '−'}{money(r.amount)}</T>
                  </Row>
                  <Sub>{r.label} · {r.reference || '—'}</Sub>
                </Card>
              ))}
            </>
          )}

          {tab === 'report' && (
            <>
              <Card style={{ marginBottom: 10 }}>
                <T bold>Daily report</T>
                <Sub>Sent automatically every evening to the admin (email, WhatsApp, this app).</Sub>
                <Row style={{ marginTop: 10, flexWrap: 'wrap' }}>
                  <Button small title="Send now" icon={<Send size={14} color={colors.white} />} style={{ backgroundColor: colors.forest, borderColor: colors.forest }} loading={busy === 'send'}
                    onPress={() => run('send', async () => {
                      const r = await sendDailyReport(date);
                      Alert.alert('Daily report', `Email: ${r.email}\nWhatsApp: ${Array.isArray(r.whatsapp) ? r.whatsapp.map((x) => (x.ok ? 'sent' : x.skipped || x.error)).join(', ') : r.whatsapp}\nApp: ${typeof r.push === 'object' ? (r.push.skipped || `${r.push.sent} phone(s)`) : r.push}`);
                    })} />
                  <Button small variant="outline" title="Test alarm" icon={<Bell size={14} color={colors.text2} />} loading={busy === 'push'}
                    onPress={() => run('push', async () => {
                      const r = await sendTestPush(true);
                      Alert.alert('Test alert', r.skipped ? r.skipped : `Sent to ${r.sent} phone(s)`);
                    })} />
                  <Button small variant="outline" title="Backup now" icon={<Database size={14} color={colors.text2} />} loading={busy === 'backup'}
                    onPress={() => run('backup', async () => {
                      await startBackup();
                      Alert.alert('Backup started', 'The database backup is running on the server. See the list on the web page (Live Control Center > Backups).');
                    })} />
                </Row>
              </Card>
              <Card>
                {report?.key !== date ? <Sub>Loading preview…</Sub> : <Text selectable style={st.report}>{String(report.text || '').replace(/\*/g, '')}</Text>}
              </Card>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  dayBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  approvals: { backgroundColor: colors.forest, borderRadius: radius.lg, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  approvalsIcon: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpi: { width: '48%', flexGrow: 1, backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12 },
  kpiIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  kpiLabel: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  kpiValue: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 2 },
  kpiSub: { fontSize: 11, color: colors.muted },
  report: { fontSize: 13, lineHeight: 19, color: colors.text2 },
});
