import { describe, it, expect } from 'vitest';
import {
  computeAdmissionQualityFlags,
  suggestIcdCode,
} from '../../src/services/dataQuality.service.js';

describe('dataQuality.service', () => {
  it('suggests ICD-10 codes for messy free-text clinical notes', () => {
    expect(suggestIcdCode('suspected dengue fever w/ low platelets')?.code).toBe('A90');
    expect(suggestIcdCode('uncontrolled sugar + bp')?.code).toBe('E11.9');
    expect(suggestIcdCode('chest pain ?? angina')?.code).toBe('I20.9');
    expect(suggestIcdCode('routine follow up')).toBeNull();
  });

  it('flags free-text diagnosis, missing discharge date, and duplicate patient IDs', () => {
    const flags = computeAdmissionQualityFlags({
      diagnosisCode: null,
      diagnosisText: 'suspected dengue',
      admittedAt: '2026-01-01T00:00:00Z',
      dischargeDate: null,
      dischargeStatus: 'missing_discharge',
      isPotentialDuplicate: true,
    });
    expect(flags).toContain('FREE_TEXT_DIAGNOSIS');
    expect(flags).toContain('MISSING_DISCHARGE_DATE');
    expect(flags).toContain('DUPLICATE_PATIENT_ID');
  });
});
