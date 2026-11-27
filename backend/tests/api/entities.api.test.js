import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { setupTestDatabase } from './helpers.js';
import { createApp } from '../../src/app.js';

let app;
let staffToken;
let adminToken;
let hospitalId;
let patientId;

beforeAll(async () => {
  await setupTestDatabase();
  app = createApp();

  const staffLogin = await request(app).post('/api/auth/login').send({
    email: 'dr.sharma@jaipurcare-tpa.in',
    password: 'Staff@Jaipur2026!',
  });
  staffToken = staffLogin.body.accessToken;

  const adminLogin = await request(app).post('/api/auth/login').send({
    email: 'admin@jaipurcare-tpa.in',
    password: 'Admin@Jaipur2026!',
  });
  adminToken = adminLogin.body.accessToken;

  const hospitalsRes = await request(app)
    .get('/api/hospitals')
    .set('Authorization', `Bearer ${staffToken}`);
  hospitalId = hospitalsRes.body.items[0].id;

  const patientsRes = await request(app)
    .get('/api/patients')
    .set('Authorization', `Bearer ${staffToken}`);
  patientId = patientsRes.body.items[0].id;
});

describe('Core Entities CRUD & Search Filters', () => {
  it('supports CRUD & duplicate detection for Patients', async () => {
    const uniqueSuffix = Date.now().toString().slice(-5);
    const createRes = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        externalMrn: `SMS-${uniqueSuffix}`,
        hospitalId,
        fullName: 'Kiran Verma',
        dob: '1990-05-15',
        gender: 'Female',
        phone: '9829011223', // Matches seeded Aarav Mehta phone -> triggers duplicate flag!
        policyNumber: `POL-TEST-${uniqueSuffix}`,
        tpaMemberId: `TPA-TEST-${uniqueSuffix}`,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.is_potential_duplicate).toBe(true);

    const searchRes = await request(app)
      .get('/api/patients?q=Kiran&duplicateOnly=true')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.items.some((p) => p.id === createRes.body.id)).toBe(true);

    const patchRes = await request(app)
      .patch(`/api/patients/${createRes.body.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ addressJaipur: 'Jhotwara, Jaipur' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.address_jaipur).toBe('Jhotwara, Jaipur');
  });

  it('supports CRUD & filtering for Appointments and E-Prescriptions', async () => {
    const apptCreate = await request(app)
      .post('/api/appointments')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        patientId,
        hospitalId,
        doctorName: 'Dr. Vikramaditya Sharma',
        department: 'General Medicine',
        scheduledAt: '2026-12-10T10:30:00.000Z',
        visitType: 'OPD',
        chiefComplaint: 'High fever with headache',
      });
    expect(apptCreate.status).toBe(201);

    const apptUpdate = await request(app)
      .patch(`/api/appointments/${apptCreate.body.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ status: 'checked_in' });
    expect(apptUpdate.status).toBe(200);
    expect(apptUpdate.body.status).toBe('checked_in');

    const rxCreate = await request(app)
      .post('/api/prescriptions')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        appointmentId: apptCreate.body.id,
        patientId,
        hospitalId,
        doctorName: 'Dr. Vikramaditya Sharma',
        diagnosisText: 'suspected dengue fever w/ low platelets',
        medications: [
          { name: 'Paracetamol 650mg', dosage: '1 tab', frequency: 'SOS', durationDays: 5 },
        ],
      });
    expect(rxCreate.status).toBe(201);
    expect(rxCreate.body.diagnosis_normalized).toBe(false);

    const uncodedSearch = await request(app)
      .get('/api/prescriptions?uncodedOnly=true')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(uncodedSearch.status).toBe(200);
    expect(uncodedSearch.body.items.some((r) => r.id === rxCreate.body.id)).toBe(true);

    const rxPatch = await request(app)
      .patch(`/api/prescriptions/${rxCreate.body.id}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ diagnosisCode: 'A90', status: 'dispensed' });
    expect(rxPatch.status).toBe(200);
    expect(rxPatch.body.diagnosis_normalized).toBe(true);

    const delAppt = await request(app)
      .delete(`/api/appointments/${apptCreate.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delAppt.status).toBe(204);
  });
});
