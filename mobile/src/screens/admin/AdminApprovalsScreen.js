// Every request waiting for the admin, with quick Approve / Reject.
// Uses the same endpoints as the web (Approval Center, fund requisitions,
// leave, attendance corrections, advances), so all rules and logs stay the same.
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Check, X, Info, AlertTriangle } from 'lucide-react-native';
import { getLiveSnapshot, quickActions, approveItem, rejectItem } from '../../api/adminLive';
import { Button, Card, Empty, ErrorBox, Input, KV, List, Loading, Row, Segmented, Sheet, Sub, T, useAsync } from '../../components/ui';
import { WEB_URL } from '../../config';
import { colors } from '../../theme';
import { money, fmtDateTime, errMsg } from '../../utils/format';

export default function AdminApprovalsScreen() {
  const { data, loading, error, refreshing, refresh, reload } = useAsync(() => getLiveSnapshot());
  const [type, setType] = useState('');
  const [decision, setDecision] = useState(null);
  const [note, setNote] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState(null);

  useFocusEffect(useCallback(() => {
    const id = setInterval(reload, 30000);
    return () => clearInterval(id);
  }, [reload]));

  if (loading && !data) return <Loading text="Loading requests…" />;
  const approvals = data?.approvals || { items: [], byType: [] };
  const items = (approvals.items || []).filter((i) => i.requestType !== 'PaySlip').filter((i) => !type || i.typeLabel === type);
  const types = (approvals.byType || []).filter((t) => t.requestType !== 'PaySlip');

  const open = (item, mode) => { setDecision({ item, mode }); setNote(''); setAmount(String(item.amount || '')); };
  const submit = async () => {
    const { item, mode } = decision;
    if (mode === 'reject' && !note.trim()) { Alert.alert('Reason needed', 'Please write a short reason for the requester.'); return; }
    setBusy(true);
    try {
      if (mode === 'approve') await approveItem(item, { note: note.trim(), amount: Number(amount) || item.amount });
      else await rejectItem(item, note.trim());
      setDecision(null);
      reload();
    } catch (e) {
      Alert.alert('Could not save', errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <List
        data={items}
        keyExtractor={(i) => `${i.requestType}-${i.id}`}
        refreshing={refreshing}
        onRefresh={refresh}
        header={(
          <View>
            <ErrorBox message={error} onRetry={reload} />
            <Segmented accent={colors.forest} value={type} onChange={setType} options={[['', 'All'], ...types.map((t) => [t.label, `${t.label} ${t.count}`])]} />
          </View>
        )}
        empty={<Empty text="Nothing is waiting for you." />}
        renderItem={({ item: i }) => {
          const acts = quickActions(i);
          return (
            <Card style={i.urgent ? { borderColor: colors.red } : null}>
              <Row between>
                <Text style={{ fontSize: 11, fontWeight: '700', color: colors.forest }}>{i.typeLabel} · {i.reference}</Text>
                {i.urgent ? <Row gap={4}><AlertTriangle size={12} color={colors.red} /><Text style={{ color: colors.red, fontSize: 11, fontWeight: '700' }}>URGENT</Text></Row> : null}
              </Row>
              <T bold style={{ marginTop: 4 }}>{i.title}</T>
              <Sub>{i.requestedBy} · {fmtDateTime(i.date)}</Sub>
              <Row between style={{ marginTop: 10 }}>
                <T bold style={{ fontSize: 16 }}>{i.amount ? money(i.amount) : ''}</T>
                <Row gap={6}>
                  {acts.approve ? <Button small title="Approve" icon={<Check size={14} color={colors.white} />} style={{ backgroundColor: colors.forest, borderColor: colors.forest }} onPress={() => open(i, 'approve')} /> : null}
                  {acts.reject ? <Button small variant="danger" title="Reject" icon={<X size={14} color={colors.red} />} onPress={() => open(i, 'reject')} /> : null}
                  <Pressable hitSlop={8} onPress={() => setInfo(i)} style={{ padding: 6 }}>
                    <Info size={18} color={colors.muted} />
                  </Pressable>
                </Row>
              </Row>
            </Card>
          );
        }}
      />
      <Sheet visible={!!info} onClose={() => setInfo(null)} title={info?.typeLabel || 'Request'}>
        {info ? (
          <View>
            <T bold style={{ marginBottom: 6 }}>{info.title}</T>
            <KV label="Reference" value={info.reference} />
            <KV label="Requested by" value={info.requestedBy} />
            <KV label="Date" value={fmtDateTime(info.date)} />
            {info.amount ? <KV label="Amount" value={money(info.amount)} strong /> : null}
            {Object.entries(info.details || {}).filter(([, v]) => v !== null && v !== undefined && v !== '' && typeof v !== 'object').map(([k, v]) => (
              <KV key={k} label={k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())} value={String(v)} />
            ))}
            {(() => {
              const acts = quickActions(info);
              if (acts.approve || acts.reject) {
                return (
                  <Row gap={8} style={{ marginTop: 14 }}>
                    {acts.approve ? <Button title="Approve" style={{ flex: 1, backgroundColor: colors.forest, borderColor: colors.forest }} onPress={() => { const it = info; setInfo(null); open(it, 'approve'); }} /> : null}
                    {acts.reject ? <Button title="Reject" variant="danger" style={{ flex: 1 }} onPress={() => { const it = info; setInfo(null); open(it, 'reject'); }} /> : null}
                  </Row>
                );
              }
              return (
                <View style={{ marginTop: 14 }}>
                  <Sub style={{ marginBottom: 8 }}>This request needs the full form (items, accounts). Open it in the browser to approve.</Sub>
                  <Button variant="outline" title="Open in browser" onPress={() => Linking.openURL(`${WEB_URL}${info.openPath || '/accounts-module/approval-center'}`).catch(() => {})} />
                </View>
              );
            })()}
          </View>
        ) : null}
      </Sheet>
      <Sheet visible={!!decision} onClose={() => setDecision(null)} title={decision?.mode === 'approve' ? 'Approve request' : 'Reject request'}>
        {decision ? (
          <View>
            <T bold>{decision.item.title}</T>
            <Sub style={{ marginBottom: 12 }}>{decision.item.requestedBy}{decision.item.amount ? ` · ${money(decision.item.amount)}` : ''}</Sub>
            {decision.mode === 'approve' && quickActions(decision.item).amount ? (
              <Input label="Approved amount" keyboardType="numeric" value={amount} onChangeText={setAmount} />
            ) : null}
            <Input label={decision.mode === 'reject' ? 'Reason' : 'Note (optional)'} value={note} onChangeText={setNote} multiline />
            <Button title={decision.mode === 'approve' ? 'Approve' : 'Reject'} loading={busy} onPress={submit}
              variant={decision.mode === 'approve' ? 'primary' : 'danger'}
              style={decision.mode === 'approve' ? { backgroundColor: colors.forest, borderColor: colors.forest } : null} />
          </View>
        ) : null}
      </Sheet>
    </>
  );
}
