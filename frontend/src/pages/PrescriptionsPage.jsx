import React, { useEffect, useState } from 'react';
import { Plus, Printer, Search, Sparkles } from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function PrescriptionsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [patients, setPatients] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [q, setQ] = useState('');
  const [uncodedOnly, setUncodedOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [viewRx, setViewRx] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    patientId: '',
    hospitalId: '',
    doctorName: user?.fullName || 'Dr. Vikramaditya Sharma',
    diagnosisCode: '',
    diagnosisText: '',
    notes: '',
    labOrdersText: 'CBC, CRP',
    medications: [{ name: 'Paracetamol 650mg', dosage: '1 tab', frequency: 'SOS', durationDays: 5, instructions: 'After meals' }],
  });

  const isStaff = user?.role === 'staff' || user?.role === 'admin';

  async function loadData() {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (uncodedOnly) params.set('uncodedOnly', 'true');
    if (statusFilter) params.set('status', statusFilter);

    const [rxRes, hospRes, patRes] = await Promise.all([
      apiRequest(`/prescriptions?${params.toString()}`),
      apiRequest('/hospitals'),
      apiRequest('/patients'),
    ]);
    setItems(rxRes.items || []);
    setHospitals(hospRes.items || []);
    setPatients(patRes.items || []);
    if (!form.hospitalId && hospRes.items?.[0]) {
      setForm((f) => ({
        ...f,
        hospitalId: hospRes.items[0].id,
        patientId: patRes.items?.[0]?.id || '',
      }));
    }
  }

  useEffect(() => {
    loadData().catch((err) => setError(err.message));
  }, [uncodedOnly, statusFilter]);

  function addMedRow() {
    setForm((f) => ({
      ...f,
      medications: [...f.medications, { name: '', dosage: '1 tab', frequency: 'Once daily', durationDays: 5, instructions: 'After food' }],
    }));
  }

  function updateMedRow(idx, key, val) {
    setForm((f) => ({
      ...f,
      medications: f.medications.map((m, i) => (i === idx ? { ...m, [key]: val } : m)),
    }));
  }

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/prescriptions', {
        method: 'POST',
        body: {
          patientId: form.patientId,
          hospitalId: form.hospitalId,
          doctorName: form.doctorName,
          diagnosisCode: form.diagnosisCode.trim() || null,
          diagnosisText: form.diagnosisText,
          notes: form.notes,
          labOrders: form.labOrdersText.split(',').map((s) => s.trim()).filter(Boolean),
          medications: form.medications,
        },
      });
      setShowCreate(false);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function applySuggestedIcd(rx) {
    if (!rx.suggestedIcd?.code) return;
    await apiRequest(`/prescriptions/${rx.id}`, {
      method: 'PATCH',
      body: { diagnosisCode: rx.suggestedIcd.code },
    });
    await loadData();
  }

  return (
    <Layout title="E-Prescriptions">
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="toolbar">
          <div className="filters">
            <input
              placeholder="Search patient, doctor, diagnosis, ICD..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button className="btn btn-secondary" onClick={() => loadData()}>
              <Search size={15} /> Search
            </button>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="issued">Issued</option>
              <option value="dispensed">Dispensed</option>
              <option value="draft">Draft</option>
              <option value="void">Void</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={uncodedOnly} onChange={(e) => setUncodedOnly(e.target.checked)} />
              Messy Free-Text Only
            </label>
          </div>
          {isStaff && (
            <button className="btn" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> Issue E-Prescription
            </button>
          )}
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Issued</th>
                <th>Patient</th>
                <th>Doctor &amp; Hospital</th>
                <th>Diagnosis (ICD-10 / Free Text)</th>
                <th>Medications</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((rx) => (
                <tr key={rx.id}>
                  <td>{new Date(rx.issued_at).toLocaleDateString('en-IN')}</td>
                  <td>
                    <strong>{rx.patient_name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{rx.external_mrn}</div>
                  </td>
                  <td>
                    {rx.doctor_name}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{rx.hospital_name}</div>
                  </td>
                  <td>
                    <div>{rx.diagnosis_text}</div>
                    {rx.diagnosis_code ? (
                      <span className="badge badge-success">{rx.diagnosis_code}</span>
                    ) : (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                        <span className="badge badge-warn">Missing ICD-10</span>
                        {isStaff && rx.suggestedIcd && (
                          <button className="btn btn-secondary btn-sm" onClick={() => applySuggestedIcd(rx)}>
                            <Sparkles size={12} /> Map {rx.suggestedIcd.code}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                  <td>{(rx.medications || []).map((m) => m.name).join(', ')}</td>
                  <td><StatusBadge value={rx.status} /></td>
                  <td>
                    <button className="btn btn-secondary btn-sm" onClick={() => setViewRx(rx)}>
                      <Printer size={13} /> View / Print
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <Modal title="Issue E-Prescription" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate}>
            <div className="form-grid">
              <div className="field">
                <label>Patient</label>
                <select value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>{p.full_name} ({p.external_mrn})</option>
                  ))}
                </select>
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
                <label>Diagnosis Text</label>
                <input
                  value={form.diagnosisText}
                  onChange={(e) => setForm({ ...form, diagnosisText: e.target.value })}
                  placeholder="Clinical diagnosis or free text note"
                  required
                />
              </div>
              <div className="field">
                <label>ICD-10 Code (optional)</label>
                <input
                  value={form.diagnosisCode}
                  onChange={(e) => setForm({ ...form, diagnosisCode: e.target.value })}
                  placeholder="e.g. A90, E11.9, I10"
                />
              </div>
            </div>

            <div className="field">
              <label>Medications</label>
              {form.medications.map((m, idx) => (
                <div key={idx} className="form-grid" style={{ marginBottom: 8 }}>
                  <input placeholder="Medicine" value={m.name} onChange={(e) => updateMedRow(idx, 'name', e.target.value)} required />
                  <input placeholder="Dosage" value={m.dosage} onChange={(e) => updateMedRow(idx, 'dosage', e.target.value)} required />
                  <input placeholder="Frequency" value={m.frequency} onChange={(e) => updateMedRow(idx, 'frequency', e.target.value)} required />
                  <input type="number" min={1} placeholder="Days" value={m.durationDays} onChange={(e) => updateMedRow(idx, 'durationDays', e.target.value)} required />
                </div>
              ))}
              <button type="button" className="btn btn-secondary btn-sm" onClick={addMedRow}>
                + Add Medication
              </button>
            </div>

            <div className="field">
              <label>Lab Orders (comma separated)</label>
              <input value={form.labOrdersText} onChange={(e) => setForm({ ...form, labOrdersText: e.target.value })} />
            </div>

            <button type="submit" className="btn">Issue E-Prescription</button>
          </form>
        </Modal>
      )}

      {viewRx && (
        <Modal title="JaipurCare TPA · Digital E-Prescription" onClose={() => setViewRx(null)}>
          <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <strong>{viewRx.hospital_name}</strong>
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Prescriber: {viewRx.doctor_name}</div>
              </div>
              <StatusBadge value={viewRx.status} />
            </div>
            <p style={{ margin: '6px 0' }}>
              <strong>Patient:</strong> {viewRx.patient_name} ({viewRx.external_mrn})
            </p>
            <p style={{ margin: '6px 0' }}>
              <strong>Diagnosis:</strong> {viewRx.diagnosis_text}{' '}
              {viewRx.diagnosis_code && <span className="badge badge-success">{viewRx.diagnosis_code}</span>}
            </p>
            <h4 style={{ margin: '14px 0 6px' }}>Rx Medications</h4>
            <ul>
              {(viewRx.medications || []).map((m, i) => (
                <li key={i}>
                  <strong>{m.name}</strong> — {m.dosage}, {m.frequency} for {m.durationDays} days ({m.instructions})
                </li>
              ))}
            </ul>
            {(viewRx.lab_orders || []).length > 0 && (
              <>
                <h4 style={{ margin: '12px 0 6px' }}>Recommended Labs</h4>
                <p style={{ margin: 0 }}>{viewRx.lab_orders.join(' · ')}</p>
              </>
            )}
          </div>
          <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
            <button className="btn" onClick={() => window.print()}>
              <Printer size={15} /> Print Rx
            </button>
          </div>
        </Modal>
      )}
    </Layout>
  );
}
