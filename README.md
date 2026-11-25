# JaipurCare TPA — Clinic Appointment & E-Prescription System

A full-stack clinic appointment, e-prescription, inpatient admission/lab tracking, and TPA analytics platform built for a fictional Jaipur health-insurance TPA network covering **4 partner hospitals**.

## Stack
- **Frontend**: React 18, Vite, React Router, Lucide Icons
- **Backend**: Node.js, Express, Zod validation, JWT + Rotating Refresh Tokens, Multer, Pino structured logging, Swagger UI (`/api/docs`)
- **Database**: PostgreSQL (`pg` with versioned SQL migrations)
- **Async Stretch Features**: PostgreSQL-backed background job queue (`background_jobs` with `FOR UPDATE SKIP LOCKED`) + Nodemailer email notification service (SMTP or simulated `notification_logs` fallback)
- **CI/CD & Hosting**: GitHub Actions (`.github/workflows/ci.yml`), Render (`render.yaml`), Vercel (`frontend/vercel.json`)

## Seeded Dataset & Messy Real-World Cases
Running the seed script populates **4 Jaipur hospitals**:
1. `HOSP-JPR-01` — SMS Super Speciality Clinic (JLN Marg)
2. `HOSP-JPR-02` — Malviya Nagar Heart & Care Centre
3. `HOSP-JPR-03` — Vaishali Nagar Polyclinic & Diagnostics
4. `HOSP-JPR-04` — Mansarovar Multi-Care Hospital

And intentionally includes messy hospital records for TPA triage:
- **Free-text diagnoses without ICD-10 codes** (e.g., `"suspected dengue fever w/ low platelets"`, `"uncontrolled sugar + bp"`) with automated ICD-10 suggestion & 1-click normalization.
- **Missing discharge dates** (`discharge_status = 'missing_discharge'`) handled safely without corrupting ALOS or inflating active bed occupancy.
- **Duplicate patient registrations** (same patient registered across two hospitals with different MRNs, linked via `duplicate_group_id` so 30-day readmissions are detected across IDs).

## Demo Credentials
| Role | Email | Password |
| --- | --- | --- |
| TPA Admin | `admin@jaipurcare-tpa.in` | `Admin@Jaipur2026!` |
| Clinic Staff | `dr.sharma@jaipurcare-tpa.in` | `Staff@Jaipur2026!` |
| Patient | `aarav.mehta@jaipurcare-tpa.in` | `Patient@Jaipur2026!` |

## Local Setup

### Prerequisites
- Node.js `>= 20`
- PostgreSQL `>= 15`

### 1. Configure Environment Variables
```bash
cp .env.example backend/.env
cp frontend/.env.example frontend/.env
```
Update `backend/.env` with your PostgreSQL `DATABASE_URL` and strong `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` values.

### 2. Backend Setup, Migration & Seed
```bash
cd backend
npm install
npm run migrate
npm run seed
npm run dev
```
The API starts at `http://localhost:4000` (Swagger UI at `http://localhost:4000/api/docs`).

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
The React app starts at `http://localhost:5173`.

## Running Tests
```bash
# Backend unit + API tests (uses pg-mem by default, or real Postgres with TEST_USE_REAL_PG=true)
cd backend
npm test

# Frontend tests & production build
cd frontend
npm test
npm run build
```

## Documentation
- [API Reference & Endpoints](docs/API.md)
- [OpenAPI 3.0 Spec](docs/openapi.yaml)
- [Architecture Diagram & Scaling Strategy](docs/ARCHITECTURE.md)
