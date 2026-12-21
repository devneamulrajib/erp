import { useEffect, useState } from 'react';
import { FileText, RefreshCw, Send } from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import { listDailyAdminReports, generateDailyAdminReport, resendDailyAdminReport, previewDailyReport } from '../api/erpSettings';

const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

export default function DailyAdminReportsPage() {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const data = await listDailyAdminReports();
      setRows(data || []);
      if (!selected && data?.[0]) setSelected(data[0]);
    } catch (err) {
      setMsg(err.response?.data?.message || 'Could not load reports');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const previewToday = async () => {
    const live = await previewDailyReport(todayDhaka());
    setSelected({
      reportDate: live.date,
      formattedText: live.text,
      summaryLine: live.summaryLine,
      whatsappShareUrl: live.whatsappShareUrl,
      structured: live,
    });
  };

  const generateNow = async () => {
    const r = await generateDailyAdminReport(todayDhaka());
    setMsg('Report generated.');
    await load();
    setSelected({
      reportDate: r.date,
      formattedText: r.text,
      summaryLine: r.summaryLine,
      whatsappShareUrl: r.shareUrl,
    });
  };

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <Topbar />
      <main className="mx-auto w-full max-w-[1200px] px-4 py-5 sm:px-6">
        <Breadcrumb items={[{ label: 'Home', to: '/dashboard' }, { label: 'Settings', to: '/settings/daily-report' }, { label: 'Daily Reports' }]} />
        <div className="mt-3 mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold"><FileText size={22} /> Daily Admin Reports</h1>
            <p className="text-sm text-slate-500">Archived 7:00 PM reports with WhatsApp share and resend.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={previewToday} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">Preview Today&apos;s Report</button>
            <button type="button" onClick={generateNow} className="inline-flex items-center gap-2 rounded-lg bg-petrol-700 px-3 py-2 text-sm text-white"><Send size={14} /> Generate & Send Now</button>
            <button type="button" onClick={load} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"><RefreshCw size={14} /></button>
          </div>
        </div>
        {msg && <p className="mb-3 text-sm text-slate-600">{msg}</p>}
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="rounded-2xl border border-slate-200 bg-white">
            {loading ? <p className="p-4 text-sm text-slate-400">Loading…</p> : rows.length === 0 ? (
              <p className="p-4 text-sm text-slate-400">No archived reports yet.</p>
            ) : rows.map((r) => (
              <button key={r.id || r.reportDate} type="button" onClick={() => setSelected(r)} className={`block w-full border-b border-slate-100 px-4 py-3 text-left text-sm ${selected?.reportDate === r.reportDate ? 'bg-petrol-50' : ''}`}>
                <div className="font-medium">{r.reportDate}</div>
                <div className="truncate text-xs text-slate-500">{r.summaryLine}</div>
              </button>
            ))}
          </aside>
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            {!selected ? <p className="text-sm text-slate-400">Select a report.</p> : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{selected.reportDate}</h2>
                  <div className="flex gap-2">
                    {selected.whatsappShareUrl && <a className="text-sm font-medium text-emerald-700 underline" href={selected.whatsappShareUrl} target="_blank" rel="noreferrer">Send via WhatsApp</a>}
                    <button type="button" className="text-sm underline" onClick={async () => { await resendDailyAdminReport(selected.reportDate); setMsg('Resent.'); }}>Resend</button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs">{selected.formattedText}</pre>
                {selected.structured && (
                  <details className="mt-3 text-xs text-slate-600">
                    <summary className="cursor-pointer font-medium">Structured breakdown</summary>
                    <pre className="mt-2 overflow-auto rounded-xl bg-slate-50 p-3">{JSON.stringify(selected.structured, null, 2)}</pre>
                  </details>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
