import React, { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import Layout from '../components/Layout';
import Modal from '../components/Modal';
import FileUploader from '../components/FileUploader';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function PatientsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [q, setQ] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('');
  const [duplicateOnly, setDuplicateOnly] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    externalMrn: '',
    hospitalId: '',
    fullName: '',
    dob: '1988-01-01',
    gender: 'Male',
    phone: '',
    policyNumber: '',
    tpaMemberId: '',
    addressJaipur: '',
  });

  const isStaff = user?.role === 'staff' || user?.role === 'admin';

  async function loadData() {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (hospitalFilter) params.set('hospitalId', hospitalFilter);
    if (duplicateOnly) params.set('duplicateOnly', 'true');

    const [pRes, hRes] = await Promise.all([
      apiRequest(`/patients?${params.toString()}`),
      apiRequest('/hospitals'),
    ]);
    setItems(pRes.items || []);
    setHospitals(hRes.items || []);
    if (!form.hospitalId && hRes.items?.[0]) {
      setForm((f) => ({ ...f, hospitalId: hRes.items[0].id }));
    }
  }

  useEffect(() => {
    loadData().catch((err) => setError(err.message));
  }, [hospitalFilter, duplicateOnly]);

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/patients', { method: 'POST', body: form });
      setShowCreate(false);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Layout title="Patients & Uploaded Documents">
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="toolbar">
          <div className="filters">
            <input
              placeholder="Search name, MRN, phone, TPA ID..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button className="btn btn-secondary" onClick={() => loadData()}>
              <Search size={15} /> Search
            </button>
            <select value={hospitalFilter} onChange={(e) => setHospitalFilter(e.target.value)}>
              <option value="">All 4 Hospitals</option>
              {hospitals.map((h) => (
                <option key={h.id} value={h.id}>{h.name}</option>
              ))}
            </select>
            {isStaff && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                <input type="checkbox" checked={duplicateOnly} onChange={(e) => setDuplicateOnly(e.target.checked)} />
                Duplicate IDs Only
              </label>
            )}
          </div>
          {isStaff && (
            <button className="btn" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> Register Patient
            </button>
          )}
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Patient Name</th>
                <th>MRN &amp; Hospital</th>
                <th>Phone</th>
                <th>TPA / Policy</th>
                <th>Data Quality</th>
                <th>Documents</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.full_name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {p.gender} · DOB {String(p.dob).slice(0, 10)}
                    </div>
                  </td>
                  <td>
                    {p.external_mrn}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.hospital_name}</div>
                  </td>
                  <td>{p.phone}</td>
                  <td>
                    {p.tpa_member_id}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{p.policy_number}</div>
                  </td>
                  <td>
                    {p.is_potential_duplicate ? (
                      <span className="badge badge-danger">Duplicate ({p.duplicate_group_id})</span>
                    ) : (
                      <span className="badge badge-success">Unique ID</span>
                    )}
                  </td>
                  <td>
                    <button className="btn btn-secondary btn-sm" onClick={() => setSelectedPatient(p)}>
                      Upload / View Docs
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selectedPatient && (
        <Modal title={`Patient Files · ${selectedPatient.full_name}`} onClose={() => setSelectedPatient(null)}>
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            MRN: {selectedPatient.external_mrn} · TPA Member: {selectedPatient.tpa_member_id}
          </p>
          <FileUploader entityType="patient" entityId={selectedPatient.id} title="Insurance Cards, Lab Reports & Scans" />
        </Modal>
      )}

      {showCreate && (
        <Modal title="Register Patient" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate}>
            <div className="form-grid">
              <div className="field">
                <label>Full Name</label>
                <input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required />
              </div>
              <div className="field">
                <label>Hospital</label>
                <select value={form.hospitalId} onChange={(e) => setForm({ ...form, hospitalId: e.target.value })}>
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>External MRN</label>
                <input value={form.externalMrn} onChange={(e) => setForm({ ...form, externalMrn: e.target.value })} required />
              </div>
              <div className="field">
                <label>Phone</label>
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>DOB</label>
                <input type="date" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} required />
              </div>
              <div className="field">
                <label>Gender</label>
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Policy Number</label>
                <input value={form.policyNumber} onChange={(e) => setForm({ ...form, policyNumber: e.target.value })} required />
              </div>
              <div className="field">
                <label>TPA Member ID</label>
                <input value={form.tpaMemberId} onChange={(e) => setForm({ ...form, tpaMemberId: e.target.value })} required />
              </div>
            </div>
            <div className="field">
              <label>Jaipur Address</label>
              <input value={form.addressJaipur} onChange={(e) => setForm({ ...form, addressJaipur: e.target.value })} />
            </div>
            <button type="submit" className="btn">Save Patient</button>
          </form>
        </Modal>
      )}
    </Layout>
  );
}
