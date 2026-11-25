import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { setupTestDatabase } from './helpers.js';
import { createApp } from '../../src/app.js';

let app;
let adminToken;
let patientToken;
let patientId;

beforeAll(async () => {
  await setupTestDatabase();
  app = createApp();

  const adminLogin = await request(app).post('/api/auth/login').send({
    email: 'admin@jaipurcare-tpa.in',
    password: 'Admin@Jaipur2026!',
  });
  adminToken = adminLogin.body.accessToken;

  const patLogin = await request(app).post('/api/auth/login').send({
    email: 'aarav.mehta@jaipurcare-tpa.in',
    password: 'Patient@Jaipur2026!',
  });
  patientToken = patLogin.body.accessToken;
  patientId = patLogin.body.user.patientId;
});

describe('Admin Analytics, File Uploads & Background Jobs', () => {
  it('returns ALOS, bed occupancy, 30-day readmission rate, and messy data triage metrics', async () => {
    const res = await request(app)
      .get('/api/analytics/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.kpis.averageLengthOfStayDays).toBeGreaterThan(0);
    expect(res.body.kpis.bedOccupancyRatePct).toBeGreaterThan(0);
    expect(res.body.kpis.readmissionRate30DayPct).toBeGreaterThan(0);
    expect(res.body.hospitalBreakdown).toHaveLength(4);
    expect(res.body.dataQuality.freeTextDiagnosisCount).toBeGreaterThan(0);
    expect(res.body.dataQuality.missingDischargeDateCount).toBeGreaterThan(0);
    expect(res.body.dataQuality.duplicatePatientCount).toBeGreaterThan(0);
  });

  it('uploads and downloads an attachment and rejects disallowed file types', async () => {
    const badRes = await request(app)
      .post('/api/attachments')
      .set('Authorization', `Bearer ${patientToken}`)
      .field('entityType', 'patient')
      .field('entityId', patientId)
      .attach('file', Buffer.from('echo hello'), {
        filename: 'script.sh',
        contentType: 'application/x-sh',
      });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');

    const pngStub = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const okRes = await request(app)
      .post('/api/attachments')
      .set('Authorization', `Bearer ${patientToken}`)
      .field('entityType', 'patient')
      .field('entityId', patientId)
      .field('category', 'lab_report')
      .attach('file', pngStub, {
        filename: 'cbc-report.png',
        contentType: 'image/png',
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.original_filename).toBe('cbc-report.png');

    const dlRes = await request(app)
      .get(`/api/attachments/${okRes.body.id}/download`)
      .set('Authorization', `Bearer ${patientToken}`);
    expect(dlRes.status).toBe(200);
  });

  it('runs background data quality scan job on demand', async () => {
    const jobRes = await request(app)
      .post('/api/jobs/data-quality-scan')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(jobRes.status).toBe(202);
    expect(jobRes.body.job.job_type).toBe('DATA_QUALITY_SCAN');
  });
});
