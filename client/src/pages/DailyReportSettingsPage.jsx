import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Save, Eye, Send, Loader2 } from 'lucide-react';
import Topbar from '../components/Topbar';
import Breadcrumb from '../components/Breadcrumb';
import {
  getDailyReportSettings, saveDailyReportSettings, previewDailyReport, sendDailyReportNow, testWhatsAppDelivery,
} from '../api/erpSettings';

const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

const EMPTY_FORM = {
  adminWhatsappNumber: '',
  dailyReportEnabled: true,
  dailyReportTime: '19:00',
  dailyReportTimezone: 'Asia/Dhaka',
  whatsappDeliveryMode: 'none',
  whatsappApiUrl: '',
  whatsappApiToken: '',
  whatsappPhoneNumberId: '',
  twilioAccountSid: '',
  twilioAuthToken: '',
  twilioFrom: '',
  callmebotApiKey: '',
  hasCallmebotApiKey: false,
};

export default function DailyReportSettingsPage() {
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);

  const applySettings = (data) => {
    setForm((cur) => ({
      ...cur,
      ...data,
      callmebotApiKey: '',
      hasCallmebotApiKey: !!(data.hasCallmebotApiKey || data.callmebotApiKeySet),
    }));
  };

  const load = async () => {
    setLoading(true);
    try {
      applySettings(await getDailyReportSettings());
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const set = (key, value) => setForm((cur) => ({ ...cur, [key]: value }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setMsg('');
    try {
      const saved = await saveDailyReportSettings(form);
      applySettings(saved);
      setMsg('Daily report and WhatsApp settings saved.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save settings');
    } finally {
      setSaving(false);
    }
  };

  const runPreview = async () => {
    setBusy('preview');
    setError('');
    try {
      setPreview(await previewDailyReport(todayDhaka()));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not preview the report');
    } finally {
      setBusy('');
    }
  };

  const sendNow = async () => {
    setBusy('send');
    setError('');
    try {
      const r = await sendDailyReportNow(todayDhaka());
      setPreview({ text: r.text, summaryLine: r.summaryLine, whatsappShareUrl: r.shareUrl });
      setMsg(r.whatsapp?.ok ? 'Report generated and sent.' : (r.whatsapp?.skipped || 'Report archived. Use Send via WhatsApp if no API is configured.'));
    } catch (err) {
      setError(err.response?.data?.message || 'Could not generate the report');
    } finally {
      setBusy('');
    }
  };

  const sendTestWhatsApp = async () => {
    setBusy('test');
    setError('');
    setMsg('');
    try {
      const result = await testWhatsAppDelivery({
        whatsappDeliveryMode: form.whatsappDeliveryMode,
        adminWhatsappNumber: form.adminWhatsappNumber,
        callmebotApiKey: form.callmebotApiKey,
        whatsappApiToken: form.whatsappApiToken,
        whatsappPhoneNumberId: form.whatsappPhoneNumberId,
        whatsappApiUrl: form.whatsappApiUrl,
        twilioAccountSid: form.twilioAccountSid,
        twilioAuthToken: form.twilioAuthToken,
        twilioFrom: form.twilioFrom,
      });
      if (result.ok) setMsg(result.message || 'Test WhatsApp delivered.');
      else setError(result.message || 'Test WhatsApp failed.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send the test WhatsApp');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="min-h-screen bg-cream text-slate-800">
      <Topbar />
      <main className="mx-auto w-full max-w-4xl px-4 py-5 sm:px-6">
        <Breadcrumb items={[{ label: 'Home', to: '/dashboard' }, { label: 'Settings' }, { label: 'Daily Admin Report & WhatsApp' }]} />
        <div className="mt-3 mb-5">
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900">
            <MessageCircle className="text-petrol-700" size={24} />
            Daily Admin Report & WhatsApp
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            The report runs at 7:00 PM Asia/Dhaka unless you change the time. If no WhatsApp API is set, the ERP archives the report and gives a 1-click send link.
          </p>
        </div>

        {error && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
        {msg && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg}</div>}

        <form onSubmit={save} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          {loading ? <p className="text-sm text-slate-400">Loading settings…</p> : (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">Admin WhatsApp Number</label>
                <input
                  value={form.adminWhatsappNumber || ''}
                  onChange={(e) => set('adminWhatsappNumber', e.target.value)}
                  placeholder="+8801XXXXXXXXX"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!form.dailyReportEnabled} onChange={(e) => set('dailyReportEnabled', e.target.checked)} />
                Enable Daily 7:00 PM Report
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">Report time</label>
                  <input type="time" value={form.dailyReportTime || '19:00'} onChange={(e) => set('dailyReportTime', e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-500">Timezone</label>
                  <input value={form.dailyReportTimezone || 'Asia/Dhaka'} onChange={(e) => set('dailyReportTimezone', e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500">WhatsApp Delivery Mode</label>
                <select value={form.whatsappDeliveryMode || 'none'} onChange={(e) => set('whatsappDeliveryMode', e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm">
                  <option value="none">Archive + 1-click WhatsApp link</option>
                  <option value="meta">Meta WhatsApp Cloud API</option>
                  <option value="twilio">Twilio</option>
                  <option value="webhook">Custom webhook URL</option>
                  <option value="callmebot">CallMeBot (Free — direct to WhatsApp inbox)</option>
                </select>
              </div>
              {form.whatsappDeliveryMode === 'meta' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input value={form.whatsappPhoneNumberId || ''} onChange={(e) => set('whatsappPhoneNumberId', e.target.value)} placeholder="Phone number ID" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <input value={form.whatsappApiToken || ''} onChange={(e) => set('whatsappApiToken', e.target.value)} placeholder="Cloud API token" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </div>
              )}
              {form.whatsappDeliveryMode === 'twilio' && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <input value={form.twilioAccountSid || ''} onChange={(e) => set('twilioAccountSid', e.target.value)} placeholder="Twilio Account SID" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <input value={form.twilioAuthToken || ''} onChange={(e) => set('twilioAuthToken', e.target.value)} placeholder="Twilio Auth Token" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <input value={form.twilioFrom || ''} onChange={(e) => set('twilioFrom', e.target.value)} placeholder="WhatsApp from number" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </div>
              )}
              {form.whatsappDeliveryMode === 'webhook' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input value={form.whatsappApiUrl || ''} onChange={(e) => set('whatsappApiUrl', e.target.value)} placeholder="Webhook URL" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <input value={form.whatsappApiToken || ''} onChange={(e) => set('whatsappApiToken', e.target.value)} placeholder="Webhook token (optional)" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                </div>
              )}
              {form.whatsappDeliveryMode === 'callmebot' && (
                <div className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-500">CallMeBot API Key</label>
                    <input
                      type="password"
                      autoComplete="off"
                      value={form.callmebotApiKey || ''}
                      onChange={(e) => set('callmebotApiKey', e.target.value)}
                      placeholder={form.hasCallmebotApiKey ? 'Saved key on file — leave blank to keep it' : 'Paste the API key from CallMeBot'}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                    />
                    {form.hasCallmebotApiKey && (
                      <p className="mt-1 text-xs font-medium text-emerald-700">A CallMeBot API key is already saved.</p>
                    )}
                  </div>
                  <ol className="list-decimal space-y-1 pl-4 text-xs text-slate-600">
                    <li>Add the CallMeBot contact in WhatsApp.</li>
                    <li>Send <span className="font-medium text-slate-800">I allow callmebot to send me messages</span>.</li>
                    <li>Paste the returned API key here, then save.</li>
                  </ol>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-petrol-700 px-4 py-2 text-sm font-medium text-white">
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save settings
                </button>
                <button type="button" onClick={runPreview} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm">
                  {busy === 'preview' ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />} Preview Today&apos;s Report
                </button>
                <button type="button" onClick={sendTestWhatsApp} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800">
                  {busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : <MessageCircle size={14} />} Send Test WhatsApp
                </button>
                <button type="button" onClick={sendNow} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-sm">
                  {busy === 'send' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Generate & Send Now
                </button>
                <Link to="/settings/daily-reports" className="inline-flex items-center rounded-lg border border-slate-200 px-4 py-2 text-sm">Open report history</Link>
              </div>
            </>
          )}
        </form>

        {preview && (
          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Today&apos;s report preview</h2>
              {preview.whatsappShareUrl && (
                <a href={preview.whatsappShareUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-emerald-700 underline">Send via WhatsApp</a>
              )}
            </div>
            <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs text-slate-700">{preview.text}</pre>
          </div>
        )}
      </main>
    </div>
  );
}
