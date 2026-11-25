import React, { useEffect, useState } from 'react';
import { Upload, Download, Trash2 } from 'lucide-react';
import { apiRequest, getStoredAuth } from '../api/client';

export default function FileUploader({ entityType, entityId, title = 'Medical Reports & Scans' }) {
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [category, setCategory] = useState('lab_report');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function loadFiles() {
    if (!entityId) return;
    try {
      const data = await apiRequest(`/attachments?entityType=${entityType}&entityId=${entityId}`);
      setFiles(data.items || []);
    } catch {
      // ignore initial load errors
    }
  }

  useEffect(() => {
    loadFiles();
  }, [entityType, entityId]);

  async function handleUpload(e) {
    e.preventDefault();
    setError('');
    if (!selectedFile) {
      setError('Please select a PNG, JPEG, WEBP, or PDF file (max 5 MB).');
      return;
    }
    if (selectedFile.size > 5 * 1024 * 1024) {
      setError('File exceeds 5 MB maximum upload limit.');
      return;
    }

    const formData = new FormData();
    formData.append('entityType', entityType);
    formData.append('entityId', entityId);
    formData.append('category', category);
    formData.append('file', selectedFile);

    setUploading(true);
    try {
      await apiRequest('/attachments', { method: 'POST', body: formData, isFormData: true });
      setSelectedFile(null);
      await loadFiles();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(file) {
    const auth = getStoredAuth();
    const apiBase = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/$/, '');
    const res = await fetch(`${apiBase}/attachments/${file.id}/download`, {
      headers: { Authorization: `Bearer ${auth?.accessToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.original_filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDelete(id) {
    await apiRequest(`/attachments/${id}`, { method: 'DELETE' });
    await loadFiles();
  }

  return (
    <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
      <h4 style={{ margin: '0 0 10px' }}>{title}</h4>
      {error && <div className="alert alert-error">{error}</div>}
      <form onSubmit={handleUpload} className="filters" style={{ marginBottom: 12 }}>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="lab_report">Lab Report</option>
          <option value="prescription_scan">Prescription Scan</option>
          <option value="insurance_card">Insurance / TPA Card</option>
          <option value="discharge_summary">Discharge Summary</option>
        </select>
        <input
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.pdf"
          onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
        />
        <button type="submit" className="btn btn-sm" disabled={uploading}>
          <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload'}
        </button>
      </form>

      {files.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No uploaded documents yet.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {files.map((f) => (
            <div
              key={f.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '7px 10px',
                background: 'var(--surface-muted)',
                borderRadius: 8,
                fontSize: 13,
              }}
            >
              <span>
                <strong>{f.original_filename}</strong> ·{' '}
                <span style={{ color: 'var(--text-muted)' }}>
                  {f.category.replace(/_/g, ' ')} · {(f.size_bytes / 1024).toFixed(1)} KB
                </span>
              </span>
              <span style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDownload(f)}>
                  <Download size={13} /> Download
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleDelete(f.id)}>
                  <Trash2 size={13} />
                </button>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
