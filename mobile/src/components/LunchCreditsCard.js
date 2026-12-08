// Missed lunch money (port of client/src/portal/components/LunchCreditsCard.jsx):
// when the office could not give lunch the employee gets a credit (e.g. ৳120 a day)
// and claims it in cash or with salary.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Banknote, HandCoins, Wallet } from 'lucide-react-native';
import { claimLunchCredits, getLunchCredits } from '../portal/api/portalEmployee';
import { Button, Card, Row, Sub, T, useAsync } from './ui';
import { colors } from '../theme';
import { errMsg } from '../utils/format';

const bdt = (n) => `৳${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const LABEL = {
  Open: ['Not claimed', colors.muted, colors.bg],
  Requested: ['Claimed', '#92400e', colors.amberSoft],
  Paid: ['Paid in cash', colors.forest, colors.lime],
  Salary: ['Added to salary', colors.white, colors.forest],
};

export default function LunchCreditsCard() {
  // 503 = not set up on the server yet: the card simply stays hidden
  const { data, reload } = useAsync(() => getLunchCredits().catch((e) => (e?.response?.status === 503 ? null : Promise.reject(e))));
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  async function claim(method) {
    setBusy(method);
    setMsg('');
    setError('');
    try {
      const r = await claimLunchCredits(method);
      setMsg(`${bdt(r.amount)} claimed ${method === 'Cash' ? 'in cash' : 'with salary'}. Admin will pay it soon.`);
      reload();
    } catch (e) {
      setError(errMsg(e, 'Could not claim.'));
    } finally {
      setBusy('');
    }
  }

  if (!data) return null;
  const s = data.summary;
  const canClaim = s.open.count > 0 || s.requested.count > 0;

  return (
    <Card style={{ marginTop: 4, marginBottom: 16 }}>
      <Row between style={{ alignItems: 'flex-start' }}>
        <Row gap={10} style={{ flex: 1 }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' }}>
            <HandCoins size={18} color={colors.forest} />
          </View>
          <View style={{ flex: 1 }}>
            <T bold>Missed lunch money</T>
            <Sub>
              {`If the office could not give you lunch, you get ${bdt(data.amountPerMiss)} for that day.`}
              {data.monthlyFee > 0 ? ` Lunch charge: ${bdt(data.monthlyFee)} a month, cut from salary.` : ''}
            </Sub>
          </View>
        </Row>
        <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
          <Text style={{ fontSize: 10, color: colors.faint, fontWeight: '700' }}>DUE TO YOU</Text>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.forest }}>{bdt(s.unpaid)}</Text>
        </View>
      </Row>

      {canClaim ? (
        <Row gap={8} style={{ marginTop: 12 }}>
          <Button title="Take in cash" style={{ flex: 1, backgroundColor: colors.forest, borderColor: colors.forest }} loading={busy === 'Cash'} disabled={!!busy}
            icon={<Banknote size={15} color={colors.white} />} onPress={() => claim('Cash')} />
          <Button title="Add to salary" variant="outline" style={{ flex: 1 }} loading={busy === 'Salary'} disabled={!!busy}
            icon={<Wallet size={15} color={colors.text2} />} onPress={() => claim('Salary')} />
        </Row>
      ) : null}
      {msg ? <Text style={{ color: colors.forest, fontSize: 12, marginTop: 8, fontWeight: '600' }}>{msg}</Text> : null}
      {error ? <Text style={{ color: colors.red, fontSize: 12, marginTop: 8 }}>{error}</Text> : null}

      {data.rows.length ? data.rows.slice(0, 30).map((r) => (
        <Row key={r.id} between style={{ paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.borderLight, marginTop: 4 }}>
          <View style={{ flex: 1 }}>
            <T>{fmt(r.date)}</T>
            <Sub numberOfLines={1}>
              {r.reason || 'Lunch not given'}
              {r.status === 'Requested' ? ` · asked ${r.claimMethod === 'Cash' ? 'cash' : 'with salary'}` : ''}
              {r.status === 'Salary' && r.salaryMonth ? ` · ${MONTHS[r.salaryMonth - 1]} ${r.salaryYear} salary` : ''}
            </Sub>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <View style={{ backgroundColor: LABEL[r.status]?.[2] || colors.bg, borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 }}>
              <Text style={{ fontSize: 10, fontWeight: '700', color: LABEL[r.status]?.[1] || colors.muted }}>{LABEL[r.status]?.[0] || r.status}</Text>
            </View>
            <T bold style={{ marginTop: 2 }}>{bdt(r.amount)}</T>
          </View>
        </Row>
      )) : <Sub style={{ marginTop: 10 }}>No missed lunches. Good!</Sub>}
    </Card>
  );
}
