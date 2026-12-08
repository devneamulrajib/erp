// Admin · Reports. Daily report, office report (period) and cash book.
// Every report downloads as an A4 PDF (built on the server) via the share sheet.
import { useState } from 'react';
import { Alert, Modal, Platform, Pressable, Text, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import {
  CalendarDays, Building2, BookOpen, Download, ChevronLeft, ChevronRight, UserCheck, Timer, AlarmClock, Receipt,
  ArrowDownLeft, ArrowUpRight, Scale, Send, BellRing, Database, Percent, Wallet, ArrowRight,
} from 'lucide-react-native';
import {
  getLiveSnapshot, getOfficeReport, getCashBook, sendDailyReport, sendTestPush, startBackup,
  downloadDailyReportPdf, downloadOfficeReportPdf, downloadCashBookPdf,
} from '../../api/adminLive';
import { useAsync } from '../../components/ui';
import { errMsg } from '../../utils/format';
import {
  K, TINT, Page, Section, Group, Tile, TileGrid, ListRow, IconTile, Avatar, Chip, Chips, DetailSheet, Facts,
  ErrorLine, Skeleton, EmptyState, todayDhaka, shiftDay, dayLabel, dayLong, dayOf, hm, tk, tkShort, when,
} from './kit';

const REPORTS = [
  ['daily', 'Daily', CalendarDays, TINT.sky],
  ['office', 'Office', Building2, TINT.teal],
  ['cashbook', 'Cash book', BookOpen, TINT.emerald],
];
const CAT_TINTS = [TINT.orange, TINT.sky, TINT.teal, TINT.amber, TINT.rose, TINT.emerald];

function presets() {
  const t = todayDhaka();
  const first = `${t.slice(0, 7)}-01`;
  const lastEnd = shiftDay(first, -1);
  return [['month', 'This month', first, t], ['last', 'Last month', `${lastEnd.slice(0, 7)}-01`, lastEnd], ['7d', 'Last 7 days', shiftDay(t, -6), t]];
}

// Tappable date (native picker).
function DateButton({ value, onChange, style }) {
  const [ios, setIos] = useState(false);
  const max = new Date(`${todayDhaka()}T00:00:00`);
  const emit = (d) => { if (d) onChange(d.toLocaleDateString('en-CA')); };
  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: new Date(`${value}T00:00:00`), mode: 'date', maximumDate: max, onChange: (e, d) => { if (e.type === 'set') emit(d); } });
    } else setIos(true);
  };
  return (
    <>
      <Pressable onPress={open} style={({ pressed }) => [st.date, pressed && { opacity: 0.8 }, style]}>
        <CalendarDays size={16} color={K.forest} />
        <Text style={st.dateText} numberOfLines={1}>{dayLabel(value)} {value.slice(0, 4)}</Text>
      </Pressable>
      {Platform.OS === 'ios' ? (
        <Modal visible={ios} transparent animationType="fade" onRequestClose={() => setIos(false)}>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(20,32,28,0.35)', justifyContent: 'center', padding: 24 }} onPress={() => setIos(false)}>
            <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 12 }}>
              <DateTimePicker value={new Date(`${value}T00:00:00`)} mode="date" display="inline" maximumDate={max} onChange={(e, d) => { emit(d); setIos(false); }} />
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

function PdfButton({ onPress, busy }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityLabel="Download PDF" style={({ pressed }) => [st.pdf, (pressed || busy) && { opacity: 0.7 }]}>
      <Download size={17} color="#fff" strokeWidth={2.5} />
      <Text style={st.pdfText}>{busy ? '…' : 'PDF'}</Text>
    </Pressable>
  );
}

