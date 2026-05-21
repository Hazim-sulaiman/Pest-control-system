# PHC Pest Control — Complaint Tracking System

A full-stack complaint tracking system built for public health pest control operations. Handles the complete lifecycle from citizen complaint intake through inspector assignment, field treatment, follow-up scheduling, and closure — with role-based access, bilingual support (English/Arabic), and a tamper-evident audit trail.

## Screenshots

### Login
![Login](screenshots/login.png)

### Dashboard
The dashboard adapts to each user's role and supports full English/Arabic switching.

| English | Arabic |
|---------|--------|
| ![Dashboard EN](screenshots/dashboard-en.png) | ![Dashboard AR](screenshots/dashboard-ar.png) |

### Complaints List
![Complaints](screenshots/complaints-en.png)

### New Complaint Form
Register complaints with complainant info, reporter details, operational data, and pest classification.

![New Complaint — Top](screenshots/new-complaint-form-1.png)
![New Complaint — Bottom](screenshots/new-complaint-form-2.png)

### Reports & Analytics
KPIs, resolution rates, inspector productivity, pest type distribution, and worker performance.

![Reports Overview](screenshots/reports-overview.png)
![Reports Charts](screenshots/reports-charts.png)

### Scheduling Calendar
Weekly calendar view for managing inspector field visits with severity and time-window indicators.

![Scheduling](screenshots/scheduling.png)

### Inspector Task Board
Inspectors see their assigned work organized by status: in progress, overdue, today, and follow-ups.

![My Tasks](screenshots/my-tasks.png)

### Field Operations
Coordinator view of inspector workload and active complaint assignments.

![Field Ops](screenshots/field-ops.png)

## Features

- **Complaint Management** — Create, assign, schedule, track, and close pest control complaints with an enforced status workflow (NEW → ASSIGNED → IN_PROGRESS → PENDING_FOLLOW_UP → RESOLVED → CLOSED)
- **Role-Based Access** — Six roles (Admin Clerk, Inspector, Coordinator, Supervisor, Director, System Admin) with granular permissions
- **Field Reports** — Inspectors submit visit reports with findings, treatments, chemicals, equipment/materials used, and worker assignments
- **Follow-Up Tracking** — Automatic follow-up scheduling based on pest type (configurable days per pest), with completion enforcement before closure
- **Scheduling** — Calendar-based inspector scheduling with conflict detection and unavailability tracking
- **Reports & Analytics** — Worker/inspector performance analytics, work period statistics, and exportable reports
- **Notifications** — In-app notification system for complaint assignments and status changes
- **Audit Trail** — Immutable, hash-chained audit log with full change history — updates and deletes blocked at the database level
- **Bilingual UI** — English and Arabic with i18next
- **Dashboard** — Role-aware overview with complaint statistics and task summaries

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | React 18, Vite, TypeScript, Tailwind CSS |
| **UI Components** | Radix UI, Lucide icons, Recharts, React Hook Form + Zod |
| **State** | Zustand (auth/UI), TanStack React Query (server state) |
| **Backend** | Fastify, TypeScript, Zod validation |
| **Database** | PostgreSQL 16 with Prisma ORM |
| **Cache** | Redis 7 |
| **File Storage** | MinIO (S3-compatible) |
| **Monorepo** | pnpm workspaces + Turborepo |

## Project Structure

```
PHC-app/
├── apps/
│   ├── api/              # Fastify REST API
│   │   ├── prisma/       # Schema & migrations
│   │   └── src/
│   │       ├── lib/          # Prisma client, JWT, hashing
│   │       ├── middleware/   # Auth, authorization, audit logger
│   │       └── modules/      # complaints, auth, field-reports, scheduling, reports, ...
│   └── web/              # React SPA
│       └── src/
│           ├── components/   # Layout (AppShell, Sidebar, Topbar) & UI (Button, Modal, Card, ...)
│           ├── features/     # Domain modules (complaints, auth, scheduling, reports, ...)
│           ├── lib/          # API client, i18n, auth utilities
│           ├── pages/        # Route-level page components
│           └── store/        # Zustand stores (auth, UI)
├── packages/
│   └── shared-types/     # Shared TypeScript types between API & web
├── docker-compose.yml    # PostgreSQL, Redis, MinIO
├── turbo.json
└── pnpm-workspace.yaml
```

## Prerequisites

- **Node.js** >= 20
- **pnpm** >= 9
- **Docker** (for PostgreSQL, Redis, MinIO)

## Getting Started

### 1. Clone and install

```bash
git clone https://github.com/Hazim-sulaiman/Pest-control-system.git
cd Pest-control-system
pnpm install
```

### 2. Start infrastructure

```bash
docker compose up -d
```

This starts:
- **PostgreSQL** on port `5433` (mapped from container 5432)
- **Redis** on port `6379`
- **MinIO** on port `9000` (console on `9001`)

### 3. Configure environment

```bash
cp .env.example .env
```

Edit `.env` if you changed any default ports or credentials. The defaults work with the provided `docker-compose.yml`.

> **Note:** The `DATABASE_URL` port in `.env.example` is `5432` — update it to `5433` to match the Docker mapping, or adjust `docker-compose.yml` to your preference.

### 4. Set up the database

```bash
# Generate Prisma client
pnpm --filter api run db:generate

# Run migrations
pnpm --filter api run db:migrate
```

### 5. Start development

```bash
pnpm dev
```

This starts both apps in parallel via Turborepo:
- **API** → http://localhost:3000
- **Web** → http://localhost:5173

## User Roles

| Role | Key Permissions |
|------|----------------|
| **Admin Clerk** | Create complaints, view all complaints |
| **Inspector** | View own assigned complaints, submit field reports, postpone |
| **Coordinator** | Full complaint lifecycle — create, assign, cancel, close |
| **Supervisor** | Approve/reject, view reports, read audit log |
| **Director** | View complaints and reports (read-only oversight) |
| **System Admin** | Manage users, system settings, read audit log |

## API Modules

| Module | Base Path | Description |
|--------|-----------|-------------|
| Auth | `/api/auth` | Login, token refresh, password change |
| Complaints | `/api/complaints` | CRUD, status transitions, assignment |
| Field Reports | `/api/complaints/:id/field-reports` | Inspector visit reports |
| Scheduling | `/api/scheduling` | Calendar, conflicts, unavailability |
| Reports | `/api/reports` | Worker analytics, work period stats |
| Users | `/api/users` | User management (admin) |
| Audit | `/api/audit` | Immutable audit log queries |
| Notifications | `/api/notifications` | In-app notification feed |
| Reference Data | `/api/ref` | Pest types, districts, inspectors, equipment |

## License

This project is provided as-is for educational and demonstration purposes.
