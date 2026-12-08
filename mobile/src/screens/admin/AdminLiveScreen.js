// Admin · Live. One office day at a glance: approvals waiting, who is in,
// hours, money in / out, expenses and logins. Every tile and row opens detail.
// Refreshes every 30 s while open (today only).
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  ShieldCheck, UserCheck, Activity, AlarmClock, UserX, CalendarDays, Timer, ArrowDownLeft, ArrowUpRight, Scale,
  ChevronLeft, ChevronRight, Users, Receipt, Wallet, LogIn, Phone, Smartphone, Monitor, X,
} from 'lucide-react-native';
import { getLiveSnapshot } from '../../api/adminLive';
import { useAsync } from '../../components/ui';
import {
  K, TINT, STATUS, Page, Section, Group, Tile, TileGrid, ListRow, Segments, Avatar, IconTile, StatusPill, Pill,
  DetailSheet, Facts, Btn, EmptyState, ErrorLine, Skeleton, todayDhaka, shiftDay, dayLong, clock, hm, tk, tkShort, when, useApprovalBadge,
} from './kit';

const FILTERS = {
  present: ['Present', (r) => r.status === 'Present' || r.status === 'Working'],
  working: ['Working', (r) => r.status === 'Working'],
  late: ['Late', (r) => r.late],
  absent: ['Absent', (r) => r.status === 'Absent'],
  leave: ['On leave', (r) => r.status === 'Leave'],
  hours: ['Has hours', (r) => r.workedMinutes > 0],
};

