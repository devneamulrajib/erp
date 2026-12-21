import { useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  getSiteWorkLookups,
  getEmployeeMaterialRequisitions,
  createEmployeeMaterialRequisition,
  getEmployeeServiceRequisitions,
  createEmployeeServiceRequisition,
  getEmployeeFundRequisitions,
  createEmployeeFundRequisition,
  getEmployeeSiteExpenses,
  createEmployeeSiteExpense,
} from '../../portal/api/portalEmployeeSiteWork';
import { Button, Card, Empty, ErrorBox, H2, Input, Loading, Screen, Select, Sub, T, useAsync } from '../../components/ui';
import { errMsg } from '../../utils/format';

const TABS = [
  { id: 'material', label: 'Material' },
  { id: 'service', label: 'Service' },
  { id: 'fund', label: 'Fund' },
  { id: 'expense', label: 'Expense' },
];

export default function SiteWorkScreen() {
  const lookups = useAsync(getSiteWorkLookups);
  const lists = useAsync(async () => {
    const [material, service, fund, expense] = await Promise.all([
      getEmployeeMaterialRequisitions(),
      getEmployeeServiceRequisitions(),
      getEmployeeFundRequisitions(),
      getEmployeeSiteExpenses(),
    ]);
    return { material, service, fund, expense };
  });
  const [tab, setTab] = useState('material');
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [itemName, setItemName] = useState('');
  const [qty, setQty] = useState('1');
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const projectOptions = useMemo(
    () => (lookups.data?.projects || []).map((p) => ({ label: p.name, value: String(p.id) })),
    [lookups.data],
  );

  async function submit() {
    setSaving(true);
    setFormError('');
    try {
      const pid = Number(projectId);
      if (tab === 'material') {
        await createEmployeeMaterialRequisition({ projectId: pid, titleOfWork: title, items: [{ itemName, demandQty: Number(qty) || 0 }] });
      } else if (tab === 'service') {
        await createEmployeeServiceRequisition({ projectId: pid, titleOfWork: title, items: [{ name: itemName || title, qtyDays: Number(qty) || 1, rate: Number(amount) || 0 }] });
      } else if (tab === 'fund') {
        await createEmployeeFundRequisition({ projectId: pid, amount: Number(amount), purpose: purpose || title, category: 'Site Expense' });
      } else {
        await createEmployeeSiteExpense({ projectId: pid, amount: Number(amount), category: purpose || 'Site Expense' });
      }
      setTitle(''); setItemName(''); setQty('1'); setAmount(''); setPurpose('');
      lists.reload();
    } catch (err) {
      setFormError(errMsg(err, 'Could not submit this request.'));
    } finally {
      setSaving(false);
    }
  }

  if (lookups.loading || lists.loading) return <Loading />;
  const rows = lists.data?.[tab] || [];

  return (
    <Screen refreshing={lists.refreshing} onRefresh={lists.refresh}>
      <Card style={{ marginBottom: 12 }}>
        <H2>Site requisitions & expenses</H2>
        <Sub>Requests go to Approval Center. Site expenses post to the ledger after approval.</Sub>
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {TABS.map((t) => (
          <Button key={t.id} title={t.label} onPress={() => setTab(t.id)} variant={tab === t.id ? 'primary' : 'ghost'} />
        ))}
      </View>
      <Card style={{ marginBottom: 12 }}>
        <ErrorBox message={formError} />
        <Select label="Project" value={projectId} onChange={setProjectId} options={projectOptions} />
        {(tab === 'material' || tab === 'service') && <Input label="Title of work" value={title} onChangeText={setTitle} />}
        {(tab === 'material' || tab === 'service') && <Input label="Item / work" value={itemName} onChangeText={setItemName} />}
        {(tab === 'material' || tab === 'service') && <Input label="Quantity" value={qty} onChangeText={setQty} keyboardType="numeric" />}
        {(tab === 'fund' || tab === 'expense' || tab === 'service') && <Input label="Amount" value={amount} onChangeText={setAmount} keyboardType="numeric" />}
        {(tab === 'fund' || tab === 'expense') && <Input label="Purpose" value={purpose} onChangeText={setPurpose} />}
        <Button title={saving ? 'Submitting…' : 'Submit for approval'} onPress={submit} disabled={saving} />
      </Card>
      {rows.map((row) => (
        <Card key={row.id} style={{ marginBottom: 10 }}>
          <T bold>{row.titleOfWork || row.purpose || row.category || row.reference || row.code}</T>
          <Sub>{row.project?.name || row.project || ''} · {row.status || 'Pending'}</Sub>
        </Card>
      ))}
      {!rows.length ? <Empty text="No submissions in this category yet." /> : null}
    </Screen>
  );
}
