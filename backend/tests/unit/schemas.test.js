import { describe, it, expect } from 'vitest';
import {
  appointmentCreateSchema,
  prescriptionCreateSchema,
  registerSchema,
} from '../../src/utils/schemas.js';

describe('Zod validation schemas', () => {
  it('rejects weak password on registration', () => {
    const parsed = registerSchema.safeParse({
      email: 'test@jaipurcare.in',
      password: '123',
      fullName: 'Test User',
    });
    expect(parsed.success).toBe(false);
  });

  it('validates prescription with at least one medication', () => {
    const parsed = prescriptionCreateSchema.safeParse({
      patientId: '550e8400-e29b-41d4-a716-446655440000',
      hospitalId: '550e8400-e29b-41d4-a716-446655440001',
      doctorName: 'Dr. Sharma',
      diagnosisText: 'Fever',
      medications: [],
    });
    expect(parsed.success).toBe(false);
  });

  it('accepts valid appointment payload', () => {
    const parsed = appointmentCreateSchema.safeParse({
      patientId: '550e8400-e29b-41d4-a716-446655440000',
      hospitalId: '550e8400-e29b-41d4-a716-446655440001',
      doctorName: 'Dr. Mathur',
      department: 'Cardiology',
      scheduledAt: '2026-12-01T10:00:00.000Z',
      visitType: 'OPD',
      chiefComplaint: 'Routine blood pressure review',
    });
    expect(parsed.success).toBe(true);
  });
});
