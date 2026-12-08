// Admin Reports (native): daily report, office report for a period and a cash
// book (opening balance, cash in / out, running balance, closing balance).
// Every report downloads as an A4 PDF (server builds it) and opens the share sheet.
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Download, Send, Bell, Database, UserCheck, Timer, Wallet, Activity, ArrowDownLeft, ArrowUpRight, BookOpen,
} from 'lucide-react-native';
import {
  getLiveSnapshot, getOfficeReport, getCashBook, sendDailyReport, sendTestPush, startBackup,
  downloadDailyReportPdf, downloadOfficeReportPdf, downloadCashBookPdf,
} from '../../api/adminLive';
import { Button, Card, DateField, Empty, ErrorBox, Loading, ProgressBar, Row, Screen, Segmented, Sub, T, useAsync } from '../../components/ui';
import { colors, radius } from '../../theme';
import { money, errMsg } from '../../utils/format';

const TZ = 'Asia/Dhaka';
const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const shift = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const hrs = (m) => (m ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : '0h');
const dShort = (v) => new Date(v).toLocaleDateString('en-GB', { timeZone: TZ, day: '2-digit', month: 'short' });
const FOREST_BTN = { backgroundColor: colors.forest, borderColor: colors.forest };

function presets() {
  const t = todayDhaka();
  const first = `${t.slice(0, 7)}-01`;
  const lastMonthEnd = shift(first, -1);
  return [
    ['month', 'This month', first, t],
    ['last', 'Last month', `${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd],
    ['7d', 'Last 7 days', shift(t, -6), t],
    ['today', 'Today', t, t],
  ];
}

function Kpi({ icon: Icon, label, value, sub, tone = colors.forestSoft }) {
  return (
    <View style={st.kpi}>
      <View style={[st.kpiIcon, { backgroundColor: tone }]}><Icon size={16} color={colors.forest} /></View>
      <Text style={st.kpiLabel}>{label}</Text>
      <Text style={st.kpiValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={st.kpiSub} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

function Chips({ value, onPick }) {
  return (
    <Row gap={6} style={{ flexWrap: 'wrap', marginBottom: 10 }}>
      {presets().map(([key, label, from, to]) => {
        const active = value.from === from && value.to === to;
        return (
          <Pressable key={key} onPress={() => onPick({ from, to })} style={[st.chip, active && st.chipOn]}>
            <Text style={[st.chipText, active && { color: colors.forest }]}>{label}</Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

function RangePicker({ range, setRange }) {
  const today = todayDhaka();
  const max = new Date(`${today}T00:00:00`);
  return (
    <>
      <Row gap={10}>
        <DateField label="From" value={range.from} maximumDate={max} onChange={(from) => setRange((r) => ({ ...r, from }))} />
        <DateField label="To" value={range.to} maximumDate={max} onChange={(to) => setRange((r) => ({ ...r, to }))} />
      </Row>
      <Chips value={range} onPick={setRange} />
    </>
  );
}

function SectionTitle({ children, right }) {
  return (
    <Row between style={{ marginTop: 6, marginBottom: 8 }}>
      <Text style={st.section}>{children}</Text>
      {right}
    </Row>
  );
}

/* ------------------------------ daily ------------------------------ */
function DailyReport({ run, busy, nonce }) {
  const [date, setDate] = useState(todayDhaka());
  const { data, error, reload } = useAsync(() => getLiveSnapshot(date), [date, nonce]);
  const snap = data && data.date === date ? data : null;
  const a = snap?.attendance?.summary || {};
  const m = snap?.money?.today || {};
  return (
    <>
      <Sub style={{ marginBottom: 10 }}>One page for one day: attendance, hours, expenses, money and pending approvals. Sent to you automatically every evening.</Sub>
      <DateField label="Report date" value={date} maximumDate={new Date(`${todayDhaka()}T00:00:00`)} onChange={setDate} />
      <Row gap={6} style={{ marginBottom: 12 }}>
        <Pressable onPress={() => setDate(todayDhaka())} style={[st.chip, date === todayDhaka() && st.chipOn]}><Text style={st.chipText}>Today</Text></Pressable>
        <Pressable onPress={() => setDate(shift(todayDhaka(), -1))} style={[st.chip, date === shift(todayDhaka(), -1) && st.chipOn]}><Text style={st.chipText}>Yesterday</Text></Pressable>
      </Row>
      <Button title="Download PDF" icon={<Download size={16} color={colors.white} />} style={FOREST_BTN} loading={busy === 'daily-pdf'}
        onPress={() => run('daily-pdf', () => downloadDailyReportPdf(date))} />
      <View style={{ height: 8 }} />
      <Button variant="outline" title="Send to admin now (email / WhatsApp / app)" icon={<Send size={15} color={colors.text2} />} loading={busy === 'send'}
        onPress={() => run('send', async () => {
          const r = await sendDailyReport(date);
          const wa = Array.isArray(r.whatsapp) ? r.whatsapp.map((x) => (x.ok ? 'sent' : x.skipped || x.error)).join(', ') : r.whatsapp;
          const push = typeof r.push === 'object' ? (r.push.skipped || `${r.push.sent} phone(s)`) : r.push;
          Alert.alert('Daily report', `Email: ${r.email}\nWhatsApp: ${wa}\nApp: ${push}`);
        })} />
      <View style={{ height: 14 }} />
      <ErrorBox message={error} onRetry={reload} />
      {!snap && !error ? <Loading text="Loading day…" /> : null}
      {snap ? (
        <View style={st.grid}>
          <Kpi icon={UserCheck} label="Present" value={`${a.present}/${a.totalEmployees}`} sub={`${a.absent} absent · ${a.late} late`} />
          <Kpi icon={Timer} label="Work hours" value={hrs(a.totalWorkedMinutes)} sub={`Avg ${hrs(a.avgWorkedMinutes)}`} />
          <Kpi icon={Wallet} label="Expenses" value={money(snap.expenses.total)} sub={`${snap.expenses.count} entries`} tone={colors.redSoft} />
          <Kpi icon={Activity} label="Net" value={money(m.net)} sub={`In ${money(m.in)} · Out ${money(m.out)}`} tone={colors.lime} />
        </View>
      ) : null}
      <Card style={{ marginTop: 4 }}>
        <T bold>Tools</T>
        <Sub>Check that alerts ring on this phone, or take a database backup now.</Sub>
        <Row style={{ marginTop: 10, flexWrap: 'wrap' }}>
          <Button small variant="outline" title="Test alarm" icon={<Bell size={14} color={colors.text2} />} loading={busy === 'push'}
            onPress={() => run('push', async () => { const r = await sendTestPush(true); Alert.alert('Test alert', r.skipped ? r.skipped : `Sent to ${r.sent} phone(s)`); })} />
          <Button small variant="outline" title="Backup now" icon={<Database size={14} color={colors.text2} />} loading={busy === 'backup'}
            onPress={() => run('backup', async () => { await startBackup(); Alert.alert('Backup started', 'The database backup is running on the server. It is also taken automatically every night.'); })} />
        </Row>
      </Card>
    </>
  );
}

/* ------------------------------ office ------------------------------ */
function OfficeReport({ range, setRange, run, busy, nonce }) {
  const { data, error, reload, refreshing } = useAsync(() => getOfficeReport(range.from, range.to), [range.from, range.to, nonce]);
  const r = data && data.attendance ? data : null;
  const a = r?.attendance?.summary || {};
  const maxCat = Math.max(1, ...(r?.expenses?.byCategory || []).map((c) => c.amount));
  return (
    <>
      <Sub style={{ marginBottom: 10 }}>Office summary for a period: attendance per employee, hours, expenses by category and money in / out.</Sub>
      <RangePicker range={range} setRange={setRange} />
      <Button title="Download PDF" icon={<Download size={16} color={colors.white} />} style={FOREST_BTN} loading={busy === 'office-pdf'}
        onPress={() => run('office-pdf', () => downloadOfficeReportPdf(range.from, range.to))} />
      <View style={{ height: 14 }} />
      <ErrorBox message={error} onRetry={reload} />
      {!r && !error ? <Loading text="Building report…" /> : null}
      {r ? (
        <View style={{ opacity: refreshing ? 0.6 : 1 }}>
          <View style={st.grid}>
            <Kpi icon={UserCheck} label="Attendance" value={`${a.attendanceRate}%`} sub={`${r.workDays} working days · ${a.lateDays} late`} />
            <Kpi icon={Timer} label="Work hours" value={hrs(a.totalWorkedMinutes)} sub={`Avg ${hrs(a.avgPerPresentDay)} / day`} />
            <Kpi icon={Wallet} label="Expenses" value={money(r.expenses.total)} sub={`Pending ${money(r.expenses.pending)}`} tone={colors.redSoft} />
            <Kpi icon={Activity} label="Net" value={money(r.money.net)} sub={`In ${money(r.money.in)} · Out ${money(r.money.out)}`} tone={colors.lime} />
          </View>

          <SectionTitle>Attendance by employee</SectionTitle>
          {r.attendance.rows.length === 0 ? <Empty text="No active employees" /> : r.attendance.rows.map((e) => (
            <Card key={e.employeeId} style={{ marginBottom: 8 }}>
              <Row between>
                <View style={{ flex: 1 }}>
                  <T bold numberOfLines={1}>{e.name}</T>
                  <Sub numberOfLines={1}>{e.designation || '—'}</Sub>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T bold>{hrs(e.workedMinutes)}</T>
                  <Sub>{e.attendanceRate}% present</Sub>
                </View>
              </Row>
              <View style={{ marginTop: 8 }}><ProgressBar value={e.attendanceRate} color={colors.forest} /></View>
              <Row gap={12} style={{ marginTop: 6 }}>
                <Sub>Present {e.present}</Sub><Sub style={{ color: e.absent ? colors.red : colors.muted }}>Absent {e.absent}</Sub><Sub>Leave {e.leave}</Sub><Sub style={{ color: e.late ? colors.amber : colors.muted }}>Late {e.late}</Sub>
              </Row>
            </Card>
          ))}

          <SectionTitle>Expenses by category</SectionTitle>
          <Card style={{ marginBottom: 12 }}>
            {r.expenses.byCategory.length === 0 ? <Sub>No expenses in this period.</Sub> : r.expenses.byCategory.map((c) => (
              <View key={c.category} style={{ marginBottom: 10 }}>
                <Row between><T numberOfLines={1} style={{ flex: 1 }}>{c.category}</T><T bold>{money(c.amount)}</T></Row>
                <View style={{ marginTop: 4 }}><ProgressBar value={(c.amount / maxCat) * 100} color={colors.red} /></View>
              </View>
            ))}
            <Row between style={st.totalRow}><T bold>Total</T><T bold>{money(r.expenses.total)}</T></Row>
          </Card>

          <SectionTitle>Money in / out</SectionTitle>
          <Card>
            {r.money.byType.length === 0 ? <Sub>No money movement in this period.</Sub> : r.money.byType.map((b) => (
              <Row key={b.label} between style={{ paddingVertical: 6 }}>
                <Sub style={{ flex: 1 }}>{b.label} ({b.count})</Sub>
                <T bold style={{ color: b.direction === 'in' ? colors.emerald : colors.red }}>{b.direction === 'in' ? '+' : '−'}{money(b.amount)}</T>
              </Row>
            ))}
            <Row between style={st.totalRow}><T bold>Net</T><T bold>{money(r.money.net)}</T></Row>
          </Card>
        </View>
      ) : null}
    </>
  );
}

/* ------------------------------ cash book ------------------------------ */
function CashBook({ range, setRange, run, busy, nonce }) {
  const { data, error, reload, refreshing } = useAsync(() => getCashBook(range.from, range.to), [range.from, range.to, nonce]);
  const cb = data && Array.isArray(data.entries) ? data : null;
  return (
    <>
      <Sub style={{ marginBottom: 10 }}>Cash book like the ledger khata: opening balance, every cash in and out, running balance and closing balance.</Sub>
      <RangePicker range={range} setRange={setRange} />
      <Button title="Download PDF" icon={<Download size={16} color={colors.white} />} style={FOREST_BTN} loading={busy === 'cb-pdf'}
        onPress={() => run('cb-pdf', () => downloadCashBookPdf(range.from, range.to))} />
      <View style={{ height: 14 }} />
      <ErrorBox message={error} onRetry={reload} />
      {!cb && !error ? <Loading text="Loading cash book…" /> : null}
      {cb ? (
        <View style={{ opacity: refreshing ? 0.6 : 1 }}>
          <View style={st.balance}>
            <Row between>
              <View>
                <Text style={st.balLabel}>Opening balance</Text>
                <Text style={st.balSmall}>{money(cb.opening)}</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={st.balLabel}>Closing balance</Text>
                <Text style={st.balBig}>{money(cb.closing)}</Text>
              </View>
            </Row>
            <Row between style={{ marginTop: 12 }}>
              <Row gap={6}><ArrowDownLeft size={14} color={colors.lime} /><Text style={st.balIn}>In {money(cb.totalIn)}</Text></Row>
              <Row gap={6}><ArrowUpRight size={14} color="#fecaca" /><Text style={st.balOut}>Out {money(cb.totalOut)}</Text></Row>
            </Row>
          </View>

          <View style={st.ledger}>
            <View style={[st.lRow, st.lHead]}>
              <Text style={[st.lDate, st.lHeadText]}>Date</Text>
              <Text style={[st.lPart, st.lHeadText]}>Particulars</Text>
              <Text style={[st.lAmt, st.lHeadText]}>In / Out</Text>
              <Text style={[st.lBal, st.lHeadText]}>Balance</Text>
            </View>
            <View style={[st.lRow, st.lShade]}>
              <Text style={st.lDate}>{dShort(`${cb.from}T12:00:00Z`)}</Text>
              <Text style={[st.lPart, { fontWeight: '700' }]}>Opening balance b/f</Text>
              <Text style={st.lAmt} />
              <Text style={[st.lBal, { fontWeight: '700' }]}>{money(cb.opening)}</Text>
            </View>
            {cb.entries.length === 0 ? (
              <View style={{ padding: 16, alignItems: 'center' }}><BookOpen size={20} color={colors.faint} /><Sub style={{ marginTop: 6 }}>No cash in or out in this period.</Sub></View>
            ) : cb.entries.map((e) => (
              <View key={e.key} style={st.lRow}>
                <Text style={st.lDate}>{dShort(e.date)}</Text>
                <View style={st.lPart}>
                  <Text style={st.lPartText} numberOfLines={2}>{e.particulars}</Text>
                  <Text style={st.lRef} numberOfLines={1}>{[e.reference, e.head].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text style={[st.lAmt, { color: e.cashIn ? colors.emerald : colors.red }]}>{e.cashIn ? `+${money(e.cashIn)}` : `−${money(e.cashOut)}`}</Text>
                <Text style={st.lBal}>{money(e.balance)}</Text>
              </View>
            ))}
            <View style={[st.lRow, st.lShade]}>
              <Text style={st.lDate} />
              <Text style={[st.lPart, { fontWeight: '700' }]}>Total in / out</Text>
              <View style={st.lAmt}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.emerald, textAlign: 'right' }}>+{money(cb.totalIn)}</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.red, textAlign: 'right' }}>−{money(cb.totalOut)}</Text>
              </View>
              <Text style={st.lBal} />
            </View>
            <View style={[st.lRow, st.lShade, { borderBottomWidth: 0 }]}>
              <Text style={st.lDate}>{dShort(`${cb.to}T12:00:00Z`)}</Text>
              <Text style={[st.lPart, { fontWeight: '700' }]}>Closing balance c/f</Text>
              <Text style={st.lAmt} />
              <Text style={[st.lBal, { fontWeight: '800', color: colors.forest }]}>{money(cb.closing)}</Text>
            </View>
          </View>
        </View>
      ) : null}
    </>
  );
}

export default function AdminReportsScreen() {
  const [tab, setTab] = useState('daily');
  const [range, setRange] = useState(() => ({ from: `${todayDhaka().slice(0, 7)}-01`, to: todayDhaka() }));
  const [busy, setBusy] = useState('');
  const [nonce, setNonce] = useState(0);
  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (e) { Alert.alert('Could not finish', errMsg(e, e?.message || 'Please try again.')); } finally { setBusy(''); }
  };
  const ordered = range.from <= range.to ? range : { from: range.to, to: range.from };
  const props = { range: ordered, setRange, run, busy, nonce };
  return (
    <Screen style={{ backgroundColor: colors.cream }} refreshing={false} onRefresh={() => setNonce((n) => n + 1)}>
      <Segmented accent={colors.forest} value={tab} onChange={setTab} options={[['daily', 'Daily report'], ['office', 'Office report'], ['cashbook', 'Cash book']]} />
      <View>
        {tab === 'daily' && <DailyReport {...props} />}
        {tab === 'office' && <OfficeReport {...props} />}
        {tab === 'cashbook' && <CashBook {...props} />}
      </View>
    </Screen>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpi: { width: '48%', flexGrow: 1, backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12 },
  kpiIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  kpiLabel: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  kpiValue: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 2 },
  kpiSub: { fontSize: 11, color: colors.muted },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  chipOn: { backgroundColor: colors.lime, borderColor: colors.lime },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text2 },
  section: { fontSize: 13, fontWeight: '800', color: colors.forest, textTransform: 'uppercase', letterSpacing: 0.6 },
  totalRow: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, marginTop: 4 },
  balance: { backgroundColor: colors.forest, borderRadius: radius.lg, padding: 16, marginBottom: 12 },
  balLabel: { color: '#cfe3da', fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  balSmall: { color: colors.white, fontSize: 16, fontWeight: '700', marginTop: 2 },
  balBig: { color: colors.lime, fontSize: 22, fontWeight: '800', marginTop: 2 },
  balIn: { color: colors.lime, fontSize: 13, fontWeight: '700' },
  balOut: { color: '#fecaca', fontSize: 13, fontWeight: '700' },
  ledger: { backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  lRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.borderLight, gap: 6 },
  lHead: { backgroundColor: colors.forest },
  lHeadText: { color: colors.white, fontWeight: '700', fontSize: 11 },
  lShade: { backgroundColor: colors.forestSoft },
  lDate: { width: 46, fontSize: 11, color: colors.muted },
  lPart: { flex: 1, fontSize: 12, color: colors.text },
  lPartText: { fontSize: 12, color: colors.text, fontWeight: '600' },
  lRef: { fontSize: 10, color: colors.muted, marginTop: 1 },
  lAmt: { width: 82, fontSize: 12, fontWeight: '700', textAlign: 'right' },
  lBal: { width: 84, fontSize: 12, color: colors.text2, textAlign: 'right' },
});