/* ------------------------------ daily ------------------------------ */
function Daily({ date, setDate, nonce, navigation, run, busy }) {
  const { data, error, reload } = useAsync(() => getLiveSnapshot(date), [date, nonce]);
  const snap = data && data.attendance && data.date === date ? data : null;
  const a = snap?.attendance?.summary || {};
  const m = snap?.money?.today || {};
  const t = todayDhaka();
  const openLive = (tab, filter) => navigation.navigate('AdminLive', { date, tab, filter });
  return (
    <>
      <View style={st.bar}>
        <Pressable onPress={() => setDate(shiftDay(date, -1))} style={st.step} accessibilityLabel="Previous day"><ChevronLeft size={18} color={K.forest} /></Pressable>
        <DateButton value={date} onChange={setDate} style={{ flex: 1 }} />
        <Pressable disabled={date >= t} onPress={() => setDate(shiftDay(date, 1))} style={[st.step, date >= t && { opacity: 0.3 }]} accessibilityLabel="Next day"><ChevronRight size={18} color={K.forest} /></Pressable>
        <PdfButton busy={busy === 'pdf'} onPress={() => run('pdf', () => downloadDailyReportPdf(date))} />
      </View>
      <View style={{ marginTop: 12 }}>
        <Chips>
          <Chip label="Today" on={date === t} onPress={() => setDate(t)} />
          <Chip label="Yesterday" on={date === shiftDay(t, -1)} onPress={() => setDate(shiftDay(t, -1))} />
        </Chips>
      </View>
      <ErrorLine message={error} onRetry={reload} />
      {!snap ? <View style={{ marginTop: 18 }}><Skeleton rows={3} /></View> : (
        <Section title={dayLong(date)}>
          <TileGrid>
            <Tile icon={UserCheck} tint={TINT.emerald} value={`${a.present}/${a.totalEmployees}`} label="Present" onPress={() => openLive('team', 'present')} />
            <Tile icon={Timer} tint={TINT.forest} value={hm(a.totalWorkedMinutes)} label="Hours" onPress={() => openLive('team', 'hours')} />
            <Tile icon={AlarmClock} tint={TINT.amber} value={a.late || 0} label="Late" onPress={() => openLive('team', 'late')} />
            <Tile icon={Receipt} tint={TINT.orange} value={tkShort(snap.expenses.total)} label="Expenses" onPress={() => openLive('expenses')} />
            <Tile icon={ArrowDownLeft} tint={TINT.emerald} value={tkShort(m.in)} label="Money in" onPress={() => openLive('money')} />
            <Tile icon={Scale} tint={TINT.forest} value={tkShort(m.net)} label="Net" onPress={() => openLive('money')} />
          </TileGrid>
        </Section>
      )}
      <Section title="Actions">
        <Group>
          <ListRow leading={<IconTile icon={Send} tint={TINT.sky} />} title="Send report now" subtitle="Email · WhatsApp · App" meta={busy === 'send' ? 'Sending…' : null} value={busy === 'send' ? ' ' : null}
            onPress={() => run('send', async () => {
              const r = await sendDailyReport(date);
              const wa = Array.isArray(r.whatsapp) ? r.whatsapp.map((x) => (x.ok ? 'sent' : x.skipped || x.error)).join(', ') : r.whatsapp;
              const push = typeof r.push === 'object' ? (r.push.skipped || `${r.push.sent} phone(s)`) : r.push;
              Alert.alert('Report sent', `Email: ${r.email}\nWhatsApp: ${wa}\nApp: ${push}`);
            })} />
          <ListRow leading={<IconTile icon={BellRing} tint={TINT.amber} />} title="Test alarm"
            onPress={() => run('push', async () => { const r = await sendTestPush(true); Alert.alert('Test alarm', r.skipped ? r.skipped : `Sent to ${r.sent} phone(s)`); })} />
          <ListRow leading={<IconTile icon={Database} tint={TINT.teal} />} title="Backup database"
            onPress={() => run('backup', async () => { await startBackup(); Alert.alert('Backup started', 'Running on the server now.'); })} />
        </Group>
      </Section>
    </>
  );
}

function RangeBar({ range, setRange, onPdf, busy }) {
  return (
    <>
      <View style={st.bar}>
        <DateButton value={range.from} onChange={(from) => setRange((r) => ({ ...r, from }))} style={{ flex: 1 }} />
        <ArrowRight size={16} color={K.faint} />
        <DateButton value={range.to} onChange={(to) => setRange((r) => ({ ...r, to }))} style={{ flex: 1 }} />
        <PdfButton busy={busy} onPress={onPdf} />
      </View>
      <View style={{ marginTop: 12 }}>
        <Chips>
          {presets().map(([k, l, from, to]) => <Chip key={k} label={l} on={range.from === from && range.to === to} onPress={() => setRange({ from, to })} />)}
        </Chips>
      </View>
    </>
  );
}

