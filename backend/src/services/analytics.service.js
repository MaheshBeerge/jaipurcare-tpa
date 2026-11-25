import { query } from '../db/pool.js';
import { suggestIcdCode } from './dataQuality.service.js';

/**
 * Pure calculation helpers (also unit tested directly).
 */
export function calculateAlosDays(admissions) {
  const validDurations = [];
  let missingDischargeCount = 0;

  for (const adm of admissions) {
    if (!adm.discharge_date) {
      if (adm.discharge_status === 'missing_discharge' || adm.discharge_status === 'discharged') {
        missingDischargeCount += 1;
      }
      continue;
    }
    const start = new Date(adm.admitted_at).getTime();
    const end = new Date(adm.discharge_date).getTime();
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
      continue;
    }
    const days = Math.max(0.5, (end - start) / (1000 * 60 * 60 * 24));
    validDurations.push(days);
  }

  const averageLengthOfStayDays =
    validDurations.length > 0
      ? Number((validDurations.reduce((acc, d) => acc + d, 0) / validDurations.length).toFixed(2))
      : 0;

  return {
    averageLengthOfStayDays,
    completedStaysCount: validDurations.length,
    missingDischargeCount,
  };
}

export function calculateBedOccupancy(hospitals, admissions) {
  const totalBeds = hospitals.reduce((acc, h) => acc + Number(h.total_beds || 0), 0);
  // Active inpatient beds: admitted status without discharge date (exclude stale missing_discharge > 45d)
  const now = Date.now();
  const activeOccupied = admissions.filter((a) => {
    if (a.admission_type === 'OPD_PROCEDURE') return false;
    if (a.discharge_status !== 'admitted' || a.discharge_date) return false;
    const ageDays = (now - new Date(a.admitted_at).getTime()) / (1000 * 60 * 60 * 24);
    return ageDays <= 45;
  });

  const occupancyRatePct = totalBeds > 0 ? Number(((activeOccupied.length / totalBeds) * 100).toFixed(2)) : 0;

  const byHospital = hospitals.map((h) => {
    const occupied = activeOccupied.filter((a) => a.hospital_id === h.id).length;
    const beds = Number(h.total_beds || 0);
    return {
      hospitalId: h.id,
      code: h.code,
      name: h.name,
      area: h.area,
      totalBeds: beds,
      occupiedBeds: occupied,
      occupancyRatePct: beds > 0 ? Number(((occupied / beds) * 100).toFixed(2)) : 0,
    };
  });

  return {
    totalBeds,
    occupiedBeds: activeOccupied.length,
    occupancyRatePct,
    byHospital,
  };
}

export function calculate30DayReadmissionRate(admissions, patientMap = new Map()) {
  // Resolve canonical patient key using duplicate_group_id or merged_into_patient_id so duplicate IDs are handled!
  const grouped = new Map();
  let totalIndexDischarges = 0;

  for (const adm of admissions) {
    if (!adm.discharge_date) continue;
    const p = patientMap.get(adm.patient_id);
    const canonicalKey = p?.merged_into_patient_id || p?.duplicate_group_id || adm.patient_id;
    if (!grouped.has(canonicalKey)) grouped.set(canonicalKey, []);
    grouped.get(canonicalKey).push(adm);
  }

  let readmissionsWithin30Days = 0;
  const readmittedPatients = [];

  for (const [canonicalKey, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => new Date(a.admitted_at) - new Date(b.admitted_at));
    for (let i = 0; i < sorted.length; i++) {
      const current = sorted[i];
      if (!current.discharge_date) continue;
      totalIndexDischarges += 1;
      const next = sorted[i + 1];
      if (!next) continue;

      const diffDays =
        (new Date(next.admitted_at).getTime() - new Date(current.discharge_date).getTime()) /
        (1000 * 60 * 60 * 24);
      if (diffDays >= 0 && diffDays <= 30) {
        readmissionsWithin30Days += 1;
        readmittedPatients.push({
          canonicalPatientKey: canonicalKey,
          daysBetween: Number(diffDays.toFixed(1)),
          priorAdmissionId: current.id,
          readmissionId: next.id,
        });
      }
    }
  }

  const readmissionRatePct =
    totalIndexDischarges > 0
      ? Number(((readmissionsWithin30Days / totalIndexDischarges) * 100).toFixed(2))
      : 0;

  return {
    totalIndexDischarges,
    readmissionsWithin30Days,
    readmissionRatePct,
    readmittedCases: readmittedPatients,
  };
}

