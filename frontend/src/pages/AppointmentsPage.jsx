import React, { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import Modal from '../components/Modal';
import FileUploader from '../components/FileUploader';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AppointmentsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [patients, setPatients] = useState([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [hospitalFilter, setHospitalFilter] = useState('');
  const [visitTypeFilter, setVisitTypeFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [activeAppt, setActiveAppt] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    patientId: user?.patientId || '',
    hospitalId: '',
    doctorName: 'Dr. Vikramaditya Sharma',
    department: 'General Medicine',
    scheduledAt: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    visitType: 'OPD',
    chiefComplaint: '',
  });

  async function loadData() {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (statusFilter) params.set('status', statusFilter);
    if (hospitalFilter) params.set('hospitalId', hospitalFilter);
    if (visitTypeFilter) params.set('visitType', visitTypeFilter);

    const [apptRes, hospRes, patRes] = await Promise.all([
      apiRequest(`/appointments?${params.toString()}`),
      apiRequest('/hospitals'),
      apiRequest('/patients'),
    ]);
    setItems(apptRes.items || []);
    setHospitals(hospRes.items || []);
    setPatients(patRes.items || []);
    if (!form.hospitalId && hospRes.items?.[0]) {
      setForm((f) => ({
        ...f,
        hospitalId: hospRes.items[0].id,
        patientId: f.patientId || patRes.items?.[0]?.id || '',
      }));
    }
  }

  useEffect(() => {
    loadData().catch((err) => setError(err.message));
  }, [statusFilter, hospitalFilter, visitTypeFilter]);

  async function handleCreate(e) {
    e.preventDefault();
    setError('');
    if (form.chiefComplaint.trim().length < 3) {
      setError('Chief complaint must be at least 3 characters.');
      return;
    }
    try {
      await apiRequest('/appointments', {
        method: 'POST',
        body: {
          ...form,
          scheduledAt: new Date(form.scheduledAt).toISOString(),
        },
      });
      setShowCreate(false);
      setForm((f) => ({ ...f, chiefComplaint: '' }));
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateStatus(id, status) {
    try {
      await apiRequest(`/appointments/${id}`, { method: 'PATCH', body: { status } });
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  }

  const isStaff = user?.role === 'staff' || user?.role === 'admin';

  return (
    <Layout title="Clinic Appointments">
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="toolbar">
          <div className="filters">
            <input
              placeholder="Search patient, doctor, complaint..."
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
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="scheduled">Scheduled</option>
              <option value="checked_in">Checked In</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <select value={visitTypeFilter} onChange={(e) => setVisitTypeFilter(e.target.value)}>
              <option value="">All Visit Types</option>
              <option value="OPD">OPD</option>
              <option value="FOLLOW_UP">Follow-Up</option>
              <option value="TELECONSULT">Teleconsult</option>
              <option value="TPA_PREAUTH">TPA Pre-Auth</option>
            </select>
          </div>
          <button className="btn" onClick={() => setShowCreate(true)}>
            <Plus size={16} /> Book Appointment
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Scheduled</th>
                <th>Patient</th>
                <th>Hospital</th>
                <th>Doctor &amp; Dept</th>
                <th>Type</th>
                <th>Complaint</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td>{new Date(a.scheduled_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td>
                    <strong>{a.patient_name}</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.external_mrn}</div>
                  </td>
                  <td>{a.hospital_name}</td>
                  <td>
                    {a.doctor_name}
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{a.department}</div>
                  </td>
                  <td><span className="badge">{a.visit_type}</span></td>
                  <td>{a.chief_complaint}</td>
                  <td><StatusBadge value={a.status} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {isStaff && a.status === 'scheduled' && (
                        <button className="btn btn-secondary btn-sm" onClick={() => updateStatus(a.id, 'checked_in')}>
                          Check In
                        </button>
                      )}
                      {isStaff && a.status !== 'completed' && a.status !== 'cancelled' && (
                        <button className="btn btn-secondary btn-sm" onClick={() => updateStatus(a.id, 'completed')}>
                          Complete
                        </button>
                      )}
                      {a.status === 'scheduled' && (
                        <button className="btn btn-secondary btn-sm" onClick={() => updateStatus(a.id, 'cancelled')}>
                          Cancel
                        </button>
                      )}
                      <button className="btn btn-secondary btn-sm" onClick={() => setActiveAppt(a)}>
                        Docs
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    No appointments match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <Modal title="Book Clinic Appointment" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate}>
            {isStaff && (
              <div className="field">
                <label>Patient</label>
                <select value={form.patientId} onChange={(e) => setForm({ ...form, patientId: e.target.value })}>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.external_mrn})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-grid">
              <div className="field">
                <label>Hospital</label>
                <select value={form.hospitalId} onChange={(e) => setForm({ ...form, hospitalId: e.target.value })}>
                  {hospitals.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Visit Type</label>
                <select value={form.visitType} onChange={(e) => setForm({ ...form, visitType: e.target.value })}>
                  <option value="OPD">OPD Consultation</option>
                  <option value="FOLLOW_UP">Follow-Up</option>
                  <option value="TELECONSULT">Teleconsult</option>
                  <option value="TPA_PREAUTH">TPA Pre-Auth Eval</option>
                </select>
              </div>
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Doctor Name</label>
                <input value={form.doctorName} onChange={(e) => setForm({ ...form, doctorName: e.target.value })} required />
              </div>
              <div className="field">
                <label>Department</label>
                <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} required />
              </div>
            </div>
            <div className="field">
              <label>Scheduled Date &amp; Time</label>
              <input
                type="datetime-local"
                value={form.scheduledAt}
                onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
                required
              />
            </div>
            <div className="field">
              <label>Chief Complaint</label>
              <textarea
                rows={3}
                value={form.chiefComplaint}
                onChange={(e) => setForm({ ...form, chiefComplaint: e.target.value })}
                placeholder="Describe symptoms or pre-auth reason..."
                required
              />
            </div>
            <button type="submit" className="btn">Confirm Appointment</button>
          </form>
        </Modal>
      )}

      {activeAppt && (
        <Modal title={`Documents · ${activeAppt.patient_name}`} onClose={() => setActiveAppt(null)}>
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Appointment with {activeAppt.doctor_name} ({activeAppt.department})
          </p>
          <FileUploader entityType="appointment" entityId={activeAppt.id} title="Upload Referral or Lab Report" />
        </Modal>
      )}
    </Layout>
  );
}