/* ------------------------------ office ------------------------------ */
function Office({ range, setRange, nonce, run, busy }) {
  const { data, error, reload } = useAsync(() => getOfficeReport(range.from, range.to), [range.from, range.to, nonce]);
  const r = data && data.attendance && data.from === range.from && data.to === range.to ? data : null;
  const a = r?.attendance?.summary || {};
  const [emp, setEmp] = useState(null);
  return (
    <>
      <RangeBar range={range} setRange={setRange} busy={busy === 'pdf'} onPdf={() => run('pdf', () => downloadOfficeReportPdf(range.from, range.to))} />
      <ErrorLine message={error} onRetry={reload} />
      {!r ? <View style={{ marginTop: 18 }}><Skeleton rows={4} /></View> : (
        <>
          <Section title="Overview">
            <TileGrid>
              <Tile icon={Percent} tint={TINT.emerald} value={`${a.attendanceRate}%`} label="Attendance" />
              <Tile icon={Timer} tint={TINT.forest} value={hm(a.totalWorkedMinutes)} label="Hours" />
              <Tile icon={AlarmClock} tint={TINT.amber} value={a.lateDays} label="Late days" />
              <Tile icon={Receipt} tint={TINT.orange} value={tkShort(r.expenses.total)} label="Expenses" />
              <Tile icon={ArrowDownLeft} tint={TINT.emerald} value={tkShort(r.money.in)} label="Money in" />
              <Tile icon={Scale} tint={TINT.forest} value={tkShort(r.money.net)} label="Net" />
            </TileGrid>
          </Section>

          <Section title="Team" count={r.attendance.rows.length}>
            {r.attendance.rows.length === 0 ? <EmptyState icon={UserCheck} title="No employees" tint={TINT.slate} /> : (
              <Group>
                {r.attendance.rows.map((e) => (
                  <ListRow key={e.employeeId} leading={<Avatar name={e.name} />} title={e.name}
                    subtitle={`${e.present} present · ${e.absent} absent${e.late ? ` · ${e.late} late` : ''}`}
                    value={hm(e.workedMinutes)} meta={`${e.attendanceRate}%`} valueColor={K.ink} onPress={() => setEmp(e)} />
                ))}
              </Group>
            )}
          </Section>

          <Section title="Expenses" right={<Text style={st.sum}>{tk(r.expenses.total)}</Text>}>
            {r.expenses.byCategory.length === 0 ? <EmptyState icon={Receipt} title="No expenses" tint={TINT.orange} /> : (
              <Group>
                {r.expenses.byCategory.map((c, i) => (
                  <View key={c.category}>
                    <ListRow leading={<IconTile icon={Receipt} tint={CAT_TINTS[i % CAT_TINTS.length]} />} title={c.category}
                      subtitle={`${Math.round((c.amount / (r.expenses.total || 1)) * 100)}%`} value={tk(c.amount)} />
                    <View style={st.barTrack}><View style={[st.barFill, { width: `${Math.max(3, (c.amount / (r.expenses.byCategory[0].amount || 1)) * 100)}%`, backgroundColor: CAT_TINTS[i % CAT_TINTS.length][0] }]} /></View>
                  </View>
                ))}
              </Group>
            )}
          </Section>

          <Section title="Money" right={<Text style={st.sum}>{tk(r.money.net)}</Text>}>
            <Group>
              {r.money.byType.length === 0 ? [<ListRow key="none" leading={<IconTile icon={Wallet} tint={TINT.slate} />} title="No cash movement" />] : r.money.byType.map((b) => {
                const inn = b.direction === 'in';
                return <ListRow key={b.label} leading={<IconTile icon={inn ? ArrowDownLeft : ArrowUpRight} tint={inn ? TINT.emerald : TINT.rose} />} title={b.label} subtitle={`${b.count} entries`} value={`${inn ? '+' : '−'}${tk(b.amount)}`} valueColor={inn ? TINT.emerald[0] : TINT.rose[0]} />;
              })}
            </Group>
          </Section>
        </>
      )}
      <DetailSheet visible={!!emp} onClose={() => setEmp(null)} avatar={emp?.name} title={emp?.name} subtitle={emp?.designation} amount={emp ? `${emp.attendanceRate}%` : null} amountColor={TINT.emerald[0]}>
        {emp ? (
          <Facts items={[
            ['Present', `${emp.present} days`, TINT.emerald[0]], ['Absent', `${emp.absent} days`, emp.absent ? TINT.rose[0] : null], ['Leave', `${emp.leave} days`],
            ['Late', `${emp.late} days`, emp.late ? TINT.amber[0] : null], ['Hours', hm(emp.workedMinutes)], ['Average / day', hm(emp.avgMinutes)],
            ['Missing check-out', emp.missingCheckout ? `${emp.missingCheckout}` : null, TINT.rose[0]],
          ]} />
        ) : null}
      </DetailSheet>
    </>
  );
}