export async function getAdminAnalytics(hospitalIdFilter = null) {
  const [hospitalsRes, patientsRes, admissionsRes, prescriptionsRes, appointmentsRes, jobsRes] =
    await Promise.all([
      query('SELECT id, code, name, area, total_beds, icu_beds FROM hospitals ORDER BY code ASC'),
      query('SELECT id, full_name, external_mrn, hospital_id, duplicate_group_id, is_potential_duplicate, merged_into_patient_id FROM patients'),
      query(
        hospitalIdFilter
          ? 'SELECT * FROM admissions WHERE hospital_id = $1 ORDER BY admitted_at DESC'
          : 'SELECT * FROM admissions ORDER BY admitted_at DESC',
        hospitalIdFilter ? [hospitalIdFilter] : []
      ),
      query(
        hospitalIdFilter
          ? 'SELECT id, diagnosis_code, diagnosis_text, diagnosis_normalized, status FROM prescriptions WHERE hospital_id = $1'
          : 'SELECT id, diagnosis_code, diagnosis_text, diagnosis_normalized, status FROM prescriptions',
        hospitalIdFilter ? [hospitalIdFilter] : []
      ),
      query(
        hospitalIdFilter
          ? 'SELECT id, status, visit_type FROM appointments WHERE hospital_id = $1'
          : 'SELECT id, status, visit_type FROM appointments',
        hospitalIdFilter ? [hospitalIdFilter] : []
      ),
      query('SELECT status, COUNT(*)::int AS count FROM background_jobs GROUP BY status'),
    ]);

  const hospitals = hospitalIdFilter
    ? hospitalsRes.rows.filter((h) => h.id === hospitalIdFilter)
    : hospitalsRes.rows;
  const patients = patientsRes.rows;
  const admissions = admissionsRes.rows;
  const prescriptions = prescriptionsRes.rows;
  const appointments = appointmentsRes.rows;

  const patientMap = new Map(patients.map((p) => [p.id, p]));

  const alos = calculateAlosDays(admissions);
  const occupancy = calculateBedOccupancy(hospitals, admissions);
  const readmission = calculate30DayReadmissionRate(admissions, patientMap);

  // Per-hospital ALOS & Readmission breakdown
  const hospitalBreakdown = occupancy.byHospital.map((hb) => {
    const hAdm = admissions.filter((a) => a.hospital_id === hb.hospitalId);
    const hAlos = calculateAlosDays(hAdm);
    const hReadm = calculate30DayReadmissionRate(hAdm, patientMap);
    const totalBilled = hAdm.reduce((s, a) => s + Number(a.billed_amount_inr || 0), 0);
    const totalApproved = hAdm.reduce((s, a) => s + Number(a.approved_tpa_amount_inr || 0), 0);
    return {
      ...hb,
      admissionsCount: hAdm.length,
      averageLengthOfStayDays: hAlos.averageLengthOfStayDays,
      readmissionRatePct: hReadm.readmissionRatePct,
      totalBilledInr: Number(totalBilled.toFixed(2)),
      totalApprovedTpaInr: Number(totalApproved.toFixed(2)),
    };
  });

  // Messy Data / Quality Triage summary
  const freeTextAdmissions = admissions
    .filter((a) => !a.diagnosis_code)
    .map((a) => ({
      entityType: 'admission',
      id: a.id,
      patientId: a.patient_id,
      patientName: patientMap.get(a.patient_id)?.full_name || 'Unknown',
      diagnosisText: a.diagnosis_text,
      suggestedIcd: suggestIcdCode(a.diagnosis_text),
    }));

  const freeTextPrescriptions = prescriptions
    .filter((p) => !p.diagnosis_code)
    .map((p) => ({
      entityType: 'prescription',
      id: p.id,
      diagnosisText: p.diagnosis_text,
      suggestedIcd: suggestIcdCode(p.diagnosis_text),
    }));

  const missingDischargeRecords = admissions
    .filter((a) => !a.discharge_date && (a.discharge_status === 'missing_discharge' || a.discharge_status === 'discharged'))
    .map((a) => ({
      id: a.id,
      patientId: a.patient_id,
      patientName: patientMap.get(a.patient_id)?.full_name || 'Unknown',
      hospitalId: a.hospital_id,
      admittedAt: a.admitted_at,
      ward: a.ward,
      diagnosisText: a.diagnosis_text,
    }));

  const duplicatePatients = patients
    .filter((p) => p.is_potential_duplicate)
    .map((p) => ({
      id: p.id,
      externalMrn: p.external_mrn,
      fullName: p.full_name,
      hospitalId: p.hospital_id,
      duplicateGroupId: p.duplicate_group_id,
      mergedIntoPatientId: p.merged_into_patient_id,
    }));

  return {
    kpis: {
      averageLengthOfStayDays: alos.averageLengthOfStayDays,
      completedStaysCount: alos.completedStaysCount,
      bedOccupancyRatePct: occupancy.occupancyRatePct,
      occupiedBeds: occupancy.occupiedBeds,
      totalBeds: occupancy.totalBeds,
      readmissionRate30DayPct: readmission.readmissionRatePct,
      readmissionsWithin30Days: readmission.readmissionsWithin30Days,
      totalIndexDischarges: readmission.totalIndexDischarges,
      totalAppointments: appointments.length,
      totalPrescriptions: prescriptions.length,
    },
    hospitalBreakdown,
    dataQuality: {
      freeTextDiagnosisCount: freeTextAdmissions.length + freeTextPrescriptions.length,
      missingDischargeDateCount: missingDischargeRecords.length,
      duplicatePatientCount: duplicatePatients.length,
      freeTextSamples: [...freeTextAdmissions, ...freeTextPrescriptions].slice(0, 12),
      missingDischargeSamples: missingDischargeRecords.slice(0, 12),
      duplicatePatients,
    },
    jobStats: jobsRes.rows,
  };
}
