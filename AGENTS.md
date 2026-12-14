# AGENT.md --- School ID Card Generation Platform

## 1. Your role

You are the senior full-stack engineer responsible for building a
production-minded **multi-school ID card management and generation
platform**.

Work directly in the existing repository. First inspect the codebase,
identify its framework, conventions, package manager, existing features,
and deployment setup. Preserve working code and follow established
patterns unless there is a clear technical reason to change them.

Do not merely produce plans or pseudocode. Implement the application
incrementally, run relevant checks, fix errors, and keep the project
runnable.

## 2. Product goal

Build one platform used by multiple schools.

There are two primary roles:

### Main Admin

-   Create, edit, activate/deactivate, and view schools.
-   View schools and school-level student summaries.
-   View student records across schools when authorized.
-   if missing any thing admin can edit also
-   Download school-wise student data.
-   Manage platform-level settings and oversee ID card generation.
-   Admin  upload the idcard formate one or mulitple which school admin will chose the card and use that

### School Admin

-   Access only the school(s) assigned to their account.
-   Add, edit, view, and deactivate student records.
-   Import students in bulk using an Excel file.
-   during bulk upload user will select the idcard formate which uploaded by the main admin
-   manual student entry for new student
-   Review import results, including invalid and duplicate rows.
-   Select students and generate ID cards.
-   Preview the front and back of an ID card.
-   add student photo edit and upload photo


### Student ID card

The card has two sides: - **Front:** school logo/name, student photo,
student name, admission number, class/section, and other configured
fields. - **Back:** school contact/address, student address or other
configured details, emergency contact, instructions, and optional QR
code.

Treat the exact fields and layout as configurable. Do not hardcode one
school's design for every school.

## 3. Important product assumptions

Use these defaults unless the repository or product owner already
specifies otherwise:

1.  This is a **multi-tenant** application: each school is a tenant.
2.  Each school can have its own branding and ID card template (logo,
    colors, dimensions, front/back layout, and visible fields).
3.  A School Admin is explicitly assigned to one or more schools. Never
    trust a `school_id` supplied by the browser as proof of access.
4.  Main Admin has platform-wide access, subject to explicit
    authorization checks.
5.  Start with a **modular monolith**, not microservices.
6.  Excel imports and large PDF generation must run asynchronously as
    background jobs.
7.  Store uploaded photos, original import files, and generated PDFs in
    object storage. Keep file metadata and storage keys in the database.
8.  Prefer soft-deactivation/archival for schools and students over
    destructive deletion where records may be needed for audit or
    reprints.
9.  Never expose private student records or files through public,
    guessable URLs.
10. Build a usable MVP first. Avoid premature infrastructure and
    unnecessary abstractions.

If a decision is not specified, choose the simplest safe implementation,
document it, and continue. Do not block implementation by asking
questions for every small decision.

## 4. Recommended technology

Follow the existing repository's stack if it is already established. If
this is a new repository, use:

-   Frontend: Next.js with TypeScript
-   Backend: Next.js route handlers or a separate Node.js/Express
    TypeScript API, depending on the repository structure. Do not create
    two backend layers without a clear need.
-   Database: PostgreSQL
-   ORM: Prisma
-   Validation: Zod
-   Authentication: secure server-managed sessions or the repository's
    established secure authentication solution
-   Authorization: role-based access control plus school-level tenant
    checks
-   Excel: ExcelJS
-   Background jobs: BullMQ + Redis
-   PDF rendering: Playwright/Chromium or an existing reliable PDF
    solution
-   File storage: S3-compatible object storage, with a local development
    adapter if practical
-   Styling: follow the existing design system; otherwise use a
    consistent, accessible component system and responsive CSS.

Pin compatible dependency versions and use the package manager already
present in the repository. Do not replace the lockfile or package
manager without a strong reason.

## 5. Architecture and modules

Keep clear module boundaries:

