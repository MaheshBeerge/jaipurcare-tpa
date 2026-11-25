# Architecture & Scaling Design

## System Architecture Diagram

```mermaid
flowchart LR
  User["Patient / Clinic Staff / TPA Admin\n(Browser)"] -->|"HTTPS · Static SPA (< 2s)"| Vercel["Vercel CDN\nReact + Vite Frontend"]
  Vercel -->|"REST JSON + JWT Bearer\nMultipart Uploads"| RenderAPI["Render Web Service\nNode.js + Express API"]

  subgraph Backend["Express Application Layer"]
    MW["Helmet · CORS · Rate Limit\nPino Request Logger · Zod Validation"]
    Auth["JWT Access + Refresh Rotation\nRBAC (patient / staff / admin)"]
    Routes["CRUD + Search + Analytics\n+ Swagger UI (/api/docs)"]
    Worker["Async Job Worker\n(FOR UPDATE SKIP LOCKED)"]
  end

  RenderAPI --> MW --> Auth --> Routes
  Routes -->|"Enqueue Jobs"| Worker
  Worker -->|"SMTP / Simulated Outbox"| Email["Email Notifications\n(Nodemailer)"]

  Routes -->|"Parameterized SQL (pg)"| PG[("Managed PostgreSQL\nTables + BYTEA Attachments\n+ background_jobs + audit_logs")]
  Worker --> PG
```

## Key Production Design Decisions

1. **JWT + Rotating Refresh Tokens**: Short-lived access tokens (`15m`) paired with SHA-256 hashed refresh tokens stored in PostgreSQL (`refresh_tokens`). Reusing a rotated refresh token triggers immediate family revocation.
2. **Messy Clinical Data Resilience**:
   - Free-text diagnoses (`diagnosis_code IS NULL`) are preserved alongside `diagnosis_text` and matched against an ICD-10 suggestion table (`dataQuality.service.js`) for staff triage rather than rejected during historical ingestion.
   - Missing discharge dates (`discharge_status = 'missing_discharge'`) are excluded from ALOS averages and stale `>45d` unclosed stays are excluded from active bed occupancy so KPIs do not skew or produce `NaN`.
   - Duplicate patient registrations across hospitals are linked via `duplicate_group_id` / `merged_into_patient_id` so 30-day readmission calculations resolve canonical patients across IDs.
3. **Ephemeral-Safe File Uploads & Persistent Queue**: Render free-tier web services have ephemeral local disks and no free managed Redis. Storing validated attachments (`<= 5 MB`) in PostgreSQL `BYTEA` and background jobs in PostgreSQL (`FOR UPDATE SKIP LOCKED`) ensures zero lost uploads or jobs across restarts.

---

## How I Would Scale the Weakest Part of This Design

### Identifying the Weakest Part
The weakest part of the current architecture under 10x–100x growth is **storing binary file attachments (`BYTEA`) and running the polling background job worker + heavy analytics aggregations inside the same PostgreSQL instance and Node.js API process**:
1. **Binary blobs in PostgreSQL (`attachments.file_data BYTEA`)**: Large PDFs/scans bloat database backups, WAL logs, shared buffers, and connection memory, slowing transactional queries.
2. **In-process polling worker (`setInterval` + `FOR UPDATE SKIP LOCKED`)**: Competes with HTTP request threads for Node event-loop CPU and DB pool connections; if horizontally scaled to multiple API replicas without isolating workers, all instances poll the same table.
3. **Live full-table scans in `getAdminAnalytics`**: Fetching all admissions and computing ALOS/readmissions in Node memory degrades linearly as admissions grow from hundreds to millions.

### Step-by-Step Scaling Plan
1. **Offload File Storage to Object Storage (S3 / Cloudflare R2)**:
   - Replace `BYTEA` with pre-signed direct-to-S3/R2 upload URLs so files bypass the Node.js API entirely, keeping only `{ object_key, mime_type, sha256, size_bytes }` in PostgreSQL and serving downloads via CDN/signed URLs.
2. **Move Analytics to Incremental SQL / Materialized Views + Read Replica**:
   - Push ALOS, bed occupancy, and 30-day readmission window functions (`LAG(discharge_date) OVER (PARTITION BY canonical_patient_id ORDER BY admitted_at)`) directly into PostgreSQL `MATERIALIZED VIEW`s refreshed incrementally or on a schedule, served from a read replica and cached in Redis for 60s.
3. **Dedicated Queue & Worker Tier (BullMQ + Redis)**:
   - Extract the job worker into a separate Render Background Worker service backed by Redis (`BullMQ`) for retries with exponential backoff, dead-letter queues, and independent horizontal scaling.
4. **Database Connection Pooling & Caching**:
   - Add PgBouncer / transaction pooling in front of PostgreSQL and index `(hospital_id, admitted_at)` and `(patient_id, discharge_date)` with table partitioning by admission year once rows exceed tens of millions.
