# Client

React 19 + TypeScript + Vite. Talks to the API through the Vite proxy (`/api` → `localhost:4000`).

```bash
npm install && npm run dev      # http://localhost:5173
npm run lint && npm run build   # oxlint + tsc -b + vite build
```

## Structure
```
src/
  app/            App router (lazy routes), nav config
  core/
    http/         HttpClient + ApiError classes (the only place that calls fetch)
    services/     One class per backend module (SchoolService, StudentService, ...), all extend BaseService
    api.ts        Composition root: `api.students.list(...)`
  models/         Domain classes/helpers (StudentModel, JobStatus, JobProgress) + formatters
  context/        Auth and toast providers (context objects live in *-context.ts)
  hooks/          useAsync, usePolling, useDebouncedValue, useAuth/useSchoolScope, useToast
  components/
    ui/           Design-system primitives (Button, Fields, Modal, Card, Badge, Pagination, ...)
    layout/       AppShell, Sidebar, Topbar, route guards
  features/       One folder per screen group: auth, dashboard, schools, users, students,
                  imports, templates, cards, settings
  styles/         tokens.css (design tokens) · base.css · components.css
```

## Conventions
- Pages never call `fetch`; they use `api.*` services. Services return typed domain data, not raw responses.
- Tenant scope: the top-bar school switcher sets `activeSchoolId`; it is sent as an explicit parameter and always re-validated by the server. Route guards are UX only.
- Derive state during render instead of syncing it in effects; form components initialise from props and are re-mounted with `key`.
- `erasableSyntaxOnly` is on: no TS enums or constructor parameter properties.
