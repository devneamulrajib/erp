import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload } from 'lucide-react';
import api from '../../api/axios';
import {
  ErrorBanner, PageHeader, PageShell, btnPrimary, cardClass,
} from '../../components/inventory/AdjustmentKit';
import { errText } from './crmUi';

const SAMPLE = 'name,phone,email,type,status,source,tags\nAhmed Karim,01700000000,ahmed@example.com,Buyer,Lead,Facebook,hot\n';

export default function CrmImportPage() {
  const [file, setFile] = useState(null);
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      let res;
      if (file) {
        const body = new FormData();
        body.append('file', file);
        res = await api.post('/crm/clients/import', body);
      } else {
        res = await api.post('/crm/clients/import', { csv });
      }
      setResult(res.data);
    } catch (err) {
      setError(errText(err, 'Import failed.'));
    } finally {
      setBusy(false);
    }
  }

  function downloadSample() {
    const blob = new Blob([SAMPLE], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'clients-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <PageShell>
      <PageHeader
        crumbs={[{ label: 'CRM', to: '/crm' }, { label: 'Import' }]}
        title="Import clients"
        subtitle="Upload a CSV or Excel file, or paste rows. The name column is required."
      >
        <button type="button" onClick={downloadSample} className="inline-flex h-10 items-center rounded-lg border border-stone-200 bg-white px-3 text-sm font-semibold text-slate-700">Download template</button>
      </PageHeader>
      {error && <ErrorBanner message={error} />}
      <form onSubmit={onSubmit} className={`${cardClass} max-w-3xl space-y-4 p-5`}>
        <h2 className="text-sm font-semibold text-slate-900">1. File</h2>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-stone-300 px-4 py-5 text-sm text-slate-600">
          <Upload className="size-4" />
          <span>{file ? file.name : 'Choose CSV or Excel'}</span>
          <input type="file" accept=".csv,.xlsx,.xls,text/csv" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <h2 className="text-sm font-semibold text-slate-900">2. Or paste CSV</h2>
        <textarea className="h-36 w-full rounded-lg border border-stone-200 p-3 text-sm" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={SAMPLE} />
        <button className={btnPrimary} disabled={busy || (!file && !csv.trim())}>{busy ? 'Importing…' : 'Import'}</button>
      </form>
      {result && (
        <section className={`${cardClass} max-w-3xl p-5 text-sm`}>
          <p className="font-semibold text-slate-900">{result.imported} imported, {result.skipped} skipped.</p>
          {(result.errors || []).map((row) => (
            <p key={`${row.row}-${row.message}`} className="text-rose-700">Row {row.row}: {row.message}</p>
          ))}
          <Link to="/crm/clients" className="mt-3 inline-block font-semibold text-petrol-700">View clients</Link>
        </section>
      )}
    </PageShell>
  );
}