/* ------------------------------ cash book ------------------------------ */
function CashBook({ range, setRange, nonce, run, busy }) {
  const { data, error, reload } = useAsync(() => getCashBook(range.from, range.to), [range.from, range.to, nonce]);
  const cb = data && Array.isArray(data.entries) && data.from === range.from && data.to === range.to ? data : null;
  const [entry, setEntry] = useState(null);
  const days = [];
  (cb?.entries || []).forEach((e) => {
    const d = dayOf(e.date);
    if (!days.length || days[days.length - 1].day !== d) days.push({ day: d, list: [], net: 0 });
    const g = days[days.length - 1];
    g.list.push(e);
    g.net += (e.cashIn || 0) - (e.cashOut || 0);
  });
  return (
    <>
      <RangeBar range={range} setRange={setRange} busy={busy === 'pdf'} onPdf={() => run('pdf', () => downloadCashBookPdf(range.from, range.to))} />
      <ErrorLine message={error} onRetry={reload} />
      {!cb ? <View style={{ marginTop: 18 }}><Skeleton rows={4} /></View> : (
        <>
          <View style={st.balance}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={st.balLabel}>Opening</Text>
                <Text style={st.balOpen} numberOfLines={1} adjustsFontSizeToFit>{tk(cb.opening)}</Text>
              </View>
              <ArrowRight size={18} color={K.faint} />
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Text style={st.balLabel}>Closing</Text>
                <Text style={st.balClose} numberOfLines={1} adjustsFontSizeToFit>{tk(cb.closing)}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <View style={[st.flow, { backgroundColor: TINT.emerald[1] }]}><ArrowDownLeft size={15} color={TINT.emerald[0]} /><Text style={[st.flowText, { color: TINT.emerald[0] }]} numberOfLines={1}>{tk(cb.totalIn)}</Text></View>
              <View style={[st.flow, { backgroundColor: TINT.rose[1] }]}><ArrowUpRight size={15} color={TINT.rose[0]} /><Text style={[st.flowText, { color: TINT.rose[0] }]} numberOfLines={1}>{tk(cb.totalOut)}</Text></View>
            </View>
          </View>

          {days.length === 0 ? <EmptyState icon={BookOpen} title="No entries" tint={TINT.slate} /> : days.map((g) => (
            <Section key={g.day} title={dayLong(g.day)} right={<Text style={[st.sum, { color: g.net >= 0 ? TINT.emerald[0] : TINT.rose[0] }]}>{g.net >= 0 ? '+' : '−'}{tk(Math.abs(g.net))}</Text>}>
              <Group>
                {g.list.map((e) => {
                  const inn = e.cashIn > 0;
                  return (
                    <ListRow key={e.key} leading={<IconTile icon={inn ? ArrowDownLeft : ArrowUpRight} tint={inn ? TINT.emerald : TINT.rose} />}
                      title={e.particulars} subtitle={[e.reference, e.head].filter(Boolean).join(' · ')}
                      value={`${inn ? '+' : '−'}${tk(inn ? e.cashIn : e.cashOut)}`} valueColor={inn ? TINT.emerald[0] : TINT.rose[0]}
                      meta={`Bal ${tk(e.balance)}`} onPress={() => setEntry(e)} />
                  );
                })}
              </Group>
            </Section>
          ))}

          <Section title="Totals">
            <Group>
              <ListRow leading={<IconTile icon={BookOpen} tint={TINT.slate} />} title="Opening balance" value={tk(cb.opening)} />
              <ListRow leading={<IconTile icon={ArrowDownLeft} tint={TINT.emerald} />} title="Cash in" value={`+${tk(cb.totalIn)}`} valueColor={TINT.emerald[0]} />
              <ListRow leading={<IconTile icon={ArrowUpRight} tint={TINT.rose} />} title="Cash out" value={`−${tk(cb.totalOut)}`} valueColor={TINT.rose[0]} />
              <ListRow leading={<IconTile icon={Scale} tint={TINT.forest} />} title="Closing balance" value={tk(cb.closing)} />
            </Group>
          </Section>
        </>
      )}
      <DetailSheet visible={!!entry} onClose={() => setEntry(null)} icon={entry?.cashIn ? ArrowDownLeft : ArrowUpRight} tint={entry?.cashIn ? TINT.emerald : TINT.rose}
        title={entry?.particulars} subtitle={entry?.head}
        amount={entry ? `${entry.cashIn ? '+' : '−'}${tk(entry.cashIn || entry.cashOut)}` : null} amountColor={entry?.cashIn ? TINT.emerald[0] : TINT.rose[0]}>
        {entry ? <Facts items={[['Date', when(entry.date)], ['Reference', entry.reference], ['Method', entry.method], ['By', entry.by], ['Balance after', tk(entry.balance)]]} /> : null}
      </DetailSheet>
    </>
  );
}

