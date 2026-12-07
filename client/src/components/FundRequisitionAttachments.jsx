import { useRef, useState } from 'react';
import { Download, Eye, FileText, Image as ImageIcon, Paperclip, Trash2, Upload } from 'lucide-react';
import {
  deleteFundRequisitionFile,
  openFundRequisitionFile,
  uploadFundRequisitionFiles,
} from '../api/fundRequisition';

export const FUND_FILE_ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.xlsx,.xls,.csv,.docx,.doc';

export function fileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1048576) return `${(n / 1048576).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

const isImage = (f) => String(f.mime || '').startsWith('image/');

/**
 * Bill / receipt files on a fund requisition.
 * - canUpload: show "Add files"
 * - canRemove: show the remove button on each file
 * - onUpdated(row): called with the refreshed requisition after a change
 */
export default function FundRequisitionAttachments({ row, canUpload, canRemove, onUpdated, onMessage }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const files = Array.isArray(row?.attachments) ? row.attachments : [];

  async function handlePick(e) {
    const picked = [...(e.target.files || [])];
    e.target.value = '';
    if (!picked.length) return;
    setBusy(true);
    setError('');
    try {
      const updated = await uploadFundRequisitionFiles(row.id, picked);
      onUpdated?.(updated);
      onMessage?.(`${picked.length} file${picked.length === 1 ? '' : 's'} attached.`);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not upload the file.');
    } finally {
      setBusy(false);
    }
  }

  async function handleOpen(file, download) {
    setError('');
    try {
      await openFundRequisitionFile(row.id, file, { download });
    } catch (err) {
      setError(err.response?.status === 404 ? 'This file could not be found.' : 'Could not open the file.');
    }
  }

  async function handleRemove(file) {
    if (!window.confirm(`Remove "${file.name}"?`)) return;
    setBusy(true);
    setError('');
    try {
      const updated = await deleteFundRequisitionFile(row.id, file.id);
      onUpdated?.(updated);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not remove the file.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Paperclip className="size-4 text-slate-400" /> Bills &amp; receipts
          {files.length > 0 && <span className="font-normal text-slate-400">({files.length})</span>}
        </h4>
        {canUpload && (
          <>
            <input ref={inputRef} type="file" multiple accept={FUND_FILE_ACCEPT} className="hidden" onChange={handlePick} />
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-forest hover:bg-lime-50 disabled:opacity-50"
            >
              <Upload className="size-3.5" /> {busy ? 'Uploading…' : 'Add files'}
            </button>
          </>
        )}
      </div>
      {error && <p className="mb-2 text-xs text-rose-700">{error}</p>}
      {files.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-200 px-3 py-3 text-xs text-slate-500">
          No files yet.{canUpload ? ' Add a photo or PDF of the bill or receipt (up to 10 MB each).' : ''}
        </p>
      ) : (
        <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2">
              {isImage(f) ? <ImageIcon className="size-4 shrink-0 text-slate-400" /> : <FileText className="size-4 shrink-0 text-slate-400" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800" title={f.name}>{f.name}</p>
                <p className="text-[11px] text-slate-400">{fileSize(f.size)}{f.uploadedBy ? ` · ${f.uploadedBy}` : ''}</p>
              </div>
              <button type="button" title="View" onClick={() => handleOpen(f, false)} className="rounded-md p-1.5 text-slate-500 hover:bg-stone-100 hover:text-forest">
                <Eye className="size-4" />
              </button>
              <button type="button" title="Download" onClick={() => handleOpen(f, true)} className="rounded-md p-1.5 text-slate-500 hover:bg-stone-100 hover:text-forest">
                <Download className="size-4" />
              </button>
              {canRemove && (
                <button type="button" title="Remove" disabled={busy} onClick={() => handleRemove(f)} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50">
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
