import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function DashboardPage() {
  const { user } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest('/appointments'),
      apiRequest('/prescriptions'),
      apiRequest('/hospitals'),
    ])
      .then(([appts, rxs, hosps]) => {
        setAppointments(appts.items || []);
        setPrescriptions(rxs.items || []);
        setHospitals(hosps.items || []);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout title="Clinic & TPA Overview">
      <div className="grid-4">
        <div className="card">
          <div className="kpi-label">Signed In As</div>
          <div className="kpi-value" style={{ fontSize: 20 }}>{user?.fullName}</div>
          <div className="kpi-sub">Role: {user?.role}</div>
        </div>
        <div className="card">
          <div className="kpi-label">Appointments</div>
          <div className="kpi-value">{appointments.length}</div>
          <div className="kpi-sub">
            <Link to="/appointments">Manage OPD &amp; pre-auth visits</Link>
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">E-Prescriptions</div>
          <div className="kpi-value">{prescriptions.length}</div>
          <div className="kpi-sub">
            <Link to="/prescriptions">View digital Rx &amp; lab orders</Link>
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">Jaipur Network Hospitals</div>
          <div className="kpi-value">{hospitals.length}</div>
          <div className="kpi-sub">SMS, Malviya Nagar, Vaishali, Mansarovar</div>
        </div>
      </div>

      {loading ? (
        <div className="card">Loading overview...</div>
      ) : (
        <div className="grid-2">
          <div className="card">
            <div className="toolbar">
              <h3 style={{ margin: 0 }}>Recent Appointments</h3>
              <Link to="/appointments" className="btn btn-secondary btn-sm">View all</Link>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Hospital</th>
                    <th>Doctor</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {appointments.slice(0, 5).map((a) => (
                    <tr key={a.id}>
                      <td>{a.patient_name}</td>
                      <td>{a.hospital_code}</td>
                      <td>{a.doctor_name}</td>
                      <td><StatusBadge value={a.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="toolbar">
              <h3 style={{ margin: 0 }}>Recent E-Prescriptions</h3>
              <Link to="/prescriptions" className="btn btn-secondary btn-sm">View all</Link>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Diagnosis</th>
                    <th>ICD-10</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {prescriptions.slice(0, 5).map((rx) => (
                    <tr key={rx.id}>
                      <td>{rx.patient_name}</td>
                      <td>{rx.diagnosis_text}</td>
                      <td>
                        {rx.diagnosis_code ? (
                          <span className="badge badge-success">{rx.diagnosis_code}</span>
                        ) : (
                          <span className="badge badge-warn">Free-text</span>
                        )}
                      </td>
                      <td><StatusBadge value={rx.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