export default function AdminReportsScreen({ navigation, route }) {
  const [tab, setTab] = useState(route?.params?.report || 'daily');
  const [date, setDate] = useState(todayDhaka());
  const [range, setRange] = useState(() => ({ from: `${todayDhaka().slice(0, 7)}-01`, to: todayDhaka() }));
  const [busy, setBusy] = useState('');
  const [nonce, setNonce] = useState(0);
  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (e) { Alert.alert('Could not finish', errMsg(e, e?.message || 'Please try again.')); } finally { setBusy(''); }
  };
  const ordered = range.from <= range.to ? range : { from: range.to, to: range.from };
  const props = { range: ordered, setRange, nonce, run, busy, navigation };
  return (
    <Page refreshing={false} onRefresh={() => setNonce((n) => n + 1)}>
      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
        {REPORTS.map(([key, label, Icon, tint]) => {
          const on = tab === key;
          return (
            <Pressable key={key} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              style={({ pressed }) => [st.pick, on && { backgroundColor: tint[1], borderColor: tint[0] }, pressed && { opacity: 0.85 }]}>
              <IconTile icon={Icon} tint={on ? [tint[0], '#ffffff'] : tint} size={38} />
              <Text style={[st.pickText, on && { color: tint[0] }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {tab === 'daily' && <Daily {...props} date={date} setDate={setDate} />}
      {tab === 'office' && <Office {...props} />}
      {tab === 'cashbook' && <CashBook {...props} />}
    </Page>
  );
}

const st = {
  pick: { flex: 1, alignItems: 'center', gap: 8, paddingVertical: 14, borderRadius: K.r, backgroundColor: K.card, borderWidth: 1.5, borderColor: K.line },
  pickText: { fontSize: 13.5, fontWeight: '800', color: K.ink2 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  step: { width: 44, height: 46, borderRadius: 14, backgroundColor: K.card, borderWidth: 1, borderColor: K.line, alignItems: 'center', justifyContent: 'center' },
  date: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, paddingHorizontal: 10, borderRadius: 14, backgroundColor: K.card, borderWidth: 1, borderColor: K.line },
  dateText: { fontSize: 14, fontWeight: '700', color: K.ink },
  pdf: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 46, paddingHorizontal: 14, borderRadius: 14, backgroundColor: K.forest },
  pdfText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  sum: { fontSize: 15, fontWeight: '800', color: K.ink },
  barTrack: { height: 4, borderRadius: 2, backgroundColor: '#f1f0eb', marginLeft: 66, marginRight: 14, marginTop: -6, marginBottom: 12, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  balance: { backgroundColor: K.card, borderRadius: 20, borderWidth: 1, borderColor: K.line, padding: 16, marginTop: 16 },
  balLabel: { fontSize: 12.5, fontWeight: '700', color: K.muted },
  balOpen: { fontSize: 19, fontWeight: '800', color: K.ink2, marginTop: 2 },
  balClose: { fontSize: 24, fontWeight: '800', color: K.forest, marginTop: 2, letterSpacing: -0.4 },
  flow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: 12 },
  flowText: { fontWeight: '800', fontSize: 14 },
};
