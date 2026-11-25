# JaipurCare TPA API Documentation

Interactive Swagger UI is served at `GET /api/docs` (backed by [openapi.yaml](./openapi.yaml)).

## Authentication & Token Rotation

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public | Register a new patient account and linked patient profile; returns `{ user, accessToken, refreshToken }` |
| `POST` | `/api/auth/login` | Public | Authenticate with email/password |
| `POST` | `/api/auth/refresh` | Public | Rotate refresh token (revokes old token; detects reuse) and issue new access token |
| `POST` | `/api/auth/logout` | Bearer | Revoke current or all refresh tokens |
| `GET` | `/api/auth/me` | Bearer | Get authenticated user profile |

## Core Entities (CRUD + Search & Filters)

### Hospitals
- `GET /api/hospitals` — List the 4 Jaipur partner hospitals and bed capacities.

### Patients (`/api/patients`)
- `GET /api/patients?q=&hospitalId=&duplicateOnly=true|false&gender=` — Search & filter patients (patients only see their own record).
- `GET /api/patients/:id` — Fetch single patient.
- `POST /api/patients` *(staff/admin)* — Register patient with automatic duplicate detection by phone or `(fullName, dob)`.
- `PATCH /api/patients/:id` *(staff/admin)* — Update patient or resolve duplicate group.
- `DELETE /api/patients/:id` *(admin)* — Delete patient.

### Appointments (`/api/appointments`)
- `GET /api/appointments?q=&status=&hospitalId=&visitType=&fromDate=&toDate=` — List and filter appointments.
- `POST /api/appointments` — Book appointment and enqueue `SEND_EMAIL` background notification job.
- `PATCH /api/appointments/:id` — Update status (`scheduled`, `checked_in`, `completed`, `cancelled`), schedule, or triage notes.
- `DELETE /api/appointments/:id` — Delete appointment.

### E-Prescriptions (`/api/prescriptions`)
- `GET /api/prescriptions?q=&status=&hospitalId=&uncodedOnly=true` — Search prescriptions, including suggested ICD-10 mapping for uncoded free-text diagnoses.
- `POST /api/prescriptions` *(staff/admin)* — Issue e-prescription with structured medications and lab orders.
- `PATCH /api/prescriptions/:id` *(staff/admin)* — Update or normalize `diagnosisCode` to ICD-10.
- `DELETE /api/prescriptions/:id` *(admin)* — Delete e-prescription.

### Admissions, Labs & Billing (`/api/admissions`)
- `GET /api/admissions?q=&hospitalId=&dischargeStatus=&billingStatus=&messyOnly=true` — Search inpatient/OPD admissions and quality flags.
- `POST /api/admissions` *(staff/admin)* — Create admission record with automated data-quality flagging.
- `PATCH /api/admissions/:id` *(staff/admin)* — Update discharge date, ICD-10 code, or TPA billing status.
- `DELETE /api/admissions/:id` *(admin)* — Delete admission record.

## File Uploads, Analytics & Background Jobs

| Method | Endpoint | Roles | Description |
| --- | --- | --- | --- |
| `POST` | `/api/attachments` | All authenticated | Multipart upload (`file`, `entityType`, `entityId`, `category`) for PNG/JPEG/WEBP/PDF (max 5 MB) |
| `GET` | `/api/attachments/:id/download` | Owner / Staff / Admin | Stream uploaded document |
| `GET` | `/api/analytics/dashboard` | Staff / Admin | Returns ALOS, Bed Occupancy Rate, 30-day Readmission Rate, 4-hospital breakdown, and messy-data triage |
| `GET` | `/api/analytics/audit-logs` | Admin | Latest 50 structured audit events |
| `GET` | `/api/analytics/notifications` | Admin | Latest 30 email notification deliveries |
| `GET` | `/api/jobs` | Admin | View PostgreSQL-backed background job queue |
| `POST` | `/api/jobs/data-quality-scan` | Admin | Enqueue and run a messy-data ICD scan job |

## Standard Error Format
All errors return JSON:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Input validation failed",
    "details": [{ "path": "password", "message": "Password must be at least 8 characters" }],
    "requestId": "uuid"
  }
}
```
