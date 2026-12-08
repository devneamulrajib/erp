// Admin · Approvals. Everything waiting for the admin. Tap a request to see it
// in full and approve / reject in the same sheet. Same endpoints as the web
// (Approval Center, fund requisitions, leave, attendance, advances, missed lunch).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { ShieldCheck, AlertTriangle, Banknote, Check, X, ExternalLink, PartyPopper, LayoutGrid } from 'lucide-react-native';
import { getLiveSnapshot, quickActions, approveItem, rejectItem } from '../../api/adminLive';
import { useAsync } from '../../components/ui';
import { WEB_URL } from '../../config';
import { errMsg } from '../../utils/format';
import {
  K, TINT, Page, Section, Group, Tile, TileGrid, ListRow, IconTile, Pill, Chip, Chips, DetailSheet, Facts, Btn,
  EmptyState, ErrorLine, Skeleton, typeLook, pretty, tk, tkShort, when, useApprovalBadge,
} from './kit';

const label = (k) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

export default function AdminApprovalsScreen() {
  const { data, error, refreshing, refresh, reload } = useAsync(() => getLiveSnapshot());
  const { setApprovals } = useApprovalBadge();
  const [type, setType] = useState('');
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState('');
  const [noteError, setNoteError] = useState('');
  const [done, setDone] = useState(null);
  const timer = useRef(null);

  useFocusEffect(useCallback(() => {
    const id = setInterval(reload, 30000);
    return () => clearInterval(id);
  }, [reload]));
  useEffect(() => { if (data?.approvals) setApprovals(data.approvals.countExcludingPayroll || 0); }, [data, setApprovals]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const approvals = data?.approvals;
  const all = (approvals?.items || []).filter((i) => i.requestType !== 'PaySlip');
  const types = (approvals?.byType || []).filter((t) => t.requestType !== 'PaySlip');
  const items = all.filter((i) => !type || i.typeLabel === type);

  const show = (i) => { setOpen(i); setNote(''); setNoteError(''); setAmount(String(i.amount || '')); };
  const act = async (mode) => {
    const item = open;
    if (mode === 'reject' && !note.trim()) { setNoteError('Write a short reason'); return; }
    setBusy(mode);
    try {
      if (mode === 'approve') await approveItem(item, { note: note.trim(), amount: Number(amount) || item.amount });
      else await rejectItem(item, note.trim());
      setOpen(null);
      setDone(mode === 'approve' ? 'Approved' : 'Rejected');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setDone(null), 2200);
      reload();
    } catch (e) {
      Alert.alert('Could not save', errMsg(e));
    } finally {
      setBusy('');
    }
  };

  const acts = open ? quickActions(open) : {};
  const look = open ? typeLook(open.requestType) : {};

  return (
    <View style={{ flex: 1, backgroundColor: K.page }}>
      <Page refreshing={refreshing} onRefresh={refresh}>
        <ErrorLine message={error} onRetry={reload} />
        {!approvals ? <Skeleton rows={6} /> : (
          <>
            <TileGrid>
              <Tile icon={ShieldCheck} tint={TINT.forest} value={all.length} label="Waiting" />
              <Tile icon={AlertTriangle} tint={TINT.rose} value={approvals.urgent || 0} label="Urgent" />
              <Tile icon={Banknote} tint={TINT.emerald} value={tkShort(approvals.totalAmount)} label="Amount" />
            </TileGrid>

            {types.length > 1 ? (
              <View style={{ marginTop: 16 }}>
                <Chips>
                  <Chip label="All" icon={LayoutGrid} count={all.length} on={!type} onPress={() => setType('')} />
                  {types.map((t) => (
                    <Chip key={t.label} label={t.label} icon={typeLook(t.requestType).Icon} count={t.count} on={type === t.label} onPress={() => setType(t.label)} />
                  ))}
                </Chips>
              </View>
            ) : null}

            <Section title={type || 'Requests'} count={items.length}>
              {items.length === 0 ? <EmptyState icon={PartyPopper} title="All clear" tint={TINT.emerald} /> : (
                <Group>
                  {items.map((i) => {
                    const l = typeLook(i.requestType);
                    return (
                      <ListRow key={`${i.requestType}-${i.id}`} leading={<IconTile icon={l.Icon} tint={l.tint} />}
                        title={pretty(i.title)} titleLines={2} subtitle={`${i.requestedBy} · ${when(i.date)}`}
                        right={i.urgent ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: TINT.rose[0] }} /> : null}
                        value={i.amount ? tk(i.amount) : null}
                        onPress={() => show(i)} />
                    );
                  })}
                </Group>
              )}
            </Section>
          </>
        )}
      </Page>

      {done ? (
        <View style={[st.toast, { backgroundColor: done === 'Approved' ? TINT.emerald[0] : TINT.rose[0] }]} pointerEvents="none">
          {done === 'Approved' ? <Check size={16} color="#fff" strokeWidth={3} /> : <X size={16} color="#fff" strokeWidth={3} />}
          <Text style={st.toastText}>{done}</Text>
        </View>
      ) : null}

      <DetailSheet visible={!!open} onClose={() => setOpen(null)} icon={look.Icon} tint={look.tint}
        title={open ? pretty(open.title) : ''} subtitle={open ? `${open.typeLabel} · ${open.reference}` : ''}
        amount={open?.amount ? tk(open.amount) : null}
        footer={open ? (acts.approve || acts.reject ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {acts.reject ? <Btn title="Reject" icon={X} tone="reject" style={{ flex: 1 }} loading={busy === 'reject'} disabled={!!busy} onPress={() => act('reject')} /> : null}
            {acts.approve ? <Btn title="Approve" icon={Check} tone="approve" style={{ flex: 1.4 }} loading={busy === 'approve'} disabled={!!busy} onPress={() => act('approve')} /> : null}
          </View>
        ) : (
          <Btn title="Open on web" icon={ExternalLink} tone="soft" onPress={() => Linking.openURL(`${WEB_URL}${open.openPath || '/accounts-module/approval-center'}`).catch(() => {})} />
        )) : null}>
        {open ? (
          <>
            {open.urgent ? <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 12 }}><Pill label="Urgent" tint={TINT.rose} dot /></View> : null}
            <Facts items={[
              ['Requested by', open.requestedBy],
              ['When', when(open.date)],
              ...Object.entries(open.details || {})
                .filter(([, v]) => v !== null && v !== undefined && v !== '' && typeof v !== 'object')
                .map(([k, v]) => [label(k), pretty(v)]),
            ]} />
            {acts.approve || acts.reject ? (
              <View style={{ marginTop: 12, gap: 10 }}>
                {acts.amount ? (
                  <View style={st.field}>
                    <Text style={st.fieldLabel}>Approved amount</Text>
                    <TextInput value={amount} onChangeText={setAmount} keyboardType="numeric" style={st.input} placeholderTextColor={K.faint} />
                  </View>
                ) : null}
                <View style={[st.field, noteError && { borderColor: TINT.rose[0] }]}>
                  <TextInput value={note} onChangeText={(v) => { setNote(v); if (noteError) setNoteError(''); }} placeholder="Note (needed to reject)"
                    placeholderTextColor={K.faint} multiline style={[st.input, { minHeight: 44 }]} />
                </View>
                {noteError ? <Text style={{ color: TINT.rose[0], fontWeight: '700', fontSize: 12.5, marginLeft: 4 }}>{noteError}</Text> : null}
              </View>
            ) : null}
          </>
        ) : null}
      </DetailSheet>
    </View>
  );
}

const st = {
  toast: { position: 'absolute', top: 12, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 99 },
  toastText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  field: { backgroundColor: K.card, borderRadius: 14, borderWidth: 1, borderColor: K.line, paddingHorizontal: 14, paddingVertical: 8 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: K.muted },
  input: { fontSize: 15, color: K.ink, paddingVertical: 4 },
};
