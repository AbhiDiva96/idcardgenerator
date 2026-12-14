# School ID Card Platform

Multi-tenant platform: Main Admin manages schools and card templates; School Admins manage their own students, bulk-import them from Excel, and generate print-ready ID card PDFs.

**Stack:** `client/` Vite + React 19 + TypeScript · `server/` Express + Prisma + PostgreSQL + Zod · jobs via a built-in Postgres queue (default) or BullMQ/Redis · PDF via Playwright + pdf-lib · storage MinIO (S3 API) in Docker, local folder otherwise.

## Setup
```bash
docker compose up -d postgres            # or use a local Postgres
cd server && cp .env.example .env        # set real SESSION_SECRET / FILE_SIGNING_SECRET
npm install && npx prisma migrate deploy && npm run prisma:seed
npx playwright install chromium          # needed for PDF generation
npm run dev                              # API on :4000 (embedded worker when RUN_EMBEDDED_WORKER=true)
npm run worker                           # standalone worker (production)
cd ../client && npm install && npm run dev   # UI on :5173
```
Seed users are for local development only. Set `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` and `SEED_SCHOOL_PASSWORD` in `server/.env` before `npm run prisma:seed`.

Production deployment (CI/CD, nginx, HTTPS): see [DEPLOY.md](DEPLOY.md).

## Checks
```bash
cd server && npm run typecheck && npm test   # tests use DB `sms_idcards_test` (createdb sms_idcards_test; prisma migrate deploy with that URL)
cd client && npm run lint && npm run build
```
Override the test DB with `TEST_DATABASE_URL`. The integration suite refuses to run unless the DB name ends in `_test`.

## Design notes
- Tenant scope is derived server-side from the session + `UserSchool` assignments (`lib/permissions/rbac.ts`); client `schoolId` values are only validated against it.
- Uploaded spreadsheets are deleted once imported; only the rows and the file name are kept.
- Imports default to skip-duplicates; `(schoolId, admissionNumber)` is unique at the DB level.
- Template config is strict, versioned JSON (`card-template.schema.ts`); no HTML/JS is accepted.
- Private files are served only via authenticated or short-lived signed URLs.
- Backup: `pg_dump` the database and snapshot the storage directory/bucket together.
