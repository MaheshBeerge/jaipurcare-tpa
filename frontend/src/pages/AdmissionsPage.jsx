import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AdmissionsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [q, setQ] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('');
  const [messyOnly, setMessyOnly] = useState(false);
  const [error, setError] = useState('');

  const isStaff = user?.role === 'staff' || user?.role === 'admin';

  async function loadData() {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (hospitalFilter) params.set('hospitalId', hospitalFilter);
    if (messyOnly) params.set('messyOnly', 'true');

    const [admRes, hospRes] = await Promise.all([
      apiRequest(`/admissions?${params.toString()}`),
      apiRequest('/hospitals'),
    ]);
    setItems(admRes.items || []);
    setHospitals(hospRes.items || []);
  }

  useEffect(() => {
    loadData().catch((err) => setError(err.message));
  }, [hospitalFilter, messyOnly]);

  async function resolveDischargeNow(adm) {
    const dischargeIso = new Date().toISOString();
    await apiRequest(`/admissions/${adm.id}`, {
      method: 'PATCH',
      body: { dischargeDate: dischargeIso, dischargeStatus: 'discharged' },
    });
    await loadData();
  }

  return (
    <Layout title="Admissions, Labs & TPA Billing">
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="toolbar">
          <div className="filters">
            <input
              placeholder="Search patient, ward, diagnosis..."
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
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={messyOnly} onChange={(e) => setMessyOnly(e.target.checked)} />
              Messy Records Only
            </label>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Patient</th>
                <th>Hospital &amp; Ward</th>
                <th>Dates</th>
                <th>Diagnosis &amp; Labs</th>
                <th>Billing (INR)</th>
                <th>Quality Flags</th>
                {isStaff && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td>
                    <strong>{a.patient_name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.external_mrn}</div>
                  </td>
                  <td>
                    {a.hospital_name}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {a.ward} ({a.bed_number || 'N/A'})
                    </div>
                  </td>
                  <td>
                    <div>In: {new Date(a.admitted_at).toLocaleDateString('en-IN')}</div>
                    <div>
                      Out:{' '}
                      {a.discharge_date
                        ? new Date(a.discharge_date).toLocaleDateString('en-IN')
                        : '—'}
                    </div>
                    <StatusBadge value={a.discharge_status} />
                  </td>
                  <td>
                    <div>
                      {a.diagnosis_code ? (
                        <span className="badge badge-success">{a.diagnosis_code}</span>
                      ) : (
                        <span className="badge badge-warn">Free-text</span>
                      )}{' '}
                      {a.diagnosis_text}
                    </div>
                    {(a.lab_tests || []).length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                        Labs: {a.lab_tests.map((l) => `${l.testName}: ${l.result} ${l.unit || ''}`).join(' | ')}
                      </div>
                    )}
                  </td>
                  <td>
                    <div>Billed: ₹{Number(a.billed_amount_inr).toLocaleString('en-IN')}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      TPA: ₹{Number(a.approved_tpa_amount_inr).toLocaleString('en-IN')}
                    </div>
                    <StatusBadge value={a.billing_status} />
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {(a.data_quality_flags || []).length === 0 ? (
                        <span className="badge badge-success">Clean</span>
                      ) : (
                        a.data_quality_flags.map((f) => (
                          <span key={f} className="badge badge-danger">{f}</span>
                        ))
                      )}
                    </div>
                  </td>
                  {isStaff && (
                    <td>
                      {!a.discharge_date && (
                        <button className="btn btn-secondary btn-sm" onClick={() => resolveDischargeNow(a)}>
                          Discharge Now
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}
