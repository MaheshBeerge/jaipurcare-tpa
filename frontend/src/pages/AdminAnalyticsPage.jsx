import React, { useEffect, useState } from 'react';
import { RefreshCw, Play } from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function AdminAnalyticsPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [hospitalFilter, setHospitalFilter] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadAll() {
    const qs = hospitalFilter ? `?hospitalId=${hospitalFilter}` : '';
    const [analytics, hospRes] = await Promise.all([
      apiRequest(`/analytics/dashboard${qs}`),
      apiRequest('/hospitals'),
    ]);
    setData(analytics);
    setHospitals(hospRes.items || []);

    if (user?.role === 'admin') {
      const [jobsRes, notifRes] = await Promise.all([
        apiRequest('/jobs'),
        apiRequest('/analytics/notifications'),
      ]);
      setJobs(jobsRes.items || []);
      setNotifications(notifRes.items || []);
    }
  }

  useEffect(() => {
    loadAll().catch((err) => setError(err.message));
  }, [hospitalFilter]);

  async function runQualityScan() {
    setMessage('');
    const res = await apiRequest('/jobs/data-quality-scan', { method: 'POST' });
    setMessage(`Queued & processed background job ${res.job.id.slice(0, 8)} (${res.processed?.status || 'queued'}).`);
    await loadAll();
  }

  async function normalizeRx(item) {
    if (!item.suggestedIcd?.code) return;
    const endpoint = item.entityType === 'prescription' ? `/prescriptions/${item.id}` : `/admissions/${item.id}`;
    await apiRequest(endpoint, {
      method: 'PATCH',
      body: { diagnosisCode: item.suggestedIcd.code },
    });
    setMessage(`Normalized ${item.entityType} diagnosis to ICD-10 ${item.suggestedIcd.code}.`);
    await loadAll();
  }

  return (
    <Layout title="TPA Admin Analytics & Data Quality">
      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-success">{message}</div>}

      <div className="toolbar">
        <div className="filters">
          <select value={hospitalFilter} onChange={(e) => setHospitalFilter(e.target.value)}>
            <option value="">All 4 Jaipur Hospitals</option>
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
          <button className="btn btn-secondary" onClick={() => loadAll()}>
            <RefreshCw size={15} /> Refresh KPIs
          </button>
        </div>
        {user?.role === 'admin' && (
          <button className="btn" onClick={runQualityScan}>
            <Play size={15} /> Run Background Quality Scan
          </button>
        )}
      </div>

      {data && (
        <>
          <div className="grid-4">
            <div className="card">
              <div className="kpi-label">Average Length of Stay (ALOS)</div>
              <div className="kpi-value">{data.kpis.averageLengthOfStayDays} days</div>
              <div className="kpi-sub">
                Across {data.kpis.completedStaysCount} completed IPD stays (missing dates excluded)
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">Bed Occupancy Rate</div>
              <div className="kpi-value">{data.kpis.bedOccupancyRatePct}%</div>
              <div className="kpi-sub">
                {data.kpis.occupiedBeds} occupied of {data.kpis.totalBeds} licensed beds
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">30-Day Readmission Rate</div>
              <div className="kpi-value">{data.kpis.readmissionRate30DayPct}%</div>
              <div className="kpi-sub">
                {data.kpis.readmissionsWithin30Days} readmissions / {data.kpis.totalIndexDischarges} discharges (duplicate-aware)
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">Messy Data Flags</div>
              <div className="kpi-value">
                {data.dataQuality.freeTextDiagnosisCount +
                  data.dataQuality.missingDischargeDateCount +
                  data.dataQuality.duplicatePatientCount}
              </div>
              <div className="kpi-sub">
                {data.dataQuality.freeTextDiagnosisCount} free-text · {data.dataQuality.missingDischargeDateCount} missing dates · {data.dataQuality.duplicatePatientCount} duplicate IDs
              </div>
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Hospital Performance Breakdown</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Hospital</th>
                    <th>Occupancy</th>
                    <th>ALOS (Days)</th>
                    <th>30-Day Readmit</th>
                    <th>Billed vs TPA Approved</th>
                  </tr>
                </thead>
                <tbody>
                  {data.hospitalBreakdown.map((h) => (
                    <tr key={h.hospitalId}>
                      <td>
                        <strong>{h.name}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {h.code} · {h.area}
                        </div>
                      </td>
                      <td style={{ minWidth: 180 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                          <span>{h.occupiedBeds}/{h.totalBeds} beds</span>
                          <strong>{h.occupancyRatePct}%</strong>
                        </div>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${Math.min(100, h.occupancyRatePct)}%` }} />
                        </div>
                      </td>
                      <td>{h.averageLengthOfStayDays}</td>
                      <td>{h.readmissionRatePct}%</td>
                      <td>
                        <div>₹{h.totalBilledInr.toLocaleString('en-IN')}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          Approved: ₹{h.totalApprovedTpaInr.toLocaleString('en-IN')}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Messy Free-Text Diagnoses (Triage)</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Free-Text Diagnosis</th>
                      <th>Suggested ICD-10</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.dataQuality.freeTextSamples.map((item) => (
                      <tr key={`${item.entityType}-${item.id}`}>
                        <td><span className="badge">{item.entityType}</span></td>
                        <td>{item.diagnosisText}</td>
                        <td>
                          {item.suggestedIcd ? (
                            <button className="btn btn-secondary btn-sm" onClick={() => normalizeRx(item)}>
                              Apply {item.suggestedIcd.code}
                            </button>
                          ) : (
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Manual review</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h3 style={{ marginTop: 0 }}>Duplicate Registrations &amp; Missing Discharges</h3>
              <h4 style={{ marginBottom: 6 }}>Potential Duplicate Patient IDs</h4>
              <ul style={{ marginTop: 0 }}>
                {data.dataQuality.duplicatePatients.map((d) => (
                  <li key={d.id} style={{ fontSize: 13 }}>
                    <strong>{d.fullName}</strong> ({d.externalMrn}) — Group <code>{d.duplicateGroupId}</code>
                  </li>
                ))}
              </ul>
              <h4 style={{ marginBottom: 6 }}>Missing Discharge Dates</h4>
              <ul style={{ marginTop: 0 }}>
                {data.dataQuality.missingDischargeSamples.map((m) => (
                  <li key={m.id} style={{ fontSize: 13 }}>
                    <strong>{m.patientName}</strong> · {m.ward} · Admitted {new Date(m.admittedAt).toLocaleDateString('en-IN')}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {user?.role === 'admin' && (
            <div className="grid-2">
              <div className="card">
                <h3 style={{ marginTop: 0 }}>Background Job Queue</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Job Type</th>
                        <th>Status</th>
                        <th>Attempts</th>
                      </tr>
                    </thead>
                    <tbody>
                      {jobs.slice(0, 8).map((j) => (
                        <tr key={j.id}>
                          <td>{j.job_type}</td>
                          <td><StatusBadge value={j.status} /></td>
                          <td>{j.attempts}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card">
                <h3 style={{ marginTop: 0 }}>Email Notification Log</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Recipient</th>
                        <th>Subject</th>
                        <th>Mode</th>
                      </tr>
                    </thead>
                    <tbody>
                      {notifications.slice(0, 8).map((n) => (
                        <tr key={n.id}>
                          <td>{n.recipient_email}</td>
                          <td>{n.subject}</td>
                          <td><StatusBadge value={n.delivery_mode} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </Layout>
  );
}
