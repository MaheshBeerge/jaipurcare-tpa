import { z } from 'zod';

const uuidSchema = z.string().uuid('Invalid UUID identifier');

export const registerSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  fullName: z.string().trim().min(2, 'Full name is required').max(160),
  phone: z.string().trim().min(10, 'Valid phone number is required').max(24).optional(),
  hospitalId: uuidSchema.optional(),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DOB must be YYYY-MM-DD').optional(),
  gender: z.enum(['Male', 'Female', 'Other']).optional(),
  addressJaipur: z.string().trim().max(300).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(16, 'Refresh token is required'),
});

export const patientCreateSchema = z.object({
  externalMrn: z.string().trim().min(2).max(64),
  hospitalId: uuidSchema,
  fullName: z.string().trim().min(2).max(160),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'DOB must be YYYY-MM-DD'),
  gender: z.enum(['Male', 'Female', 'Other']),
  phone: z.string().trim().min(8).max(24),
  abhaId: z.string().trim().max(40).optional().nullable(),
  policyNumber: z.string().trim().min(3).max(64),
  tpaMemberId: z.string().trim().min(3).max(64),
  bloodGroup: z.string().trim().max(10).optional().nullable(),
  addressJaipur: z.string().trim().max(300).optional().nullable(),
});

export const patientUpdateSchema = patientCreateSchema.partial().extend({
  isPotentialDuplicate: z.boolean().optional(),
  duplicateGroupId: z.string().trim().max(64).optional().nullable(),
  mergedIntoPatientId: uuidSchema.optional().nullable(),
});

export const appointmentCreateSchema = z.object({
  patientId: uuidSchema,
  hospitalId: uuidSchema,
  doctorName: z.string().trim().min(2).max(160),
  department: z.string().trim().min(2).max(120),
  scheduledAt: z.string().datetime({ offset: true }).or(z.string().min(10)),
  visitType: z.enum(['OPD', 'FOLLOW_UP', 'TELECONSULT', 'TPA_PREAUTH']),
  chiefComplaint: z.string().trim().min(3, 'Chief complaint is required').max(1000),
  triageNotes: z.string().trim().max(1000).optional().nullable(),
});

export const appointmentUpdateSchema = z.object({
  doctorName: z.string().trim().min(2).max(160).optional(),
  department: z.string().trim().min(2).max(120).optional(),
  scheduledAt: z.string().min(10).optional(),
  visitType: z.enum(['OPD', 'FOLLOW_UP', 'TELECONSULT', 'TPA_PREAUTH']).optional(),
  status: z.enum(['scheduled', 'checked_in', 'completed', 'cancelled']).optional(),
  chiefComplaint: z.string().trim().min(3).max(1000).optional(),
  triageNotes: z.string().trim().max(1000).optional().nullable(),
});

export const medicationItemSchema = z.object({
  name: z.string().trim().min(1, 'Medicine name is required').max(160),
  dosage: z.string().trim().min(1, 'Dosage is required').max(80),
  frequency: z.string().trim().min(1, 'Frequency is required').max(80),
  durationDays: z.coerce.number().int().min(1).max(365),
  instructions: z.string().trim().max(300).optional().default('After meals'),
});

export const prescriptionCreateSchema = z.object({
  appointmentId: uuidSchema.optional().nullable(),
  patientId: uuidSchema,
  hospitalId: uuidSchema,
  doctorName: z.string().trim().min(2).max(160),
  diagnosisCode: z.string().trim().max(32).optional().nullable(),
  diagnosisText: z.string().trim().min(2, 'Diagnosis is required').max(500),
  medications: z.array(medicationItemSchema).min(1, 'At least one medication is required'),
  labOrders: z.array(z.string().trim().min(1).max(160)).optional().default([]),
  notes: z.string().trim().max(1000).optional().nullable(),
  status: z.enum(['draft', 'issued', 'dispensed', 'void']).optional().default('issued'),
});

export const prescriptionUpdateSchema = z.object({
  diagnosisCode: z.string().trim().max(32).optional().nullable(),
  diagnosisText: z.string().trim().min(2).max(500).optional(),
  medications: z.array(medicationItemSchema).min(1).optional(),
  labOrders: z.array(z.string().trim().min(1).max(160)).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
  status: z.enum(['draft', 'issued', 'dispensed', 'void']).optional(),
});

export const admissionCreateSchema = z.object({
  patientId: uuidSchema,
  hospitalId: uuidSchema,
  admissionType: z.enum(['IPD', 'OPD_PROCEDURE', 'EMERGENCY']),
  ward: z.string().trim().min(2).max(80),
  bedNumber: z.string().trim().max(32).optional().nullable(),
  admittedAt: z.string().min(10),
  dischargeDate: z.string().min(10).optional().nullable(),
  dischargeStatus: z.enum(['admitted', 'discharged', 'lama', 'missing_discharge', 'transferred']).optional().default('admitted'),
  diagnosisCode: z.string().trim().max(32).optional().nullable(),
  diagnosisText: z.string().trim().min(2).max(500),
  labTests: z.array(z.object({
    testName: z.string().trim().min(1),
    result: z.string().trim().min(1),
    unit: z.string().trim().optional().default(''),
    status: z.enum(['normal', 'abnormal', 'pending']).optional().default('normal'),
    reportedAt: z.string().optional(),
  })).optional().default([]),
  billedAmountInr: z.coerce.number().min(0).default(0),
  approvedTpaAmountInr: z.coerce.number().min(0).default(0),
  billingStatus: z.enum(['pending', 'preauth_approved', 'settled', 'queried']).optional().default('pending'),
});

export const admissionUpdateSchema = admissionCreateSchema.partial();

export const idParamSchema = z.object({
  id: uuidSchema,
});
