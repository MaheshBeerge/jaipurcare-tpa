import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { setupTestDatabase } from './helpers.js';
import { createApp } from '../../src/app.js';

let app;

beforeAll(async () => {
  await setupTestDatabase();
  app = createApp();
});

describe('Auth & RBAC API', () => {
  it('registers a new patient, logs in, refreshes token, and rejects token reuse', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      email: `priya.${Date.now()}@example.in`,
      password: 'Password@123',
      fullName: 'Priya Sharma',
      phone: '9829099111',
      gender: 'Female',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.accessToken).toBeTruthy();
    expect(regRes.body.refreshToken).toBeTruthy();
    expect(regRes.body.user.role).toBe('patient');

    const firstRefresh = regRes.body.refreshToken;

    const refreshRes = await request(app).post('/api/auth/refresh').send({
      refreshToken: firstRefresh,
    });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    expect(refreshRes.body.refreshToken).not.toBe(firstRefresh);

    // Reusing old rotated refresh token must fail
    const reuseRes = await request(app).post('/api/auth/refresh').send({
      refreshToken: firstRefresh,
    });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('REFRESH_REVOKED');
  });

  it('enforces RBAC: patient cannot access admin dashboard or create prescriptions', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'aarav.mehta@jaipurcare-tpa.in',
      password: 'Patient@Jaipur2026!',
    });
    expect(loginRes.status).toBe(200);
    const patientToken = loginRes.body.accessToken;

    const dashRes = await request(app)
      .get('/api/analytics/dashboard')
      .set('Authorization', `Bearer ${patientToken}`);
    expect(dashRes.status).toBe(403);

    const rxRes = await request(app)
      .post('/api/prescriptions')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        patientId: loginRes.body.user.patientId,
        hospitalId: loginRes.body.user.hospitalId,
        doctorName: 'Fake Doctor',
        diagnosisText: 'Test',
        medications: [{ name: 'Med', dosage: '1', frequency: 'OD', durationDays: 3 }],
      });
    expect(rxRes.status).toBe(403);
  });
});
