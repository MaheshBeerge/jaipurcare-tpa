-- JaipurCare TPA Clinic Appointment & E-Prescription Schema
-- Uses built-in gen_random_uuid() (PostgreSQL 13+)

CREATE TABLE IF NOT EXISTS hospitals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(160) NOT NULL,
  area VARCHAR(120) NOT NULL,
  total_beds INTEGER NOT NULL CHECK (total_beds > 0),
  icu_beds INTEGER NOT NULL DEFAULT 0,
  phone VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_mrn VARCHAR(64) NOT NULL,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  full_name VARCHAR(160) NOT NULL,
  dob DATE NOT NULL,
  gender VARCHAR(24) NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
  phone VARCHAR(24) NOT NULL,
  abha_id VARCHAR(40),
  policy_number VARCHAR(64) NOT NULL,
  tpa_member_id VARCHAR(64) NOT NULL,
  blood_group VARCHAR(10),
  address_jaipur TEXT,
  duplicate_group_id VARCHAR(64),
  is_potential_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
  merged_into_patient_id UUID REFERENCES patients(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hospital_id, external_mrn)
);

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(180) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  role VARCHAR(24) NOT NULL CHECK (role IN ('patient', 'staff', 'admin')),
  hospital_id UUID REFERENCES hospitals(id) ON DELETE SET NULL,
  patient_id UUID REFERENCES patients(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  doctor_name VARCHAR(160) NOT NULL,
  department VARCHAR(120) NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  visit_type VARCHAR(32) NOT NULL CHECK (visit_type IN ('OPD', 'FOLLOW_UP', 'TELECONSULT', 'TPA_PREAUTH')),
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'checked_in', 'completed', 'cancelled')),
  chief_complaint TEXT NOT NULL,
  triage_notes TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS prescriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  doctor_name VARCHAR(160) NOT NULL,
  diagnosis_code VARCHAR(32),
  diagnosis_text TEXT NOT NULL,
  diagnosis_normalized BOOLEAN NOT NULL DEFAULT FALSE,
  medications JSONB NOT NULL DEFAULT '[]'::jsonb,
  lab_orders JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  status VARCHAR(24) NOT NULL DEFAULT 'issued' CHECK (status IN ('draft', 'issued', 'dispensed', 'void')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  hospital_id UUID NOT NULL REFERENCES hospitals(id) ON DELETE RESTRICT,
  admission_type VARCHAR(32) NOT NULL CHECK (admission_type IN ('IPD', 'OPD_PROCEDURE', 'EMERGENCY')),
  ward VARCHAR(80) NOT NULL,
  bed_number VARCHAR(32),
  admitted_at TIMESTAMPTZ NOT NULL,
  discharge_date TIMESTAMPTZ,
  discharge_status VARCHAR(32) NOT NULL DEFAULT 'admitted' CHECK (discharge_status IN ('admitted', 'discharged', 'lama', 'missing_discharge', 'transferred')),
  diagnosis_code VARCHAR(32),
  diagnosis_text TEXT NOT NULL,
  lab_tests JSONB NOT NULL DEFAULT '[]'::jsonb,
  billed_amount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  approved_tpa_amount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  billing_status VARCHAR(32) NOT NULL DEFAULT 'pending' CHECK (billing_status IN ('pending', 'preauth_approved', 'settled', 'queried')),
  data_quality_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type VARCHAR(32) NOT NULL CHECK (entity_type IN ('patient', 'appointment', 'prescription', 'admission')),
  entity_id UUID NOT NULL,
  uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
  original_filename VARCHAR(255) NOT NULL,
  mime_type VARCHAR(120) NOT NULL,
  size_bytes INTEGER NOT NULL,
  category VARCHAR(48) NOT NULL DEFAULT 'lab_report',
  file_data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_role VARCHAR(32),
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(48) NOT NULL,
  entity_id VARCHAR(80),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type VARCHAR(64) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(24) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_email VARCHAR(180) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body_preview TEXT NOT NULL,
  channel VARCHAR(32) NOT NULL DEFAULT 'email',
  delivery_mode VARCHAR(32) NOT NULL DEFAULT 'simulated',
  status VARCHAR(24) NOT NULL DEFAULT 'sent',
  job_id UUID REFERENCES background_jobs(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patients_name ON patients (full_name);
CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients (phone);
CREATE INDEX IF NOT EXISTS idx_patients_dup ON patients (is_potential_duplicate);
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments (patient_id, scheduled_at DESC);
CREATE INDEX IF NOT EXISTS idx_appointments_hospital ON appointments (hospital_id, status);
CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON prescriptions (patient_id, issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_admissions_hospital ON admissions (hospital_id, discharge_status);
CREATE INDEX IF NOT EXISTS idx_admissions_patient ON admissions (patient_id, admitted_at);
CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON background_jobs (status, run_after);
