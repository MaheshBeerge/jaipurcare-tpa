import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { getPool, withTransaction } from './pool.js';
import { runMigrations } from './migrate.js';
import { computeAdmissionQualityFlags } from '../services/dataQuality.service.js';
import { logger } from '../utils/logger.js';

function daysAgoIso(days, hour = 10) {
  const d = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

function daysFromNowIso(days, hour = 11) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  d.setUTCHours(hour, 30, 0, 0);
  return d.toISOString();
}

export async function seedDatabase({ force = false } = {}) {
  const pool = getPool();
  const existing = await pool.query('SELECT COUNT(*)::int AS cnt FROM hospitals');
  if (existing.rows[0].cnt > 0 && !force) {
    logger.info('Database already seeded; skipping seed');
    return false;
  }

  await withTransaction(async (client) => {
    if (force) {
      await client.query(
        'TRUNCATE notification_logs, background_jobs, audit_logs, attachments, admissions, prescriptions, appointments, refresh_tokens, users, patients, hospitals CASCADE'
      );
    }

    // 1. Seed 4 Jaipur Network Hospitals
    const hospitalSeeds = [
      { code: 'HOSP-JPR-01', name: 'SMS Super Speciality Clinic', area: 'JLN Marg, Jaipur', totalBeds: 40, icuBeds: 10, phone: '0141-2560291' },
      { code: 'HOSP-JPR-02', name: 'Malviya Nagar Heart & Care Centre', area: 'Malviya Nagar, Jaipur', totalBeds: 30, icuBeds: 8, phone: '0141-2554400' },
      { code: 'HOSP-JPR-03', name: 'Vaishali Nagar Polyclinic & Diagnostics', area: 'Vaishali Nagar, Jaipur', totalBeds: 25, icuBeds: 5, phone: '0141-2358811' },
      { code: 'HOSP-JPR-04', name: 'Mansarovar Multi-Care Hospital', area: 'Mansarovar, Jaipur', totalBeds: 35, icuBeds: 7, phone: '0141-2783390' },
    ];

    const hospitals = [];
    for (const h of hospitalSeeds) {
      const res = await client.query(
        `INSERT INTO hospitals (code, name, area, total_beds, icu_beds, phone)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [h.code, h.name, h.area, h.totalBeds, h.icuBeds, h.phone]
      );
      hospitals.push(res.rows[0]);
    }
    const [h1, h2, h3, h4] = hospitals;

    // 2. Seed 12 Anonymised Patients across 4 Hospitals (including 2 duplicate registrations across IDs)
    const patientSeeds = [
      { mrn: 'SMS-1001', h: h1, name: 'Aarav Mehta', dob: '1989-04-12', gender: 'Male', phone: '9829011223', abha: '91-1234-5678-0001', pol: 'JPR-POL-8801', tpa: 'TPA-JPR-5001', bg: 'B+', addr: 'C-Scheme, Jaipur', dupGroup: null, isDup: false },
      { mrn: 'SMS-1002', h: h1, name: 'Rameshwar Lal Sharma', dob: '1965-08-21', gender: 'Male', phone: '9829044556', abha: '91-1234-5678-0002', pol: 'JPR-POL-8802', tpa: 'TPA-JPR-5002', bg: 'O+', addr: 'Bapu Nagar, Jaipur', dupGroup: 'DUP-JPR-101', isDup: true },
      { mrn: 'VSH-3009', h: h3, name: 'Rameshwar L. Sharma', dob: '1965-08-21', gender: 'Male', phone: '9829044556', abha: null, pol: 'JPR-POL-8802', tpa: 'TPA-JPR-5099', bg: 'O+', addr: 'Bapu Nagar / Vaishali, Jaipur', dupGroup: 'DUP-JPR-101', isDup: true },
      { mrn: 'MLV-2001', h: h2, name: 'Sunita Devi Khandelwal', dob: '1972-11-05', gender: 'Female', phone: '9829077889', abha: '91-1234-5678-0003', pol: 'JPR-POL-8803', tpa: 'TPA-JPR-5003', bg: 'A+', addr: 'Malviya Nagar Sec-4, Jaipur', dupGroup: 'DUP-JPR-102', isDup: true },
      { mrn: 'MNS-4014', h: h4, name: 'Sunita Khandelwal', dob: '1972-11-05', gender: 'Female', phone: '9829077889', abha: null, pol: 'JPR-POL-8803', tpa: 'TPA-JPR-5114', bg: 'A+', addr: 'Malviya Nagar, Jaipur', dupGroup: 'DUP-JPR-102', isDup: true },
      { mrn: 'MLV-2002', h: h2, name: 'Priya Rathore', dob: '1994-02-18', gender: 'Female', phone: '9828112233', abha: '91-1234-5678-0004', pol: 'JPR-POL-8804', tpa: 'TPA-JPR-5004', bg: 'AB+', addr: 'Tonk Road, Jaipur', dupGroup: null, isDup: false },
      { mrn: 'VSH-3001', h: h3, name: 'Vikram Singh Shekhawat', dob: '1981-07-09', gender: 'Male', phone: '9828223344', abha: '91-1234-5678-0005', pol: 'JPR-POL-8805', tpa: 'TPA-JPR-5005', bg: 'O-', addr: 'Vaishali Nagar, Jaipur', dupGroup: null, isDup: false },
      { mrn: 'MNS-4001', h: h4, name: 'Farida Bano', dob: '1968-01-30', gender: 'Female', phone: '9828334455', abha: '91-1234-5678-0006', pol: 'JPR-POL-8806', tpa: 'TPA-JPR-5006', bg: 'B-', addr: 'Mansarovar Sec-7, Jaipur', dupGroup: null, isDup: false },
      { mrn: 'SMS-1003', h: h1, name: 'Devendra Agarwal', dob: '1958-09-14', gender: 'Male', phone: '9828445566', abha: '91-1234-5678-0007', pol: 'JPR-POL-8807', tpa: 'TPA-JPR-5007', bg: 'A-', addr: 'Raja Park, Jaipur', dupGroup: null, isDup: false },
      { mrn: 'MLV-2003', h: h2, name: 'Kavita Joshi', dob: '1986-06-23', gender: 'Female', phone: '9828556677', abha: '91-1234-5678-0008', pol: 'JPR-POL-8808', tpa: 'TPA-JPR-5008', bg: 'O+', addr: 'Jagatpura, Jaipur', dupGroup: null, isDup: false },
      { mrn: 'VSH-3002', h: h3, name: 'Harshvardhan Jain', dob: '1977-12-03', gender: 'Male', phone: '9828667788', abha: '91-1234-5678-0009', pol: 'JPR-POL-8809', tpa: 'TPA-JPR-5009', bg: 'B+', addr: 'Shyam Nagar, Jaipur', dupGroup: null, isDup: false },
      { mrn: 'MNS-4002', h: h4, name: 'Meenakshi Pareek', dob: '1991-03-27', gender: 'Female', phone: '9828778899', abha: '91-1234-5678-0010', pol: 'JPR-POL-8810', tpa: 'TPA-JPR-5010', bg: 'AB-', addr: 'Sodala, Jaipur', dupGroup: null, isDup: false },
    ];

    const patients = [];
    for (const p of patientSeeds) {
      const res = await client.query(
        `INSERT INTO patients (
          external_mrn, hospital_id, full_name, dob, gender, phone, abha_id,
          policy_number, tpa_member_id, blood_group, address_jaipur,
          duplicate_group_id, is_potential_duplicate
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
        [p.mrn, p.h.id, p.name, p.dob, p.gender, p.phone, p.abha, p.pol, p.tpa, p.bg, p.addr, p.dupGroup, p.isDup]
      );
      patients.push(res.rows[0]);
    }

    // 3. Seed Users (Admin, Staff, Patient)
    const adminHash = await bcrypt.hash('Admin@Jaipur2026!', 10);
    const staffHash = await bcrypt.hash('Staff@Jaipur2026!', 10);
    const patientHash = await bcrypt.hash('Patient@Jaipur2026!', 10);

    const adminRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, hospital_id)
       VALUES ('admin@jaipurcare-tpa.in', $1, 'Ananya Rathore (TPA Admin)', 'admin', $2) RETURNING id`,
      [adminHash, h1.id]
    );
    const staffRes = await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, hospital_id)
       VALUES ('dr.sharma@jaipurcare-tpa.in', $1, 'Dr. Vikramaditya Sharma', 'staff', $2) RETURNING id`,
      [staffHash, h1.id]
    );
    await client.query(
      `INSERT INTO users (email, password_hash, full_name, role, hospital_id, patient_id)
       VALUES ('aarav.mehta@jaipurcare-tpa.in', $1, 'Aarav Mehta', 'patient', $2, $3)`,
      [patientHash, h1.id, patients[0].id]
    );

    const staffUserId = staffRes.rows[0].id;
    const adminUserId = adminRes.rows[0].id;

    // 4. Seed OPD Appointments across 4 Hospitals
    const apptSeeds = [
      { p: patients[0], h: h1, doc: 'Dr. Vikramaditya Sharma', dept: 'General Medicine', at: daysFromNowIso(1, 10), type: 'OPD', status: 'scheduled', cc: 'Persistent fever & body ache since 3 days' },
      { p: patients[0], h: h1, doc: 'Dr. Neha Saxena', dept: 'Pathology / OPD', at: daysAgoIso(5, 11), type: 'FOLLOW_UP', status: 'completed', cc: 'CBC & Dengue NS1 review' },
      { p: patients[1], h: h1, doc: 'Dr. R. K. Mathur', dept: 'Cardiology', at: daysAgoIso(2, 9), type: 'TPA_PREAUTH', status: 'completed', cc: 'Exertional chest discomfort, pre-auth eval' },
      { p: patients[3], h: h2, doc: 'Dr. Arvind Kulshreshtha', dept: 'Cardiology', at: daysFromNowIso(2, 12), type: 'OPD', status: 'scheduled', cc: 'BP fluctuation and palpitations' },
      { p: patients[5], h: h2, doc: 'Dr. Pooja Bhargava', dept: 'Endocrinology', at: daysFromNowIso(0, 16), type: 'TELECONSULT', status: 'checked_in', cc: 'HbA1c follow-up and insulin titration' },
      { p: patients[6], h: h3, doc: 'Dr. Manish Tiwari', dept: 'Orthopaedics', at: daysFromNowIso(3, 10), type: 'OPD', status: 'scheduled', cc: 'Right knee swelling after stair fall' },
      { p: patients[7], h: h4, doc: 'Dr. Shalini Chaturvedi', dept: 'Pulmonology', at: daysAgoIso(1, 14), type: 'FOLLOW_UP', status: 'completed', cc: 'Post-discharge chest X-ray review' },
      { p: patients[8], h: h1, doc: 'Dr. R. K. Mathur', dept: 'Cardiology', at: daysFromNowIso(1, 15), type: 'TPA_PREAUTH', status: 'scheduled', cc: 'Cardiac stress test TPA clearance' },
    ];

    const createdAppts = [];
    for (const a of apptSeeds) {
      const res = await client.query(
        `INSERT INTO appointments (patient_id, hospital_id, doctor_name, department, scheduled_at, visit_type, status, chief_complaint, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [a.p.id, a.h.id, a.doc, a.dept, a.at, a.type, a.status, a.cc, staffUserId]
      );
      createdAppts.push(res.rows[0]);
    }

    // 5. Seed E-Prescriptions (including messy free-text diagnoses without ICD codes!)
    const rxSeeds = [
      {
        appt: createdAppts[1], p: patients[0], h: h1, doc: 'Dr. Vikramaditya Sharma',
        code: null, text: 'suspected dengue fever w/ low platelets - needs NS1 repeat',
        meds: [
          { name: 'Paracetamol 650mg', dosage: '1 tab', frequency: 'SOS (max 3/day)', durationDays: 5, instructions: 'Only if fever > 100F; avoid NSAIDs' },
          { name: 'ORS Electrolytes Sachet', dosage: '1 sachet in 1L', frequency: 'Sip continuously', durationDays: 5, instructions: 'Maintain hydration' },
        ],
        labs: ['CBC with Platelet Count', 'Dengue NS1 Antigen'], status: 'issued',
      },
      {
        appt: createdAppts[2], p: patients[1], h: h1, doc: 'Dr. R. K. Mathur',
        code: 'I20.9', text: 'Angina pectoris, unspecified',
        meds: [
          { name: 'Atorvastatin 20mg', dosage: '1 tab', frequency: 'Once nightly', durationDays: 30, instructions: 'After dinner' },
          { name: 'Aspirin 75mg', dosage: '1 tab', frequency: 'Once daily', durationDays: 30, instructions: 'After breakfast' },
        ],
        labs: ['Troponin-I', '12-Lead ECG', 'Lipid Profile'], status: 'dispensed',
      },
      {
        appt: null, p: patients[5], h: h2, doc: 'Dr. Pooja Bhargava',
        code: null, text: 'uncontrolled sugar + bp on irregular meds',
        meds: [
          { name: 'Metformin SR 500mg', dosage: '1 tab', frequency: 'Twice daily', durationDays: 30, instructions: 'With meals' },
          { name: 'Telmisartan 40mg', dosage: '1 tab', frequency: 'Once morning', durationDays: 30, instructions: 'Monitor BP weekly' },
        ],
        labs: ['HbA1c', 'Fasting Blood Glucose', 'Serum Creatinine'], status: 'issued',
      },
      {
        appt: createdAppts[6], p: patients[7], h: h4, doc: 'Dr. Shalini Chaturvedi',
        code: 'J18.9', text: 'Community acquired pneumonia, resolving',
        meds: [
          { name: 'Azithromycin 500mg', dosage: '1 tab', frequency: 'Once daily', durationDays: 3, instructions: 'Complete course' },
          { name: 'Budesonide Inhaler 200mcg', dosage: '2 puffs', frequency: 'Twice daily', durationDays: 14, instructions: 'Rinse mouth after use' },
        ],
        labs: ['Chest X-Ray PA View'], status: 'dispensed',
      },
      {
        appt: null, p: patients[9], h: h2, doc: 'Dr. Arvind Kulshreshtha',
        code: null, text: 'chest pain ?? angina vs gastritis',
        meds: [
          { name: 'Pantoprazole 40mg', dosage: '1 tab', frequency: 'Once before breakfast', durationDays: 14, instructions: 'Empty stomach' },
        ],
        labs: ['ECG', 'Troponin-T'], status: 'issued',
      },
      {
        appt: null, p: patients[10], h: h3, doc: 'Dr. Manish Tiwari',
        code: 'A01.0', text: 'Typhoid fever, Widal positive',
        meds: [
          { name: 'Cefixime 200mg', dosage: '1 tab', frequency: 'Twice daily', durationDays: 7, instructions: 'After food' },
        ],
        labs: ['Blood Culture', 'Widal Test'], status: 'issued',
      },
    ];

    for (const rx of rxSeeds) {
      await client.query(
        `INSERT INTO prescriptions (
          appointment_id, patient_id, hospital_id, doctor_name,
          diagnosis_code, diagnosis_text, diagnosis_normalized,
          medications, lab_orders, status, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11)`,
        [
          rx.appt?.id || null,
          rx.p.id,
          rx.h.id,
          rx.doc,
          rx.code,
          rx.text,
          Boolean(rx.code),
          JSON.stringify(rx.meds),
          JSON.stringify(rx.labs),
          rx.status,
          staffUserId,
        ]
      );
    }

    // 6. Seed Admissions, Lab Tests & Billing Records across 4 Hospitals
    // Includes active admissions, completed stays, 30-day readmissions (incl. across duplicate IDs!),
    // missing discharge dates, and free-text diagnoses.
    const admissionSeeds = [
      // H1 (SMS): 6 active beds, completed stays, 1 readmission within 12 days, 1 missing discharge
      { p: patients[0], h: h1, type: 'IPD', ward: 'General Ward A', bed: 'A-12', adm: daysAgoIso(25), dis: daysAgoIso(21), status: 'discharged', code: 'A90', text: 'Dengue fever with thrombocytopenia', labs: [{ testName: 'Platelet Count', result: '68000', unit: '/uL', status: 'abnormal' }], billed: 24500, approved: 21000, bill: 'settled' },
      { p: patients[1], h: h1, type: 'IPD', ward: 'Cardiac ICU', bed: 'C-02', adm: daysAgoIso(40), dis: daysAgoIso(35), status: 'discharged', code: 'I20.9', text: 'Unstable angina evaluation', labs: [{ testName: 'Troponin-I', result: '0.18', unit: 'ng/mL', status: 'abnormal' }], billed: 68000, approved: 60000, bill: 'settled' },
      // Readmitted within 14 days under duplicate patient ID at H3!
      { p: patients[2], h: h3, type: 'EMERGENCY', ward: 'HDU', bed: 'H-01', adm: daysAgoIso(21), dis: daysAgoIso(17), status: 'discharged', code: null, text: 'recurrent chest pain ?? angina', labs: [{ testName: 'ECG', result: 'ST depression', unit: '', status: 'abnormal' }], billed: 42000, approved: 35000, bill: 'preauth_approved' },
      // Missing discharge date (historical record > 60 days old)
      { p: patients[8], h: h1, type: 'IPD', ward: 'Medicine Ward', bed: 'M-04', adm: daysAgoIso(75), dis: null, status: 'missing_discharge', code: null, text: 'uncontrolled sugar + bp ketoacidosis workup', labs: [{ testName: 'HbA1c', result: '10.4', unit: '%', status: 'abnormal' }], billed: 31200, approved: 0, bill: 'queried' },
      // Active currently admitted at H1
      { p: patients[8], h: h1, type: 'IPD', ward: 'Cardiac Ward', bed: 'CW-05', adm: daysAgoIso(2), dis: null, status: 'admitted', code: 'I10', text: 'Hypertensive urgency', labs: [{ testName: 'Creatinine', result: '1.3', unit: 'mg/dL', status: 'normal' }], billed: 18500, approved: 15000, bill: 'preauth_approved' },
      { p: patients[0], h: h1, type: 'IPD', ward: 'Isolation Ward', bed: 'I-01', adm: daysAgoIso(1), dis: null, status: 'admitted', code: 'A90', text: 'Dengue monitoring', labs: [{ testName: 'NS1 Antigen', result: 'Positive', unit: '', status: 'abnormal' }], billed: 12000, approved: 10000, bill: 'pending' },

      // H2 (Malviya Nagar): readmission within 9 days, active admissions, messy free text
      { p: patients[3], h: h2, type: 'IPD', ward: 'CCU', bed: 'CCU-3', adm: daysAgoIso(32), dis: daysAgoIso(28), status: 'discharged', code: 'I10', text: 'Essential hypertension crisis', labs: [{ testName: 'BP Peak', result: '190/110', unit: 'mmHg', status: 'abnormal' }], billed: 39000, approved: 34000, bill: 'settled' },
      { p: patients[3], h: h2, type: 'IPD', ward: 'CCU', bed: 'CCU-4', adm: daysAgoIso(19), dis: daysAgoIso(15), status: 'discharged', code: 'I20.9', text: 'Recurrent angina episode', labs: [{ testName: 'Troponin-I', result: '0.24', unit: 'ng/mL', status: 'abnormal' }], billed: 54000, approved: 48000, bill: 'settled' },
      { p: patients[5], h: h2, type: 'IPD', ward: 'Endo Ward', bed: 'E-02', adm: daysAgoIso(3), dis: null, status: 'admitted', code: 'E11.9', text: 'Type 2 diabetes glycemic stabilization', labs: [{ testName: 'FBS', result: '264', unit: 'mg/dL', status: 'abnormal' }], billed: 21000, approved: 18000, bill: 'preauth_approved' },
      { p: patients[9], h: h2, type: 'IPD', ward: 'General Ward', bed: 'G-08', adm: daysAgoIso(1), dis: null, status: 'admitted', code: null, text: 'viral fever w/ dehydration', labs: [{ testName: 'CBC', result: 'WBC 4.1', unit: 'k/uL', status: 'normal' }], billed: 9500, approved: 8000, bill: 'pending' },

      // H3 (Vaishali Nagar): missing discharge date + completed stays + active stay
      { p: patients[6], h: h3, type: 'IPD', ward: 'Ortho Ward', bed: 'O-03', adm: daysAgoIso(18), dis: daysAgoIso(13), status: 'discharged', code: 'S82.9', text: 'Tibial plateau fracture post-op care', labs: [{ testName: 'X-Ray Knee', result: 'Aligned', unit: '', status: 'normal' }], billed: 76000, approved: 69000, bill: 'settled' },
      { p: patients[10], h: h3, type: 'IPD', ward: 'General Ward', bed: 'V-06', adm: daysAgoIso(62), dis: null, status: 'missing_discharge', code: 'A01.0', text: 'Typhoid fever enteric care', labs: [{ testName: 'Widal', result: '1:320', unit: '', status: 'abnormal' }], billed: 22400, approved: 19000, bill: 'queried' },
      { p: patients[10], h: h3, type: 'IPD', ward: 'General Ward', bed: 'V-09', adm: daysAgoIso(2), dis: null, status: 'admitted', code: null, text: 'uti with high grade fever', labs: [{ testName: 'Urine C/S', result: 'E. coli', unit: '', status: 'abnormal' }], billed: 16800, approved: 14000, bill: 'preauth_approved' },

      // H4 (Mansarovar): readmission within 8 days + completed stays + active stays
      { p: patients[7], h: h4, type: 'IPD', ward: 'Pulmo Ward', bed: 'P-01', adm: daysAgoIso(27), dis: daysAgoIso(20), status: 'discharged', code: 'J18.9', text: 'Bacterial pneumonia lower lobe', labs: [{ testName: 'CRP', result: '94', unit: 'mg/L', status: 'abnormal' }], billed: 49500, approved: 44000, bill: 'settled' },
      { p: patients[7], h: h4, type: 'IPD', ward: 'Pulmo Ward', bed: 'P-02', adm: daysAgoIso(12), dis: daysAgoIso(8), status: 'discharged', code: 'J18.9', text: 'Pneumonia pleural effusion relapse', labs: [{ testName: 'SpO2', result: '91', unit: '%', status: 'abnormal' }], billed: 36000, approved: 31000, bill: 'settled' },
      { p: patients[11], h: h4, type: 'IPD', ward: 'Surgical Ward', bed: 'S-04', adm: daysAgoIso(4), dis: null, status: 'admitted', code: 'H26.9', text: 'Bilateral cataract pre-op', labs: [{ testName: 'RBS', result: '112', unit: 'mg/dL', status: 'normal' }], billed: 28000, approved: 25000, bill: 'preauth_approved' },
      { p: patients[4], h: h4, type: 'IPD', ward: 'General Ward', bed: 'G-11', adm: daysAgoIso(55), dis: null, status: 'missing_discharge', code: null, text: 'hypertension + knee pain', labs: [], billed: 14500, approved: 0, bill: 'queried' },
    ];

    for (const adm of admissionSeeds) {
      const flags = computeAdmissionQualityFlags({
        diagnosisCode: adm.code,
        diagnosisText: adm.text,
        admittedAt: adm.adm,
        dischargeDate: adm.dis,
        dischargeStatus: adm.status,
        isPotentialDuplicate: adm.p.is_potential_duplicate,
      });

      await client.query(
        `INSERT INTO admissions (
          patient_id, hospital_id, admission_type, ward, bed_number,
          admitted_at, discharge_date, discharge_status, diagnosis_code, diagnosis_text,
          lab_tests, billed_amount_inr, approved_tpa_amount_inr, billing_status, data_quality_flags
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15::jsonb)`,
        [
          adm.p.id,
          adm.h.id,
          adm.type,
          adm.ward,
          adm.bed,
          adm.adm,
          adm.dis,
          adm.status,
          adm.code,
          adm.text,
          JSON.stringify(adm.labs),
          adm.billed,
          adm.approved,
          adm.bill,
          JSON.stringify(flags),
        ]
      );
    }

    // 7. Seed initial audit & job logs
    await client.query(
      `INSERT INTO background_jobs (job_type, payload, status, attempts, completed_at)
       VALUES ('DATA_QUALITY_SCAN', '{"source":"initial_seed"}'::jsonb, 'completed', 1, NOW())`
    );
    await client.query(
      `INSERT INTO audit_logs (actor_user_id, actor_role, action, entity_type, details)
       VALUES ($1, 'admin', 'SEED_COMPLETED', 'system', '{"hospitals":4,"patients":12,"admissions":17}'::jsonb)`,
      [adminUserId]
    );
  });

  logger.info('Seeded JaipurCare TPA database with 4 Jaipur hospitals and messy records');
  return true;
}

export async function seedDatabaseIfEmpty() {
  return seedDatabase({ force: false });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const force = process.argv.includes('--force');
  runMigrations()
    .then(() => seedDatabase({ force }))
    .then(() => {
      logger.info('Seed script completed');
      process.exit(0);
    })
    .catch((err) => {
      logger.error({ err: err.message }, 'Seed script failed');
      process.exit(1);
    });
}
