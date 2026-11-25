import { describe, it, expect } from 'vitest';
import {
  calculateAlosDays,
  calculateBedOccupancy,
  calculate30DayReadmissionRate,
} from '../../src/services/analytics.service.js';

describe('analytics.service pure calculations', () => {
  it('computes ALOS while skipping missing discharge dates safely', () => {
    const admissions = [
      { admitted_at: '2026-10-01T00:00:00Z', discharge_date: '2026-10-05T00:00:00Z', discharge_status: 'discharged' },
      { admitted_at: '2026-10-10T00:00:00Z', discharge_date: '2026-10-12T00:00:00Z', discharge_status: 'discharged' },
      { admitted_at: '2026-08-01T00:00:00Z', discharge_date: null, discharge_status: 'missing_discharge' },
    ];
    const res = calculateAlosDays(admissions);
    expect(res.averageLengthOfStayDays).toBe(3);
    expect(res.completedStaysCount).toBe(2);
    expect(res.missingDischargeCount).toBe(1);
  });

  it('computes bed occupancy excluding stale missing_discharge and OPD procedures', () => {
    const hospitals = [
      { id: 'h1', code: 'H1', name: 'SMS', area: 'JLN', total_beds: 20 },
      { id: 'h2', code: 'H2', name: 'MLV', area: 'MLV', total_beds: 30 },
    ];
    const recent = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const stale = new Date(Date.now() - 70 * 24 * 60 * 60 * 1000).toISOString();

    const admissions = [
      { hospital_id: 'h1', admission_type: 'IPD', discharge_status: 'admitted', discharge_date: null, admitted_at: recent },
      { hospital_id: 'h2', admission_type: 'IPD', discharge_status: 'admitted', discharge_date: null, admitted_at: recent },
      { hospital_id: 'h1', admission_type: 'OPD_PROCEDURE', discharge_status: 'admitted', discharge_date: null, admitted_at: recent },
      { hospital_id: 'h1', admission_type: 'IPD', discharge_status: 'admitted', discharge_date: null, admitted_at: stale },
    ];

    const res = calculateBedOccupancy(hospitals, admissions);
    expect(res.totalBeds).toBe(50);
    expect(res.occupiedBeds).toBe(2);
    expect(res.occupancyRatePct).toBe(4);
  });

  it('detects 30-day readmissions even across duplicate patient IDs via duplicate_group_id', () => {
    const patientMap = new Map([
      ['p1', { id: 'p1', duplicate_group_id: 'DUP-1', merged_into_patient_id: null }],
      ['p2', { id: 'p2', duplicate_group_id: 'DUP-1', merged_into_patient_id: null }],
    ]);

    const admissions = [
      { id: 'a1', patient_id: 'p1', admitted_at: '2026-10-01T00:00:00Z', discharge_date: '2026-10-04T00:00:00Z' },
      { id: 'a2', patient_id: 'p2', admitted_at: '2026-10-18T00:00:00Z', discharge_date: '2026-10-21T00:00:00Z' },
    ];

    const res = calculate30DayReadmissionRate(admissions, patientMap);
    expect(res.totalIndexDischarges).toBe(2);
    expect(res.readmissionsWithin30Days).toBe(1);
    expect(res.readmissionRatePct).toBe(50);
  });
});
