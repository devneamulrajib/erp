import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, X } from 'lucide-react';
import { createCustomer, getNextCustomerCode } from '../api/customer';
import { createContact, getNextContactCode } from '../api/contactAccounts';

const EMPTY_NOMINEE = { name: '', nid: '', relation: '', percentage: '' };

const EMPTY_FORM = {
  code: '',
  name: '',
  mobile: '',
  email: '',
  nid: '',
  address: '',
  createUser: false,
};

const inputClass =
  'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#0d5965]/50 focus:ring-4 focus:ring-[#0d5965]/10';

export default function CustomerAddModal({
  open = true,
  onClose,
  onCreated,
  source = 'customer',
}) {
  const nameRef = useRef(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [nominees, setNominees] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const allowNominees = source !== 'contact';

  useEffect(() => {
    if (!open) return undefined;
    setForm(EMPTY_FORM);
    setNominees([]);
    setError('');
    setSaving(false);

    const loadCode = source === 'contact'
      ? getNextContactCode('Customer').then(({ data }) => data.code)
      : getNextCustomerCode();

    loadCode
      .then((code) => setForm((f) => ({ ...f, code: code || '' })))
      .catch(() => {});

    const focusTimer = window.setTimeout(() => nameRef.current?.focus(), 40);
    return () => window.clearTimeout(focusTimer);
  }, [open, source]);

  useEffect(() => {
    if (!open) return undefined;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const prevOverflow = document.body.style.overflow;

    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  function updateField(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }
  function updateNominee(index, key, value) {
    setNominees((prev) => prev.map((n, i) => (i === index ? { ...n, [key]: value } : n)));
  }
  function addNomineeRow() {
    setNominees((prev) => [...prev, { ...EMPTY_NOMINEE }]);
  }
  function removeNomineeRow(index) {
    setNominees((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e) {
    e?.preventDefault();
    const name = form.name.trim();
    const mobile = form.mobile.trim();
    if (!name || !mobile) {
      setError('Full name and mobile number are required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      let customer;
      if (source === 'contact') {
        const fd = new FormData();
        fd.append('code', form.code);
        fd.append('name', name);
        fd.append('mobile', mobile);
        fd.append('email', form.email.trim());
        fd.append('nid', form.nid.trim());
        fd.append('address', form.address.trim());
        fd.append('contactType', 'Customer');
        const { data } = await createContact(fd);
        customer = data;
      } else {
        customer = await createCustomer({
          code: form.code,
          name,
          mobile,
          email: form.email.trim(),
          nid: form.nid.trim(),
          address: form.address.trim(),
          createUser: !!form.createUser,
          nominees: nominees.filter((n) => n.name.trim()),
        });
      }
      onCreated?.(customer);
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to create customer');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[1000000] flex items-start justify-center overflow-y-auto bg-slate-950/40 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-add-title"
        className="my-auto flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="customer-add-title" className="text-[15px] font-semibold text-slate-950">Add customer</h2>
            <p className="mt-0.5 text-xs text-slate-500">Name and mobile are enough to get started.</p>
          </div>
          <div className="flex items-center gap-2">
            {form.code ? (
              <span className="inline-flex items-center rounded-full bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium tracking-wide text-slate-600 ring-1 ring-inset ring-slate-200">
                {form.code}
              </span>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="flex size-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {error && (
              <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Full Name" required>
                <input
                  ref={nameRef}
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="e.g. Sajjad Hossain"
                  autoComplete="name"
                  className={inputClass}
                />
              </Field>
              <Field label="Mobile Number" required>
                <input
                  value={form.mobile}
                  onChange={(e) => updateField('mobile', e.target.value)}
                  placeholder="017XXXXXXXX"
                  autoComplete="tel"
                  inputMode="tel"
                  className={inputClass}
                />
              </Field>
              <Field label="Email">
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  className={inputClass}
                />
              </Field>
              <Field label="NID Number">
                <input
                  value={form.nid}
                  onChange={(e) => updateField('nid', e.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Address">
                  <input
                    value={form.address}
                    onChange={(e) => updateField('address', e.target.value)}
                    placeholder="House, road, area"
                    autoComplete="street-address"
                    className={inputClass}
                  />
                </Field>
              </div>
            </div>

            {source !== 'contact' ? (
              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-3">
                <input
                  id="create-portal-login"
                  type="checkbox"
                  checked={form.createUser}
                  onChange={(e) => updateField('createUser', e.target.checked)}
                  className="mt-0.5 size-4 rounded border-slate-300 text-[#0d5965] focus:ring-[#0d5965]/30"
                />
                <span>
                  <span className="block text-sm font-medium text-slate-800">Create portal login</span>
                  <span className="mt-0.5 block text-xs text-slate-500">Optional. Lets this customer sign in to the customer portal later.</span>
                </span>
              </label>
            ) : null}

            {allowNominees ? (
              <div className="mt-4">
                {nominees.length === 0 ? (
                  <button
                    type="button"
                    onClick={addNomineeRow}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0d5965] hover:text-[#0c4851]"
                  >
                    <Plus size={15} /> Add nominee
                  </button>
                ) : (
                  <div className="rounded-xl border border-slate-200">
                    <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                      <p className="text-sm font-medium text-slate-800">Nominee details <span className="font-normal text-slate-400">(optional)</span></p>
                      <button
                        type="button"
                        onClick={addNomineeRow}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0d5965] hover:text-[#0c4851]"
                      >
                        <Plus size={13} /> Add another
                      </button>
                    </div>
                    <div className="space-y-3 p-3">
                      {nominees.map((n, i) => (
                        <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1.3fr_1fr_1fr_0.7fr_auto]">
                          <input value={n.name} onChange={(e) => updateNominee(i, 'name', e.target.value)} placeholder="Nominee name" className={inputClass} />
                          <input value={n.nid} onChange={(e) => updateNominee(i, 'nid', e.target.value)} placeholder="NID" className={inputClass} />
                          <input value={n.relation} onChange={(e) => updateNominee(i, 'relation', e.target.value)} placeholder="Relation" className={inputClass} />
                          <input type="number" min="0" max="100" value={n.percentage} onChange={(e) => updateNominee(i, 'percentage', e.target.value)} placeholder="Share %" className={inputClass} />
                          <button
                            type="button"
                            onClick={() => removeNomineeRow(i)}
                            className="flex h-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label="Remove nominee"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0d5965] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0c4851] disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save customer'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

function Field({ label, required, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-slate-500">
        {label}{required && <span className="ml-0.5 text-rose-500">*</span>}
      </label>
      {children}
    </div>
  );
}