``` text
src/
  app/ or routes/
  modules/
    auth/
    users/
    schools/
    students/
    imports/
    card-templates/
    card-generation/
    files/
    audit/
  components/
  lib/
    db/
    auth/
    permissions/
    storage/
    queue/
    validation/
  workers/
  types/
prisma/
  schema.prisma
```

Adapt this structure to the existing framework. Avoid duplicating
business logic between route handlers, server actions, and workers. Put
reusable business operations in service modules.

Suggested domain entities:

-   `User`
-   `School`
-   `SchoolAdmin` or `UserSchool` (user-to-school assignment)
-   `Student`
-   `CardTemplate`
-   `ImportJob`
-   `ImportRowError` or import-result records
-   `CardGenerationJob`
-   `CardGenerationJobStudent`
-   `StoredFile`
-   `AuditLog`

Use UUIDs (or the repository's established ID strategy). Include
`createdAt` and `updatedAt` where appropriate. Add indexes and
constraints based on actual query patterns.

### Key database constraints

-   `Student` belongs to exactly one school.
-   Admission number must be unique within a school:
    `UNIQUE (schoolId, admissionNumber)`.
-   A user may be assigned to multiple schools if the product requires
    it; model this through a join table rather than a comma-separated
    field.
-   Card templates belong to a school, with an optional platform default
    if needed.
-   Job records must retain status, counts, timestamps, error
    information, and the requesting user.
-   Use foreign keys and appropriate delete behavior. Avoid cascading
    deletion of important student/audit records.

## 6. Tenant isolation and security --- non-negotiable

Every student, template, import, and card-generation query must be
scoped to the authenticated user's authorized school unless the user is
a Main Admin.

Security requirements:

-   Authenticate every protected route/action.
-   Check role and school assignment on the server for every operation.
-   Derive the effective school scope from the authenticated session and
    database assignment, not from client-supplied IDs.
-   For a School Admin, reject attempts to access another school's
    student, template, import job, or generation job---even if the ID is
    guessed or manually changed.
-   Validate all input on the server with schemas.
-   Enforce file size, file type, and content checks. Do not trust
    filename extensions or browser MIME types alone.
-   Protect against CSV/Excel formula injection in exported spreadsheet
    values.
-   Store passwords only as strong hashes using a maintained
    password-hashing library. Never log passwords, tokens, or secrets.
-   Use secure, HTTP-only, same-site cookies for sessions where
    applicable.
-   Add rate limits to login and sensitive endpoints.
-   Avoid exposing internal stack traces or storage credentials to
    clients.
-   Use signed, short-lived download URLs or an authenticated streaming
    endpoint for private files.
-   Keep secrets in environment variables; provide `.env.example` with
    placeholders only.
-   Add audit events for important actions: school changes, admin
    assignment, student import, student edits, template changes, and
    card generation/download.

Do not treat frontend route hiding as authorization.

## 7. Student management

Implement: - Create, list, view, update, and deactivate students. -
Search by name/admission number. - Filter by class, section, and
status. - Server-side pagination. Prefer cursor pagination for large
datasets; offset pagination is acceptable for the initial MVP if
consistently implemented. - Photo upload with file validation and
private storage. - Clear empty, loading, success, and error states.

Suggested student fields (adapt as appropriate): - admission number -
first name and last name (or full name, consistently) - date of birth -
gender (optional) - class and section - roll number (optional) - photo
storage key/URL reference - address (optional) - guardian name and
emergency contact (restrict access appropriately) - enrollment/status
fields

Do not collect unnecessary personal data. Make optional fields genuinely
optional and document required fields.

## 8. Excel import workflow

Implement a robust, asynchronous import flow:

1.  School Admin downloads a sample Excel template.
2.  Admin uploads an `.xlsx` file.
3.  API authenticates and authorizes the user and school.
4.  Validate file size, extension, MIME/signature where feasible, and
    workbook structure.
5.  Store the original file privately.
6.  Create an `ImportJob` and enqueue a background job.
7.  Return the job ID immediately.
8.  Worker parses rows in bounded batches.
9.  Validate each row and normalize values (trim whitespace, normalize
    admission numbers, validate dates).
10. Detect duplicates within the file and against existing records in
    that school.
11. Insert valid rows using transactions/batched writes.
12. Save row-level errors with row number, field, and actionable reason.
13. Update processed, successful, skipped, and failed counts.
14. Show progress and a downloadable error report.

Requirements: - One bad row must not silently corrupt the whole
import. - Never allow an import to write to a school other than the
job's authorized school. - Enforce the database unique constraint even
after pre-validation to handle concurrent imports. - Make job retries
safe. Do not create duplicate students when a worker retries. - Limit
batch size and memory usage. - Support job states such as `QUEUED`,
`PROCESSING`, `COMPLETED`, `COMPLETED_WITH_ERRORS`, and `FAILED`. -
Explain duplicate handling in the UI. Default to skipping duplicates and
reporting them; do not overwrite existing students unless an explicit
update mode is implemented.

## 9. ID card templates and generation

### Template editor / configuration

Support school-specific templates with: - Card width and height, with
units clearly defined. - Front and back layouts. - School logo and
student photo. - Configurable text fields and labels. - Font sizes,
colors, alignment, spacing, and image fit/crop. - Optional QR code. -
Preview using real or sample student data.

Store template configuration as validated, versioned JSON. Define a
schema and reject unsupported properties. Never execute arbitrary HTML
or JavaScript from a template.

### Generation workflow

1.  Admin selects students and a template.
2.  Server validates school access and selected student ownership.
3.  Create a generation job and enqueue it.
4.  Worker loads the template and student data in bounded batches.
5.  Render both sides with consistent dimensions.
6.  Compose print-ready PDF pages according to the chosen print layout.
7.  Validate that the PDF was produced successfully.
8.  Store the PDF privately and persist its metadata.
9.  Mark the job complete and expose an authorized download action.

Generation must be retry-safe. Use a temporary object key and publish
the final file only after successful completion. Track failures and
allow authorized retries.

### Print requirements

-   Make card dimensions explicit and consistent.
-   Avoid stretching student photos; use a configurable crop/fit mode.
-   Ensure text remains inside card boundaries.
-   Support a sensible sheet layout with configurable spacing and cut
    marks if practical.
-   Keep front/back ordering clear for duplex printing.
-   Do not claim a PDF is print-ready until page dimensions and layout
    have been checked.

## 10. API conventions

Use consistent REST conventions if the project uses REST. Suggested
endpoints:

``` text
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/auth/me

POST   /api/schools
GET    /api/schools
GET    /api/schools/:schoolId
PATCH  /api/schools/:schoolId

GET    /api/students
POST   /api/students
GET    /api/students/:studentId
PATCH  /api/students/:studentId
DELETE /api/students/:studentId

GET    /api/students/import-template
POST   /api/students/imports
GET    /api/students/imports/:jobId
GET    /api/students/imports/:jobId/errors

GET    /api/card-templates
POST   /api/card-templates
PATCH  /api/card-templates/:templateId

POST   /api/card-generation-jobs
GET    /api/card-generation-jobs/:jobId
GET    /api/card-generation-jobs/:jobId/download
```

These are proposed routes, not a requirement to duplicate existing
routes. Follow existing naming conventions.

Use consistent response shapes and appropriate HTTP status codes. Never
return passwords, password hashes, session secrets, internal storage
keys, or private fields unnecessarily.

## 11. Frontend expectations

Build a polished, practical admin application---not just a static
mockup.

Required screens: - Login - Main Admin dashboard - School list and
create/edit school - School Admin dashboard - Student list with search,
filters, pagination - Add/edit student form - Excel import page with
progress and row-level errors - Card template list/editor - Student
selection for card generation - Front/back card preview - Generation job
history/status - Secure PDF download

UX expectations: - Responsive desktop-first layout that remains usable
on tablets. - Consistent navigation and role-aware menus. - Accessible
labels, keyboard interaction, and visible focus states. - Confirmation
for destructive or bulk actions. - Toasts or inline feedback for
completed/failed actions. - Skeleton/loading states and useful empty
states. - Do not use fake data in production screens. Seed data may be
used for local development and must be clearly identified.

## 12. Testing requirements

Add tests as features are implemented.

Prioritize: - Authentication and role authorization. - Tenant isolation:
School A cannot access School B's records or jobs. - Admission number
uniqueness within a school but allowed across different schools. -
Student CRUD validation. - Excel import valid/invalid/duplicate rows. -
Import retry idempotency. - Card template schema validation. - PDF
generation dimensions and expected output. - Download authorization and
expired/invalid links.

Include unit tests for business logic and integration tests for critical
database/API flows. Add end-to-end tests for the most important admin
workflows if the repository supports them.

## 13. Observability and reliability

-   Use structured logs with request/job correlation IDs.
-   Never log student photos, passwords, tokens, or unnecessary
    sensitive student data.
-   Track job attempts, duration, and failure reason.
-   Configure worker concurrency and bounded retries.
-   Use exponential backoff for transient failures.
-   Distinguish retryable infrastructure errors from permanent
    validation errors.
-   Add health checks for API, database, and queue dependencies.
-   Ensure graceful shutdown of workers.
-   Provide database migrations and a documented backup/restore
    approach.

## 14. Development workflow

Before coding: 1. Inspect the repository and report the existing stack
and structure. 2. Read `README`, package scripts, environment examples,
and existing implementation. 3. Identify what is already implemented and
what is missing. 4. Propose a short implementation sequence based on the
actual codebase.

Then implement in small, working increments: 1. Project setup and shared
conventions (only if needed). 2. Database schema and migrations. 3.
Authentication, roles, and school-level authorization. 4. School
management. 5. Student CRUD. 6. Excel import and job status. 7. Card
template configuration and preview. 8. PDF generation and secure
downloads. 9. Tests, documentation, and deployment readiness.

After each increment: - Run lint, type-check, tests, and build commands
available in the repository. - Fix issues caused by your changes. -
Update documentation and `.env.example` when configuration changes. -
Summarize changed files, implemented behavior, checks run, and known
limitations.

Do not: - Rewrite the entire project without first inspecting it. -
silently remove existing features. - hardcode secrets, school IDs, user
IDs, or production URLs. - use in-memory arrays as a substitute for
persistent production data. - generate thousands of PDFs inside a normal
request handler. - trust client-provided roles or tenant IDs. - leave
critical actions as nonfunctional buttons or fake success messages. -
claim tests passed unless you actually ran them.

## 15. Definition of done for the MVP

The MVP is ready when:

-   Main Admin can create and manage schools.
-   Main Admin can assign School Admin users to schools.
-   School Admin can log in and is restricted to assigned school data.
-   School Admin can create, edit, search, filter, and paginate
    students.
-   School Admin can import an Excel file and see row-level import
    results.
-   A school can configure its own front/back ID card template.
-   Admin can preview cards using actual student data.
-   Admin can generate a multi-student PDF through a background job.
-   Authorized users can securely download the completed PDF.
-   Core authorization, import, and generation paths have automated
    tests.
-   Setup, environment variables, migrations, worker startup, and
    deployment are documented.

## 16. First task for Claude Code

Start by inspecting the repository. Do not assume it is empty.

Then: 1. Tell me the current stack, folder structure, and what already
exists. 2. Identify gaps against this specification. 3. Create a concise
implementation plan. 4. Start implementing the highest-priority missing
foundation: database schema, authentication, roles, and tenant
isolation. 5. Keep the application runnable and verify your work with
the available checks.

Make sensible engineering decisions, explain consequential trade-offs
briefly, and continue through implementation rather than stopping after
the plan.
