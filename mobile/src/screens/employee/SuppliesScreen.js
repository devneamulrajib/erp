// Port of PortalSuppliesPage.jsx — ask admin for office supplies (tissue, pen, notebook, ...).
import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Minus, Plus, Trash2, PackageOpen } from 'lucide-react-native';
import { getSupplyRequests, createSupplyRequest, cancelSupplyRequest } from '../../portal/api/portalEmployee';
import { Badge, Button, Card, DateField, Empty, ErrorBox, H2, Input, Loading, Notice, Row, Screen, Sub, T, useAsync } from '../../components/ui';
import { colors } from '../../theme';
import { fmtDate, errMsg } from '../../utils/format';

function Step({ n, title }) {
  return (
    <Row gap={8} style={{ marginBottom: 10 }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.lime, fontSize: 11, fontWeight: '800' }}>{n}</Text>
      </View>
      <H2>{title}</H2>
    </Row>
  );
}

function QtyBtn({ icon, onPress }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={{ width: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' }}>
      {icon}
    </Pressable>
  );
}

export default function SuppliesScreen() {
  const { data, loading, error, reload, refreshing, refresh } = useAsync(getSupplyRequests);
  const [cart, setCart] = useState([]);
  const [other, setOther] = useState('');
  const [note, setNote] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState('');

  const inCart = useMemo(() => Object.fromEntries(cart.map((c) => [c.name.toLowerCase(), c])), [cart]);
  const toggle = (item) => {
    setFormError('');
    setCart((c) => (inCart[item.name.toLowerCase()] ? c.filter((x) => x.name !== item.name) : [...c, { name: item.name, unit: item.unit, qty: 1 }]));
  };
  const setQty = (name, qty) => setCart((c) => (qty < 1 ? c.filter((x) => x.name !== name) : c.map((x) => (x.name === name ? { ...x, qty: Math.min(qty, 999) } : x))));
  const addOther = () => {
    const name = other.trim();
    if (!name) return;
    if (!inCart[name.toLowerCase()]) setCart((c) => [...c, { name, unit: 'pcs', qty: 1 }]);
    setOther('');
    setFormError('');
  };

  async function submit() {
    setDone('');
    if (!cart.length) { setFormError('Pick at least one item.'); return; }
    setSaving(true);
    setFormError('');
    try {
      await createSupplyRequest({ items: cart, note, neededBy: neededBy || null });
      setCart([]); setNote(''); setNeededBy('');
      setDone('Request sent. You will get a notification when it is approved.');
      reload();
    } catch (err) {
      setFormError(errMsg(err, 'Could not send the request.'));
    } finally {
      setSaving(false);
    }
  }

  const cancel = (id) => Alert.alert('Cancel this request?', undefined, [
    { text: 'No', style: 'cancel' },
    { text: 'Cancel request', style: 'destructive', onPress: async () => { try { await cancelSupplyRequest(id); reload(); } catch (err) { Alert.alert('Could not cancel', errMsg(err, 'Please try again.')); } } },
  ]);

  if (loading) return <Loading />;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <ErrorBox message={error} onRetry={reload} />
      <Sub style={{ marginBottom: 12 }}>Need tissue, a pen or a notebook? Pick what you need and send it to admin.</Sub>

      <Card style={{ marginBottom: 12 }}>
        <Step n="1" title="What do you need?" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(data?.catalog || []).map((item) => {
            const on = !!inCart[item.name.toLowerCase()];
            return (
              <Pressable key={item.name} onPress={() => toggle(item)}
                style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, borderWidth: 1, borderColor: on ? colors.forest : colors.border, backgroundColor: on ? colors.forest : '#fff' }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: on ? '#fff' : colors.text2 }}>{item.name}</Text>
              </Pressable>
            );
          })}
        </View>
        <Row gap={8} style={{ marginTop: 12 }}>
          <TextInput value={other} onChangeText={setOther} onSubmitEditing={addOther} maxLength={80} placeholder="Something else? Type it here" placeholderTextColor={colors.faint}
            style={{ flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: colors.text, backgroundColor: '#fff' }} />
          <Button small variant="outline" title="Add" onPress={addOther} />
        </Row>
      </Card>

      <Card style={{ marginBottom: 12 }}>
        <Step n="2" title="How many?" />
        {cart.length === 0 ? <Sub>Your picked items will show here.</Sub> : cart.map((c) => (
          <Row key={c.name} between style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.borderLight }}>
            <View style={{ flex: 1 }}><T bold numberOfLines={1}>{c.name}</T><Sub style={{ fontSize: 11 }}>{c.unit}</Sub></View>
            <Row gap={6}>
              <QtyBtn icon={<Minus size={14} color={colors.text2} />} onPress={() => setQty(c.name, c.qty - 1)} />
              <Text style={{ width: 28, textAlign: 'center', fontWeight: '700', color: colors.text }}>{c.qty}</Text>
              <QtyBtn icon={<Plus size={14} color={colors.text2} />} onPress={() => setQty(c.name, c.qty + 1)} />
              <Pressable onPress={() => setQty(c.name, 0)} hitSlop={8} style={{ marginLeft: 4 }}><Trash2 size={15} color={colors.faint} /></Pressable>
            </Row>
          </Row>
        ))}
      </Card>

      <Card style={{ marginBottom: 12 }}>
        <Step n="3" title="Details (optional)" />
        <DateField label="Needed by" value={neededBy} onChange={setNeededBy} minimumDate={new Date()} placeholder="Any day" />
        <Input label="Note for admin" value={note} onChangeText={setNote} multiline maxLength={1000} placeholder="e.g. blue pens please" />
      </Card>

      <ErrorBox message={formError} />
      <Notice message={done} />
      <Button title={`Send request${cart.length ? ` (${cart.length} item${cart.length === 1 ? '' : 's'})` : ''}`} loading={saving} onPress={submit}
        style={{ backgroundColor: colors.forest, borderColor: colors.forest, marginBottom: 22 }} />

      <H2 style={{ marginBottom: 8 }}>My supply requests</H2>
      {(data?.requests || []).length === 0 ? (
        <Empty text="No requests yet." icon={<PackageOpen size={26} color={colors.faint} />} />
      ) : data.requests.map((r) => (
        <Card key={r.id} style={{ marginBottom: 10 }}>
          <Row between><Sub>#{r.id} · {fmtDate(r.createdAt)}</Sub><Badge status={r.status} /></Row>
          <T bold style={{ marginTop: 6 }}>{r.items.map((i) => `${i.name} ×${i.qty}`).join(', ')}</T>
          {r.neededBy ? <Sub style={{ marginTop: 4 }}>Needed by {fmtDate(r.neededBy)}</Sub> : null}
          {r.adminNote ? <Sub style={{ marginTop: 4 }}>Admin: {r.adminNote}</Sub> : null}
          {r.status === 'Pending' ? (
            <Pressable onPress={() => cancel(r.id)} style={{ marginTop: 8 }}><Text style={{ color: colors.red, fontWeight: '700', fontSize: 12 }}>Cancel request</Text></Pressable>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