export default function AdminLiveScreen({ navigation, route }) {
  const [date, setDate] = useState(route?.params?.date || todayDhaka());
  const [tab, setTab] = useState(route?.params?.tab || 'team');
  const [filter, setFilter] = useState(route?.params?.filter || '');
  const [sheet, setSheet] = useState(null); // { kind, item }
  const { data, error, refreshing, refresh, reload } = useAsync(() => getLiveSnapshot(date), [date]);
  const snap = data && data.attendance && data.date === date ? data : null;
  const isToday = date === todayDhaka();
  const { setApprovals } = useApprovalBadge();

  // Opened from Reports (a past day) or a push: follow new params.
  const [seen, setSeen] = useState(route?.params);
  if (route?.params && route.params !== seen) {
    const p = route.params;
    setSeen(p);
    if (p.date) setDate(p.date);
    if (p.tab) setTab(p.tab);
    setFilter(p.filter || '');
  }
  useEffect(() => { if (data?.approvals) setApprovals(data.approvals.countExcludingPayroll || 0); }, [data, setApprovals]);
  useFocusEffect(useCallback(() => {
    if (!isToday) return undefined;
    const id = setInterval(reload, 30000);
    return () => clearInterval(id);
  }, [isToday, reload]));

  const a = snap?.attendance?.summary || {};
  const p = snap?.approvals || {};
  const m = snap?.money || { today: {}, month: {} };
  const rows = snap?.attendance?.rows || [];
  const team = filter ? rows.filter(FILTERS[filter][1]) : rows;
  const logins = [
    ...(snap?.attendance?.staffLogins || []).map((u) => ({ key: `u${u.id}`, name: u.name, at: u.lastLogin, where: `ERP · ${String(u.role || '').toUpperCase()}`, Icon: Monitor })),
    ...rows.filter((r) => r.appLoginAt).map((r) => ({ key: `e${r.employeeId}`, name: r.name, at: r.appLoginAt, where: 'Employee app', Icon: Smartphone })),
  ].sort((x, y) => new Date(y.at) - new Date(x.at));
  const show = (t, f) => { setTab(t); setFilter(f || ''); };

  return (
    <Page refreshing={refreshing} onRefresh={refresh}>
      {/* Day */}
      <View style={st.dayBar}>
        <Pressable hitSlop={10} onPress={() => setDate(shiftDay(date, -1))} style={st.dayBtn} accessibilityLabel="Previous day"><ChevronLeft size={20} color={K.forest} /></Pressable>
        <View style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {isToday ? <View style={st.liveDot} /> : null}
            <Text style={st.dayTitle}>{isToday ? 'Today' : dayLong(date).split(',')[0]}</Text>
          </View>
          <Text style={st.daySub}>{dayLong(date)}</Text>
        </View>
        <Pressable hitSlop={10} disabled={isToday} onPress={() => setDate(shiftDay(date, 1))} style={[st.dayBtn, isToday && { opacity: 0.3 }]} accessibilityLabel="Next day"><ChevronRight size={20} color={K.forest} /></Pressable>
      </View>

      <ErrorLine message={error} onRetry={reload} />
      {!snap ? <Skeleton rows={5} /> : (
        <>
          {/* Approvals */}
          <Pressable onPress={() => navigation.navigate('AdminApprovals')} style={({ pressed }) => [st.approvals, pressed && { opacity: 0.9 }]}>
            <View style={st.approvalsIcon}><ShieldCheck size={24} color={K.forest} strokeWidth={2.3} /></View>
            <View style={{ flex: 1 }}>
              <Text style={st.approvalsCount}>{p.countExcludingPayroll || 0} <Text style={st.approvalsWord}>waiting</Text></Text>
              <Text style={st.approvalsSub}>{tk(p.totalAmount)}{p.urgent ? `  ·  ${p.urgent} urgent` : ''}</Text>
            </View>
            <ChevronRight size={20} color={K.forest} />
          </Pressable>

          {/* People */}
          <Section title="People">
            <TileGrid>
              <Tile icon={UserCheck} tint={TINT.emerald} value={`${a.present}/${a.totalEmployees}`} label="Present" onPress={() => show('team', 'present')} active={tab === 'team' && filter === 'present'} />
              <Tile icon={Activity} tint={TINT.teal} value={a.working || 0} label="Working now" onPress={() => show('team', 'working')} active={tab === 'team' && filter === 'working'} />
              <Tile icon={Timer} tint={TINT.forest} value={hm(a.totalWorkedMinutes)} label="Total hours" onPress={() => show('team', 'hours')} active={tab === 'team' && filter === 'hours'} />
              <Tile icon={AlarmClock} tint={TINT.amber} value={a.late || 0} label="Late" onPress={() => show('team', 'late')} active={tab === 'team' && filter === 'late'} />
              <Tile icon={UserX} tint={TINT.rose} value={a.absent || 0} label="Absent" onPress={() => show('team', 'absent')} active={tab === 'team' && filter === 'absent'} />
              <Tile icon={CalendarDays} tint={TINT.sky} value={a.leave || 0} label="On leave" onPress={() => show('team', 'leave')} active={tab === 'team' && filter === 'leave'} />
            </TileGrid>
          </Section>

          {/* Money */}
          <Section title="Money">
            <TileGrid>
              <Tile icon={ArrowDownLeft} tint={TINT.emerald} value={tkShort(m.today.in)} label="Money in" onPress={() => show('money')} />
              <Tile icon={ArrowUpRight} tint={TINT.rose} value={tkShort(m.today.out)} label="Money out" onPress={() => show('money')} />
              <Tile icon={Scale} tint={TINT.forest} value={tkShort(m.today.net)} label="Net" onPress={() => show('money')} />
            </TileGrid>
          </Section>

          {/* Detail lists */}
          <View style={{ marginTop: 22 }}>
            <Segments value={tab} onChange={(t) => show(t)} options={[
              ['team', 'Team', Users], ['expenses', 'Spend', Receipt], ['money', 'Cash', Wallet], ['logins', 'Logins', LogIn],
            ]} />
          </View>

          {tab === 'team' && (
            <Section title={filter ? FILTERS[filter][0] : 'Team'} count={team.length}
              right={filter ? <Pressable onPress={() => setFilter('')} hitSlop={8} style={st.clear}><X size={13} color={K.ink2} /><Text style={st.clearText}>Clear</Text></Pressable> : null}>
              {team.length === 0 ? <EmptyState icon={Users} title="No one here" tint={TINT.slate} /> : (
                <Group>
                  {team.map((r) => (
                    <ListRow key={r.employeeId} leading={<Avatar name={r.name} />} title={r.name}
                      subtitle={r.checkInAt ? `${clock(r.checkInAt)} – ${r.checkOutAt ? clock(r.checkOutAt) : r.missingCheckout ? 'no check-out' : 'now'}  ·  ${hm(r.workedMinutes)}` : r.designation || '—'}
                      right={<View style={{ alignItems: 'flex-end', gap: 4 }}><StatusPill status={r.status} />{r.late ? <Pill label="Late" tint={TINT.amber} /> : null}</View>}
                      onPress={() => setSheet({ kind: 'person', item: r })} />
                  ))}
                </Group>
              )}
            </Section>
          )}

          {tab === 'expenses' && (
            <Section title="Expenses" count={snap.expenses.count} right={<Text style={st.total}>{tk(snap.expenses.total)}</Text>}>
              {snap.expenses.rows.length === 0 ? <EmptyState icon={Receipt} title="No expenses" tint={TINT.orange} /> : (
                <Group>
                  {snap.expenses.rows.map((r) => (
                    <ListRow key={r.key} leading={<IconTile icon={Receipt} tint={TINT[STATUS[r.status] || 'orange']} />} title={r.title}
                      subtitle={`${r.category} · ${r.addedBy || '—'}`} value={tk(r.amount)} meta={r.status}
                      onPress={() => setSheet({ kind: 'expense', item: r })} />
                  ))}
                </Group>
              )}
            </Section>
          )}

          {tab === 'money' && (
            <>
              <Section title="This month">
                <Group>
                  <ListRow leading={<IconTile icon={ArrowDownLeft} tint={TINT.emerald} />} title="Money in" value={tk(m.month.in)} valueColor={TINT.emerald[0]} />
                  <ListRow leading={<IconTile icon={ArrowUpRight} tint={TINT.rose} />} title="Money out" value={tk(m.month.out)} valueColor={TINT.rose[0]} />
                  <ListRow leading={<IconTile icon={Scale} tint={TINT.forest} />} title="Net" value={tk(m.month.net)} />
                </Group>
              </Section>
              <Section title={isToday ? 'Today' : 'This day'} count={(m.today.rows || []).length}>
                {(m.today.rows || []).length === 0 ? <EmptyState icon={Wallet} title="No cash movement" tint={TINT.slate} /> : (
                  <Group>
                    {m.today.rows.map((r) => {
                      const inn = r.direction === 'in';
                      return (
                        <ListRow key={r.key} leading={<IconTile icon={inn ? ArrowDownLeft : ArrowUpRight} tint={inn ? TINT.emerald : TINT.rose} />}
                          title={r.description} subtitle={`${r.label}${r.reference ? ` · ${r.reference}` : ''}`}
                          value={`${inn ? '+' : '−'}${tk(r.amount)}`} valueColor={inn ? TINT.emerald[0] : TINT.rose[0]} meta={clock(r.date)}
                          onPress={() => setSheet({ kind: 'money', item: r })} />
                      );
                    })}
                  </Group>
                )}
              </Section>
            </>
          )}

          {tab === 'logins' && (
            <Section title="Logins" count={logins.length}>
              {logins.length === 0 ? <EmptyState icon={LogIn} title="No logins yet" tint={TINT.sky} /> : (
                <Group>
                  {logins.map((l) => (
                    <ListRow key={l.key} leading={<Avatar name={l.name} />} title={l.name} subtitle={l.where} value={clock(l.at)}
                      right={<l.Icon size={16} color={K.faint} />} chevron={false} />
                  ))}
                </Group>
              )}
            </Section>
          )}
        </>
      )}

      {/* Detail sheets */}
      <DetailSheet visible={sheet?.kind === 'person'} onClose={() => setSheet(null)} avatar={sheet?.item?.name}
        title={sheet?.item?.name} subtitle={sheet?.item?.designation}
        footer={sheet?.item?.phone ? <Btn title={`Call ${sheet.item.phone}`} icon={Phone} tone="soft" onPress={() => Linking.openURL(`tel:${sheet.item.phone}`).catch(() => {})} /> : null}>
        {sheet?.kind === 'person' ? (
          <>
            <View style={{ alignItems: 'center', marginBottom: 14, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
              <StatusPill status={sheet.item.status} />{sheet.item.late ? <Pill label="Late" tint={TINT.amber} dot /> : null}
            </View>
            <Facts items={[
              ['Check in', sheet.item.checkInAt ? clock(sheet.item.checkInAt) : '—'],
              ['Check out', sheet.item.checkOutAt ? clock(sheet.item.checkOutAt) : sheet.item.missingCheckout ? 'Missing' : '—', sheet.item.missingCheckout ? TINT.rose[0] : null],
              ['Worked', hm(sheet.item.workedMinutes)],
              ['App login', sheet.item.appLoginAt ? clock(sheet.item.appLoginAt) : '—'],
              ['Department', sheet.item.department],
              ['ID', sheet.item.code],
            ]} />
          </>
        ) : null}
      </DetailSheet>

      <DetailSheet visible={sheet?.kind === 'expense'} onClose={() => setSheet(null)} icon={Receipt} tint={TINT.orange}
        title={sheet?.item?.title} subtitle={sheet?.item?.category} amount={sheet?.kind === 'expense' ? tk(sheet.item.amount) : null}>
        {sheet?.kind === 'expense' ? (
          <Facts items={[
            ['Status', sheet.item.status, TINT[STATUS[sheet.item.status] || 'slate'][0]],
            ['Reference', sheet.item.reference], ['Type', sheet.item.source], ['Paid to', sheet.item.paidTo],
            ['Method', sheet.item.method], ['Added by', sheet.item.addedBy], ['Time', when(sheet.item.date)],
          ]} />
        ) : null}
      </DetailSheet>

      <DetailSheet visible={sheet?.kind === 'money'} onClose={() => setSheet(null)}
        icon={sheet?.item?.direction === 'in' ? ArrowDownLeft : ArrowUpRight} tint={sheet?.item?.direction === 'in' ? TINT.emerald : TINT.rose}
        title={sheet?.item?.description} subtitle={sheet?.item?.label}
        amount={sheet?.kind === 'money' ? `${sheet.item.direction === 'in' ? '+' : '−'}${tk(sheet.item.amount)}` : null}
        amountColor={sheet?.item?.direction === 'in' ? TINT.emerald[0] : TINT.rose[0]}>
        {sheet?.kind === 'money' ? (
          <Facts items={[['Reference', sheet.item.reference], ['Method', sheet.item.method], ['By', sheet.item.by], ['Status', sheet.item.status], ['Time', when(sheet.item.date)]]} />
        ) : null}
      </DetailSheet>
    </Page>
  );
}

const st = {
  dayBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  dayBtn: { width: 42, height: 42, borderRadius: 21, backgroundColor: K.card, borderWidth: 1, borderColor: K.line, alignItems: 'center', justifyContent: 'center' },
  dayTitle: { fontSize: 17, fontWeight: '800', color: K.ink },
  daySub: { fontSize: 12.5, color: K.muted, marginTop: 1 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22c55e' },
  approvals: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: K.lime, borderRadius: 20, padding: 14 },
  approvalsIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  approvalsCount: { fontSize: 24, fontWeight: '800', color: K.forest, letterSpacing: -0.4 },
  approvalsWord: { fontSize: 15, fontWeight: '700' },
  approvalsSub: { fontSize: 13, color: '#3d5a2a', fontWeight: '600', marginTop: 1 },
  clear: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#ebe9e2', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  clearText: { fontSize: 12, fontWeight: '700', color: K.ink2 },
  total: { fontSize: 15, fontWeight: '800', color: K.ink },
};
