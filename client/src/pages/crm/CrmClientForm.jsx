import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../../api/axios';
import {
  ErrorBanner, Field, PageHeader, PageShell, btnPrimary, cardClass, inputClass,
} from '../../components/inventory/AdjustmentKit';
import { PRIORITIES, PROPERTY_TYPES, PURPOSES, SOURCES, STATUSES, TYPES, errText } from './crmUi';

const empty = {
  name: '', phone: '', altPhone: '', email: '',
  type: 'Buyer', purpose: '', status: 'New Lead', priority: 'Medium', source: 'Referral',
  profession: '', designation: '', company: '', propertyType: 'Apartment', projectInterest: '',
  budgetMin: '', budgetMax: '', location: '', address: '',
  reqLand: '', reqFlat: '', reqFacing: '', notes: '', tags: '',
};

export default function CrmClientForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);
  const [form, setForm] = useState(empty);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEdit) return;
    api.get(`/crm/clients/${id}`)
      .then((res) => {
        const c = res.data.client;
        setForm({
          ...empty,
          ...c,
          budgetMin: c.budgetMin ?? '',
          budgetMax: c.budgetMax ?? '',
          purpose: c.purpose || '',
          tags: c.tags || '',
        });
      })
      .catch((err) => setError(errText(err, 'Could not open this client.')))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('Add the client’s name.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = isEdit
        ? await api.put(`/crm/clients/${id}`, form)
        : await api.post('/crm/clients', form);
      navigate(`/crm/clients/${res.data.id}`);
    } catch (err) {
      setError(errText(err, 'Could not save this client.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Clients', to: '/crm/clients' }, { label: isEdit ? 'Edit' : 'New' }]}
        title={isEdit ? 'Edit client' : 'Add client'}
        subtitle="Name is required. The rest can wait."
      />
      {error && <ErrorBanner message={error} />}
      {loading ? <div className="h-40 animate-pulse rounded-2xl bg-stone-100" /> : (
        <form onSubmit={onSubmit} className={`${cardClass} max-w-3xl space-y-6 p-5`}>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">1. Who they are</h2>
            <Field label="Full name">
              <input className={inputClass} value={form.name} onChange={set('name')} required placeholder="e.g. Ahmed Karim" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Phone">
                <input className={inputClass} value={form.phone || ''} onChange={set('phone')} placeholder="01XXXXXXXXX" />
              </Field>
              <Field label="Email">
                <input className={inputClass} value={form.email || ''} onChange={set('email')} placeholder="name@email.com" />
              </Field>
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">2. Deal</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Type">
                <select className={inputClass} value={form.type} onChange={set('type')}>{TYPES.map((v) => <option key={v}>{v}</option>)}</select>
              </Field>
              <Field label="Stage">
                <select className={inputClass} value={form.status} onChange={set('status')}>{STATUSES.map((v) => <option key={v}>{v}</option>)}</select>
              </Field>
              <Field label="Source">
                <select className={inputClass} value={form.source} onChange={set('source')}>{SOURCES.map((v) => <option key={v}>{v}</option>)}</select>
              </Field>
              <Field label="Priority">
                <select className={inputClass} value={form.priority} onChange={set('priority')}>{PRIORITIES.map((v) => <option key={v}>{v}</option>)}</select>
              </Field>
            </div>
          </section>

          <details className="rounded-xl border border-stone-200 bg-stone-50/60 p-4">
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">3. More details</summary>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Profession"><input className={inputClass} value={form.profession || ''} onChange={set('profession')} /></Field>
              <Field label="Designation"><input className={inputClass} value={form.designation || ''} onChange={set('designation')} /></Field>
              <Field label="Company" ><input className={inputClass} value={form.company || ''} onChange={set('company')} /></Field>
              <Field label="Other phone"><input className={inputClass} value={form.altPhone || ''} onChange={set('altPhone')} /></Field>
              <Field label="Purpose">
                <select className={inputClass} value={form.purpose || ''} onChange={set('purpose')}>
                  <option value="">Not specified</option>
                  {PURPOSES.map((v) => <option key={v}>{v}</option>)}
                </select>
              </Field>
              <Field label="Property type">
                <select className={inputClass} value={form.propertyType || ''} onChange={set('propertyType')}>
                  <option value="">Not specified</option>
                  {PROPERTY_TYPES.map((v) => <option key={v}>{v}</option>)}
                </select>
              </Field>
              <Field label="Project interest"><input className={inputClass} value={form.projectInterest || ''} onChange={set('projectInterest')} /></Field>
              <Field label="Tags"><input className={inputClass} value={form.tags || ''} onChange={set('tags')} placeholder="hot, gulshan" /></Field>
              <Field label="Budget min"><input className={inputClass} inputMode="decimal" value={form.budgetMin} onChange={set('budgetMin')} /></Field>
              <Field label="Budget max"><input className={inputClass} inputMode="decimal" value={form.budgetMax} onChange={set('budgetMax')} /></Field>
              <Field label="Preferred location"><input className={inputClass} value={form.location || ''} onChange={set('location')} /></Field>
              <Field label="Land requirement"><input className={inputClass} value={form.reqLand || ''} onChange={set('reqLand')} /></Field>
              <Field label="Flat requirement"><input className={inputClass} value={form.reqFlat || ''} onChange={set('reqFlat')} /></Field>
              <Field label="Facing"><input className={inputClass} value={form.reqFacing || ''} onChange={set('reqFacing')} /></Field>
              <div className="sm:col-span-2">
                <Field label="Address"><input className={inputClass} value={form.address || ''} onChange={set('address')} /></Field>
              </div>
              <div className="sm:col-span-2">
                <Field label="Notes">
                  <textarea className={`${inputClass} h-24 py-2`} value={form.notes || ''} onChange={set('notes')} />
                </Field>
              </div>
            </div>
          </details>

          <button type="submit" className={btnPrimary} disabled={saving}>{saving ? 'Saving…' : 'Save client'}</button>
        </form>
      )}
    </PageShell>
  );
}
