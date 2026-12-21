import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../api/axios';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import Modal from '../components/Modal';
import {
  getContraVoucher, getNextContraVoucherCode, createContraVoucher, updateContraVoucher,
} from '../api/contraVoucher';
import { getChartOfAccounts, createChartOfAccount } from '../api/chartOfAccounts';
import { getChartOfGroupOptions } from '../api/chartOfGroup';

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function asList(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  return [];
}

function voucherLines(voucher) {
  return voucher?.lines || voucher?.ContraVoucherLines || [];
}

export default function ContraVoucherPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = !!id;

  const [projects, setProjects] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [groupOptions, setGroupOptions] = useState([]);

  const [voucherNo, setVoucherNo] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [titleOfWork, setTitleOfWork] = useState('');
  const [project, setProject] = useState('');
  const [task, setTask] = useState('');
  const [fromAccount, setFromAccount] = useState('');
  const [toAccount, setToAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [comment, setComment] = useState('');
  const [attachmentFile, setAttachmentFile] = useState(null);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddTarget, setQuickAddTarget] = useState('from');
  const [quickAddForm, setQuickAddForm] = useState({ chartOfGroup: '', code: '', name: '' });
  const [quickAddSaving, setQuickAddSaving] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  function reloadAccounts() {
    getChartOfAccounts().then((data) => setAccounts(asList(data))).catch(() => setAccounts([]));
  }

  useEffect(() => {
    api.get('/projects').then((res) => setProjects(asList(res.data))).catch(() => setProjects([]));
    reloadAccounts();
    getChartOfGroupOptions().then((data) => setGroupOptions(asList(data))).catch(() => setGroupOptions([]));
  }, []);

  useEffect(() => {
    if (isEdit) return;
    getNextContraVoucherCode().then(setVoucherNo).catch(() => {});
  }, [isEdit]);

  useEffect(() => {
    if (!isEdit) return;
    getContraVoucher(id).then((v) => {
      const lines = voucherLines(v);
      const fromLine = lines.find((l) => num(l.credit) > 0);
      const toLine = lines.find((l) => num(l.debit) > 0);
      setVoucherNo(v.voucherNo || '');
      setDate(v.date ? new Date(v.date).toISOString().slice(0, 10) : '');
      setTitleOfWork(v.titleOfWork || '');
      setProject(v.project || '');
      setTask(v.task || '');
      setFromAccount(fromLine?.account || '');
      setToAccount(toLine?.account || '');
      setAmount(num(v.totalDebit || toLine?.debit || fromLine?.credit) || '');
      setComment(v.comment || '');
    }).catch((err) => {
      console.error(err);
      setError('Failed to load transfer.');
    });
  }, [id, isEdit]);

  function openQuickAdd(target) {
    setQuickAddTarget(target);
    setQuickAddOpen(true);
  }

  async function handleQuickAddSubmit(e) {
    e.preventDefault();
    if (!quickAddForm.chartOfGroup || !quickAddForm.name) return;
    setQuickAddSaving(true);
    try {
      const data = await createChartOfAccount(quickAddForm);
      reloadAccounts();
      if (quickAddTarget === 'to') setToAccount(data.name);
      else setFromAccount(data.name);
      setQuickAddOpen(false);
      setQuickAddForm({ chartOfGroup: '', code: '', name: '' });
    } catch (err) {
      console.error('Failed to create account', err);
      window.alert(err.response?.data?.message || 'Could not add the account.');
    } finally {
      setQuickAddSaving(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    const amt = num(amount);
    if (!fromAccount || !toAccount || amt <= 0) {
      setError('Transfer From, Transfer To and Amount are required');
      return;
    }
    if (fromAccount === toAccount) {
      setError('Transfer From and Transfer To must be different accounts');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        voucherNo,
        date,
        project,
        titleOfWork,
        task,
        lines: [
          { account: toAccount, debit: amt, credit: 0, chequeReceiptNo: '', note: comment || '' },
          { account: fromAccount, debit: 0, credit: amt, chequeReceiptNo: '', note: comment || '' },
        ],
        comment,
        attachmentFile,
      };
      if (isEdit) {
        await updateContraVoucher(id, payload);
      } else {
        await createContraVoucher(payload);
      }
      navigate('/accounts-module/contra_list');
    } catch (err) {
      console.error('Failed to save contra voucher', err);
      setError(err.response?.data?.message || err.message || 'Failed to save transfer');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-gray-50 text-left">
      <Topbar />

      <div className="flex items-center justify-between pr-4">
        <Breadcrumb
          items={[
            { label: 'Home', to: '/dashboard' },
            { label: 'Accounts Module', to: '/dashboard' },
            { label: 'Transfer' },
          ]}
        />
        <button
          type="button"
          onClick={() => navigate('/accounts-module/contra_list')}
          className="bg-gray-800 hover:bg-gray-900 text-white text-sm font-medium px-4 py-2 rounded-md"
        >
          Back to previous
        </button>
      </div>

      <form onSubmit={handleSubmit} className="px-4 pb-10">
        {error && <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4 mb-4">{error}</div>}

        <div className="bg-white border border-gray-200 rounded-md p-4 mb-4">
          <p className="mb-4 text-sm text-slate-600">Move money from one cash or bank account to another. The ledger posts automatically.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4 mb-4">
            <Field label="Voucher No">
              <input value={voucherNo} readOnly className="input bg-gray-50" />
            </Field>
            <Field label="Project">
              <select value={project} onChange={(e) => setProject(e.target.value)} className="input">
                <option value="">Select Project</option>
                {projects.map((p) => <option key={p._id ?? p.id} value={p.name}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input" />
            </Field>
            <Field label="If Task">
              <input value={task} onChange={(e) => setTask(e.target.value)} className="input" placeholder="Select Task" />
            </Field>
            <Field label="Title/Name of Work">
              <input value={titleOfWork} onChange={(e) => setTitleOfWork(e.target.value)} className="input" placeholder="Select Title/Name of Work" />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <Field label="Transfer From">
              <div className="flex gap-2">
                <select value={fromAccount} onChange={(e) => setFromAccount(e.target.value)} className="input flex-1">
                  <option value="">Select account</option>
                  {accounts.map((a) => <option key={a.id ?? a._id} value={a.name}>{a.name}</option>)}
                </select>
                <button type="button" onClick={() => openQuickAdd('from')} className="px-3 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white font-bold">+</button>
              </div>
            </Field>
            <Field label="Transfer To">
              <div className="flex gap-2">
                <select value={toAccount} onChange={(e) => setToAccount(e.target.value)} className="input flex-1">
                  <option value="">Select account</option>
                  {accounts.map((a) => <option key={a.id ?? a._id} value={a.name}>{a.name}</option>)}
                </select>
                <button type="button" onClick={() => openQuickAdd('to')} className="px-3 rounded-md bg-emerald-500 hover:bg-emerald-600 text-white font-bold">+</button>
              </div>
            </Field>
            <Field label="Amount">
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className="input" placeholder="Amount" />
            </Field>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-md p-4 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <Field label="Note">
              <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} className="input" />
            </Field>
            <Field label="Attachment">
              <input type="file" onChange={(e) => setAttachmentFile(e.target.files?.[0] || null)} className="input" />
            </Field>
          </div>
          <div className="flex justify-center">
            <button
              type="submit"
              disabled={submitting}
              className="bg-indigo-500 hover:bg-indigo-600 text-white font-medium px-10 py-2.5 rounded-md disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </div>
      </form>

      <Modal open={quickAddOpen} title="Quick Add Chart of Account" onClose={() => setQuickAddOpen(false)}>
        <form onSubmit={handleQuickAddSubmit}>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">Chart of Group</label>
              <select
                required
                value={quickAddForm.chartOfGroup}
                onChange={(e) => setQuickAddForm((f) => ({ ...f, chartOfGroup: e.target.value }))}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
              >
                <option value="">Select value</option>
                {groupOptions.map((g) => <option key={g._id ?? g.id} value={g._id ?? g.id}>{g.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Code</label>
              <input
                value={quickAddForm.code}
                onChange={(e) => setQuickAddForm((f) => ({ ...f, code: e.target.value }))}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Account Name</label>
              <input
                required
                value={quickAddForm.name}
                onChange={(e) => setQuickAddForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-6">
            <button type="button" onClick={() => setQuickAddOpen(false)} className="bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-medium px-5 py-2 rounded-md">Close</button>
            <button type="submit" disabled={quickAddSaving} className="bg-indigo-500 hover:bg-indigo-600 text-white text-sm font-medium px-5 py-2 rounded-md disabled:opacity-50">
              {quickAddSaving ? 'Saving...' : 'Submit'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-sm text-gray-700 mb-1">{label}</label>
      {children}
    </div>
  );
}
