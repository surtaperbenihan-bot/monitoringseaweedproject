# 📘 Dokumentasi Teknis — Stock-Smart (Monitoring Seaweed Project)

> **Versi Dokumen:** 1.0 — 29 Maret 2026
> **Tujuan:** Dokumentasi komprehensif untuk dipahami oleh manusia (developer) maupun AI agent yang bekerja pada codebase ini.

---

## Daftar Isi

1. [Ringkasan Aplikasi](#1-ringkasan-aplikasi)
2. [Arsitektur Sistem](#2-arsitektur-sistem)
3. [Tech Stack](#3-tech-stack)
4. [Struktur Direktori](#4-struktur-direktori)
5. [Backend (Server)](#5-backend-server)
6. [Frontend (Client)](#6-frontend-client)
7. [Shared Layer](#7-shared-layer)
8. [Database & Schema](#8-database--schema)
9. [Autentikasi & Keamanan](#9-autentikasi--keamanan)
10. [Workflow Aplikasi](#10-workflow-aplikasi)
11. [Fitur Utama](#11-fitur-utama)
12. [Deployment](#12-deployment)
13. [Menjalankan Lokal](#13-menjalankan-lokal)
14. [Referensi File-by-File](#14-referensi-file-by-file)
15. [Konvensi & Catatan untuk AI Agent](#15-konvensi--catatan-untuk-ai-agent)

---

## 1. Ringkasan Aplikasi

**Monitoring Seaweed Project** (nama repository: `Stock-Smart`) adalah aplikasi web full-stack untuk **monitoring proyek konstruksi/pembangunan** di Indonesia. Aplikasi ini menyediakan:

- **Dashboard** dengan statistik, peta WebGIS interaktif, dan Gantt chart
- **Detail Proyek** dengan S-Curve progress tracking, sub-pekerjaan, dan timeline
- **Dua kategori proyek:** Kontraktual (dengan kontrak, vendor, nilai kontrak) dan Non-Kontraktual (tanpa data kontrak)
- **Autentikasi JWT** dengan admin single-user
- **Peta interaktif** menggunakan Leaflet + OpenStreetMap
- **Sistem addendum** untuk perubahan kontrak

> [!IMPORTANT]
> Meski nama repository adalah "Stock-Smart", aplikasi ini **bukan** aplikasi stok. Ini adalah aplikasi **monitoring proyek** yang fokus pada budidaya rumput laut dan proyek infrastruktur.

---

## 2. Arsitektur Sistem

```mermaid
graph TB
    subgraph Client["🖥️ Frontend (React SPA)"]
        Browser["Browser"]
        Vite["Vite Dev Server / Static Build"]
        ReactApp["React 18 + TanStack Query"]
        Leaflet["Leaflet Map"]
        Recharts["Recharts (S-Curve)"]
    end

    subgraph Server["⚙️ Backend (Express.js)"]
        Express["Express 5"]
        AuthMW["JWT Auth Middleware"]
        Routes["API Route Handlers"]
        Storage["Storage Layer (Drizzle ORM)"]
    end

    subgraph DB["🗄️ Database"]
        Supabase["PostgreSQL (Supabase Cloud)"]
        LocalPG["PostgreSQL (Docker - lokal)"]
    end

    Browser --> Vite
    Vite --> ReactApp
    ReactApp --> Express
    ReactApp --> Leaflet
    ReactApp --> Recharts
    Express --> AuthMW
    AuthMW --> Routes
    Routes --> Storage
    Storage --> Supabase
    Storage --> LocalPG
```

### Pola Arsitektur

| Aspek | Implementasi |
|-------|-------------|
| **Pattern** | Monolith Full-stack (single process) |
| **Frontend** | SPA (Single Page Application) dengan client-side routing |
| **Backend** | REST API di Express.js |
| **Database** | PostgreSQL via Drizzle ORM |
| **Auth** | JWT (stateless, token di localStorage) |
| **State Management** | TanStack React Query (server state) + React useState (local state) |
| **Build** | Vite (dev + production build) |
| **Styling** | TailwindCSS 3 + Radix UI + shadcn/ui |

### Alur Request

```
Browser → HTTP Request
    ├── /api/* → Express Route Handler → Storage (DB) → JSON Response
    └── /* (non-API) → Vite (dev) atau Static Files (prod) → HTML/JS/CSS
```

Dalam development, server Express dan Vite dev server berjalan dalam **satu proses** (port 5000). Vite digunakan sebagai middleware Express untuk HMR (Hot Module Replacement).

Dalam production, Vite build menghasilkan static files di `dist/public/`, dan Express menyajikannya secara langsung.

---

## 3. Tech Stack

### Frontend

| Library | Versi | Fungsi |
|---------|-------|--------|
| React | 18.3 | UI framework |
| TanStack React Query | 5.60 | Server state management, caching, mutations |
| Wouter | 3.3 | Client-side routing (lightweight alternative to React Router) |
| Leaflet + React-Leaflet | 1.9 / 4.2 | Peta interaktif WebGIS |
| React-Leaflet-Cluster | 4.0 | Marker clustering pada peta |
| Recharts | 2.15 | Grafik S-Curve |
| Framer Motion | 11.13 | Animasi |
| Lucide React | 0.453 | Icon library |
| html-to-image | 1.11 | Export timeline ke gambar |
| date-fns | 3.6 | Manipulasi tanggal |
| Radix UI | Various | Headless UI primitives (Dialog, Select, Toast, dll.) |
| shadcn/ui | - | Pre-built UI components berbasis Radix + Tailwind |
| TailwindCSS | 3.4 | Utility-first CSS framework |
| Zod | 3.24 | Schema validation (shared client-server) |

### Backend

| Library | Versi | Fungsi |
|---------|-------|--------|
| Express | 5.0 | HTTP server & routing |
| Drizzle ORM | 0.39 | Type-safe ORM untuk PostgreSQL |
| pg (node-postgres) | 8.18 | PostgreSQL driver |
| jsonwebtoken | 9.0 | JWT token generation & verification |
| bcryptjs | 3.0 | Password hashing |
| better-sqlite3 | 12.6 | SQLite driver (legacy, masih ada di deps tapi tidak digunakan) |

### Build & Dev Tools

| Tool | Fungsi |
|------|--------|
| Vite 7 | Frontend bundler & dev server |
| TypeScript 5.6 | Type safety |
| tsx | TypeScript execution runtime (server) |
| esbuild | Server bundling (production) |
| Drizzle Kit | Database migrations & schema push |

---

## 4. Struktur Direktori

```
Stock-Smart/
├── client/                     # 🖥️ Frontend (React SPA)
│   ├── index.html              # HTML entry point
│   ├── public/                 # Static assets
│   └── src/
│       ├── main.tsx            # React DOM render entry
│       ├── App.tsx             # Root component + routing
│       ├── index.css           # Global styles (Tailwind + custom CSS)
│       ├── contexts/
│       │   └── AuthContext.tsx  # Authentication context provider
│       ├── hooks/
│       │   ├── use-projects.ts     # All API hooks (projects, progress, work items, events)
│       │   ├── use-mobile.tsx      # Mobile detection hook
│       │   ├── use-toast.ts        # Toast notification hook
│       │   └── useIdleTimeout.ts   # Auto-logout on inactivity
│       ├── lib/
│       │   ├── queryClient.ts  # TanStack Query client + authFetch helper
│       │   ├── scurve.ts       # S-Curve mathematical calculation
│       │   └── utils.ts        # cn() class merger + isProjectDelayed()
│       ├── pages/
│       │   ├── Home.tsx            # Dashboard utama (stats, map, gantt, project list)
│       │   ├── ProjectDetail.tsx   # Detail proyek (kontraktual & non-kontraktual)
│       │   ├── LoginPage.tsx       # Halaman login (animasi underwater)
│       │   ├── MarkerDemo.tsx      # Demo halaman marker (dev only)
│       │   └── not-found.tsx       # 404 page
│       └── components/
│           ├── Navigation.tsx          # Navbar global
│           ├── MapComponent.tsx        # Komponen peta WebGIS (Leaflet)
│           ├── DashboardGantt.tsx       # Gantt chart di dashboard (semua proyek)
│           ├── GanttChart.tsx          # Gantt chart per proyek (work items)
│           ├── SCurveChart.tsx         # Grafik S-Curve (Recharts)
│           ├── ProjectDialog.tsx       # Dialog buat/edit proyek
│           ├── UpdateProgressDialog.tsx # Dialog update progress + work items
│           ├── AddAddendumDialog.tsx    # Dialog tambah addendum kontrak
│           ├── AddProgressLogDialog.tsx # Dialog tambah progress log
│           ├── EditProgressLogDialog.tsx# Dialog edit progress log
│           ├── AddTimelineNoteDialog.tsx# Dialog tambah catatan timeline
│           ├── ProjectTimeline.tsx      # Activity timeline (disabled)
│           ├── PolygonDrawer.tsx        # Drawing polygon di peta
│           └── ui/                     # 47 shadcn/ui components
│               ├── button.tsx
│               ├── card.tsx
│               ├── dialog.tsx
│               ├── select.tsx
│               ├── toast.tsx
│               └── ... (47 total)
│
├── server/                     # ⚙️ Backend (Express API)
│   ├── index.ts                # Server entry point & middleware setup
│   ├── routes.ts               # API route handlers + seed data
│   ├── storage.ts              # Database access layer (DAL)
│   ├── db.ts                   # Database connection (Drizzle + pg Pool)
│   ├── auth.ts                 # JWT auth handlers & middleware
│   ├── vite.ts                 # Vite dev server integration
│   └── static.ts               # Production static file server
│
├── shared/                     # 🔗 Shared (Client + Server)
│   ├── schema.ts               # Database schema (Drizzle) + Zod validators + TypeScript types
│   └── routes.ts               # API contract definitions (paths, methods, Zod shapes)
│
├── .env                        # Environment variables (DATABASE_URL, JWT_SECRET, etc.)
├── .env.example                # Template .env
├── package.json                # Dependencies & scripts
├── tsconfig.json               # TypeScript config
├── vite.config.ts              # Vite build config
├── drizzle.config.ts           # Drizzle migration config
├── tailwind.config.ts          # Tailwind CSS config
├── postcss.config.js           # PostCSS config
├── render.yaml                 # Render.com deployment config
├── jalankan.bat                # Windows startup (Docker + local Postgres)
├── jalankan-cepat.bat          # Windows quick start (Supabase, no Docker)
├── stocksmart.db               # SQLite file (legacy, tidak digunakan lagi)
└── script/
    └── build.ts                # Production build script
```

---

## 5. Backend (Server)

### 5.1 Entry Point — [server/index.ts](file:///c:/Stock-Smart/server/index.ts)

Server dimulai di sini. Alur boot:

1. Buat Express app + HTTP server
2. Pasang middleware: `express.json()`, `express.urlencoded()`, request logger
3. Pasang `authMiddleware` (JWT guard untuk semua `/api/*` kecuali auth endpoints)
4. Register semua API routes via `registerRoutes()`
5. Setup error handler
6. Jika **development** → jalankan Vite dev server sebagai middleware
7. Jika **production** → sajikan static files dari `dist/public/`
8. Listen di port `5000` (default)

### 5.2 API Routes — [server/routes.ts](file:///c:/Stock-Smart/server/routes.ts)

Semua endpoint API:

#### Auth (tanpa token)
| Method | Path | Deskripsi |
|--------|------|-----------|
| `POST` | `/api/auth/login` | Login, return JWT token |
| `POST` | `/api/auth/verify` | Verifikasi token masih valid |
| `POST` | `/api/auth/verify-password` | Verifikasi password (untuk bypass lock) |

#### Projects (perlu token)
| Method | Path | Deskripsi |
|--------|------|-----------|
| `GET` | `/api/projects` | Daftar semua proyek |
| `GET` | `/api/projects/:id` | Detail satu proyek |
| `POST` | `/api/projects` | Buat proyek baru (+ work items opsional) |
| `PUT` | `/api/projects/:id` | Update proyek (+ sync work items) |
| `DELETE` | `/api/projects/:id` | Hapus proyek |

#### Progress Logs
| Method | Path | Deskripsi |
|--------|------|-----------|
| `GET` | `/api/projects/:id/progress` | Daftar progress logs suatu proyek |
| `POST` | `/api/projects/:id/progress` | Tambah progress log (auto-generate event) |
| `PUT` | `/api/progress/:id` | Update progress log |
| `DELETE` | `/api/progress/:id` | Hapus progress log |

#### Work Items (Sub-Pekerjaan)
| Method | Path | Deskripsi |
|--------|------|-----------|
| `GET` | `/api/projects/:id/work-items` | Daftar work items proyek |
| `PATCH` | `/api/work-items/:id` | Update progress work item |

#### Addendums (Perubahan Kontrak)
| Method | Path | Deskripsi |
|--------|------|-----------|
| `GET` | `/api/projects/:id/addendums` | Daftar addendum proyek |
| `POST` | `/api/projects/:id/addendums` | Buat addendum (auto-update project & log event) |

#### Project Events (Timeline)
| Method | Path | Deskripsi |
|--------|------|-----------|
| `GET` | `/api/projects/:id/events` | Daftar events (plus filter `?type=...`) |
| `POST` | `/api/projects/:id/events` | Buat event |
| `DELETE` | `/api/events/:id` | Hapus event |

### 5.3 Storage Layer — [server/storage.ts](file:///c:/Stock-Smart/server/storage.ts)

`DatabaseStorage` class mengimplementasikan interface `IStorage`. Ini adalah **Data Access Layer (DAL)** — semua interaksi database dikapsulasi di sini.

**Fitur penting dalam storage:**

| Fitur | Deskripsi |
|-------|-----------|
| **Auto-transition Upcoming → In Progress** | Saat `getProjects()` dipanggil, proyek dengan status "Upcoming" yang sudah melewati `startDate` otomatis diubah ke "In Progress" |
| **Upsert progress log** | `createProgressLog()` akan update record yang sudah ada jika tanggal sama (bukan buat baru) |
| **Auto-complete project** | Jika `actualProgress >= 100`, status proyek otomatis diubah ke "Done" |
| **Addendum cascade** | `createAddendum()` otomatis: (1) backup original values, (2) buat addendum record, (3) update data utama proyek, (4) log progress event |

### 5.4 Database Connection — [server/db.ts](file:///c:/Stock-Smart/server/db.ts)

- Menggunakan `pg.Pool` (connection pooling) untuk koneksi ke PostgreSQL
- SSL otomatis diaktifkan jika URL mengandung `supabase.com`
- Drizzle ORM di-inisialisasi dengan schema dari `shared/schema.ts`

---

## 6. Frontend (Client)

### 6.1 Entry & Routing — [client/src/App.tsx](file:///c:/Stock-Smart/client/src/App.tsx)

```mermaid
graph TD
    App["App.tsx"] --> QCP["QueryClientProvider"]
    QCP --> AuthP["AuthProvider"]
    AuthP --> TTP["TooltipProvider"]
    TTP --> Router["Router"]
    
    Router --> |"Belum login"| Login["/login → LoginPage"]
    Router --> |"Sudah login"| Home["/ → Home"]
    Router --> |"Sudah login"| Detail["/projects/:id → ProjectDetail"]
    Router --> |"Sudah login"| Demo["/marker-demo → MarkerDemo"]
    Router --> |"Sudah login"| NF["* → NotFound"]
```

**Routing library:** Wouter (lightweight, ~1KB)

**Provider hierarchy:**
1. `QueryClientProvider` — TanStack React Query (caching, mutations)
2. `AuthProvider` — Authentication state (token di localStorage)
3. `TooltipProvider` — Radix UI tooltip context

**Route protection:** Semua route kecuali `/login` dilindungi oleh `ProtectedRoute` component yang memeriksa `isAuthenticated` dari `AuthContext`.

### 6.2 Halaman Utama

#### Home.tsx (~1000 baris)
Dashboard utama yang menampilkan:
- **Summary Cards**: Total Projects, Total Contract Value, Status Overview
- **Filter Bar**: Kategori (Semua/Kontraktual/Non-K), multi-select proyek, advanced filter dengan kondisi AND/OR
- **Running Text**: Marquee dengan progress terkini semua proyek
- **WebGIS Map**: Peta interaktif dengan marker per proyek (symbology by Status / Days Remaining)
- **Dashboard Gantt**: Gantt chart overview semua proyek yang difilter
- **Project Cards**: List proyek dengan progress bar dan info ringkas

#### ProjectDetail.tsx (~939 baris)
Halaman detail proyek dengan **dua layout berbeda**:

**Kontraktual:**
- Overall Progress card (Actual vs Planned + deviation)
- Time Progress card (days remaining with color coding)
- S-Curve chart
- Gantt chart (work items)
- Contract Details card (value, number, schedule, addendum history)
- Project Location map
- Sub-Pekerjaan table + Progress history

**Non-Kontraktual:**
- Detail Pekerjaan card (deskripsi, jadwal, sub-pekerjaan, riwayat progress)
- Gantt chart
- Lokasi Pekerjaan map

#### LoginPage.tsx (~250 baris)
Halaman login dengan animasi underwater immersive:
- Background image rumput laut
- Efek ray-tracing cahaya bawah air
- Animasi gelembung (bubbles)
- 3D parallax mengikuti gerakan mouse
- Glassmorphic login card

### 6.3 Komponen Kunci

#### MapComponent.tsx
Peta WebGIS interaktif menggunakan Leaflet:
- **Tile layer**: OpenStreetMap
- **Marker clustering**: `MarkerClusterGroup` dengan clustering otomatis
- **Symbology**: Bisa diganti antara "Status" dan "Days Remaining"
- **Custom markers**: SVG-based markers dengan warna sesuai symbology
- **Delayed marker**: Animasi blink merah untuk proyek yang delayed
- **Jitter algorithm**: Proyek di koordinat yang sama otomatis di-offset agar bisa diklik satu per satu
- **Info panel**: Hover/click marker menampilkan detail
- **Legend**: Dinamis berdasarkan symbology yang aktif
- **Map controls**: Pan, zoom, reset view

#### DashboardGantt.tsx
Gantt chart di halaman dashboard yang menampilkan semua proyek:
- **Timeline horizontal** dengan header bulan
- **Task bars** berwarna sesuai status
- **Freeze columns** untuk nama proyek (bisa di-scroll horizontal)
- **Sort by**: Start Date, End Date, Status, Duration
- **Export to image** menggunakan `html-to-image`

#### GanttChart.tsx
Gantt chart per proyek untuk menampilkan work items:
- Task bars per sub-pekerjaan dengan progress percentage
- Warna bar sesuai status completion
- Timeline berdasarkan startDate/endDate proyek

#### SCurveChart.tsx
Grafik S-Curve menggunakan Recharts:
- **Planned line**: Kalkulasi S-Curve sigmoid berdasarkan jadwal proyek
- **Actual line**: Data aktual dari progress logs
- **Area fill**: Di antara planned dan actual
- **Tooltip**: Menampilkan planned vs actual per titik data

#### ProjectDialog.tsx (~50K)
Dialog kompleks untuk membuat/mengedit proyek:
- Form dinamis berdasarkan kategori (kontraktual vs non-kontraktual)
- Map picker untuk koordinat (klik peta untuk pilih lokasi)
- Polygon drawer untuk area proyek
- Sub-pekerjaan (work items) management dengan drag-and-drop
- Validasi Zod

#### UpdateProgressDialog.tsx (~29K)
Dialog update progress yang kompleks:
- **Kontraktual**: Update progress per work item + overall progress
- **Non-Kontraktual**: Update per sub-pekerjaan
- **Password bypass**: Proyek delayed memerlukan verifikasi password admin sebelum bisa di-update
- Kalkulasi weighted progress otomatis

### 6.4 Custom Hooks

| Hook | File | Fungsi |
|------|------|--------|
| `useProjects()` | [use-projects.ts](file:///c:/Stock-Smart/client/src/hooks/use-projects.ts) | Fetch semua proyek |
| `useProject(id)` | use-projects.ts | Fetch satu proyek |
| `useCreateProject()` | use-projects.ts | Mutation buat proyek baru |
| `useUpdateProject()` | use-projects.ts | Mutation update proyek |
| `useDeleteProject()` | use-projects.ts | Mutation hapus proyek |
| `useProjectProgress(id)` | use-projects.ts | Fetch progress logs |
| `useAddProgressLog(id)` | use-projects.ts | Mutation tambah progress log |
| `useUpdateProgressLog()` | use-projects.ts | Mutation update progress log |
| `useDeleteProgressLog()` | use-projects.ts | Mutation hapus progress log |
| `useWorkItems(id)` | use-projects.ts | Fetch work items proyek |
| `useProjectEvents(id)` | use-projects.ts | Fetch project events/timeline |
| `useCreateEvent(id)` | use-projects.ts | Mutation buat event |
| `useDeleteEvent(id)` | use-projects.ts | Mutation hapus event |
| `useIdleTimeout()` | [useIdleTimeout.ts](file:///c:/Stock-Smart/client/src/hooks/useIdleTimeout.ts) | Auto-logout setelah 60 menit idle |
| `useAuth()` | [AuthContext.tsx](file:///c:/Stock-Smart/client/src/contexts/AuthContext.tsx) | Login/logout/isAuthenticated state |
| `useMobile()` | use-mobile.tsx | Deteksi layar mobile |
| `useToast()` | use-toast.ts | Toast notifications |

### 6.5 Library & Utility

#### queryClient.ts
- `authFetch()`: Drop-in replacement untuk `fetch()` yang otomatis menyisipkan JWT token di header `Authorization: Bearer <token>`
- Jika response `401`, token otomatis dihapus dari localStorage dan redirect ke `/login`
- `QueryClient` default: `staleTime: Infinity`, tidak auto-refetch

#### scurve.ts
Kalkulasi S-Curve (sigmoid) untuk planned progress:
```
progress = sigmoid((elapsedDays / totalDays) - 0.5) * 100
```
Steepness factor: 10 (kurva S yang cukup curam)

#### utils.ts
- `cn()`: Tailwind class merger (clsx + twMerge)
- `isProjectDelayed()`: Cek apakah proyek melewati endDate dan belum Done

---

## 7. Shared Layer

### [shared/schema.ts](file:///c:/Stock-Smart/shared/schema.ts) — Database Schema

Schema didefinisikan menggunakan Drizzle ORM syntax, dan secara **otomatis menghasilkan**:
- TypeScript types (`Project`, `ProgressLog`, `WorkItem`, `ProjectAddendum`, `ProjectEvent`)
- Zod insert schemas untuk validasi (digunakan di server routes DAN client hooks)

### [shared/routes.ts](file:///c:/Stock-Smart/shared/routes.ts) — API Contract

Kontrak API yang **dipakai bersama** oleh client dan server:
- Path definitions (`/api/projects`, `/api/projects/:id`, dll.)
- HTTP methods (`GET`, `POST`, `PUT`, `DELETE`, `PATCH`)
- Zod response schemas (untuk validasi di client setelah fetch)
- Zod input schemas (untuk validasi di server sebelum proses)
- `buildUrl()`: Helper untuk replace `:id` parameter di path

> [!TIP]
> Pattern ini mirip dengan **tRPC** atau **ts-rest**: satu sumber kebenaran (single source of truth) untuk API contract yang digunakan kedua sisi. Ini mencegah mismatch antara client dan server.

---

## 8. Database & Schema

### Koneksi Database

Aplikasi menggunakan **PostgreSQL** via Supabase (cloud) atau Docker (lokal):

```
DATABASE_URL=postgresql://postgres.xxx:password@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=no-verify
```

### Entity Relationship Diagram

```mermaid
erDiagram
    projects ||--o{ progress_logs : has
    projects ||--o{ work_items : has
    projects ||--o{ project_addendums : has
    projects ||--o{ project_events : has

    projects {
        serial id PK
        text name
        text description
        double latitude
        double longitude
        text address
        text category "kontraktual | non-kontraktual"
        double contract_value
        text vendor_name
        text contract_number
        text start_date
        text end_date
        text status "Upcoming | In Progress | Done | Delayed"
        double original_contract_value
        text original_contract_number
        text original_end_date
        text geometry "GeoJSON polygon"
    }

    progress_logs {
        serial id PK
        integer project_id FK
        text date
        double planned_progress "0-100"
        double actual_progress "0-100"
        text comments
    }

    work_items {
        serial id PK
        integer project_id FK
        text name
        double weight "0-100 persen"
        text start_date
        text end_date
        double current_progress "0-100"
    }

    project_addendums {
        serial id PK
        integer project_id FK
        text contract_number
        double contract_value
        text end_date
        text description
        text date
    }

    project_events {
        serial id PK
        integer project_id FK
        text type "progress_update | addendum | status_change | milestone | note | work_item_complete"
        text title
        text description
        text metadata "JSON string"
        text date
        text created_at
    }
```

### Tabel Detail

#### `projects` — Tabel Utama Proyek

| Kolom | Tipe | Deskripsi |
|-------|------|-----------|
| `id` | serial | Primary key |
| `name` | text | Nama proyek (required) |
| `description` | text | Deskripsi proyek |
| `latitude`, `longitude` | double | Koordinat GPS |
| `address` | text | Alamat lengkap |
| `category` | text | `"kontraktual"` atau `"non-kontraktual"` |
| `contract_value` | double | Nilai kontrak (IDR) |
| `vendor_name` | text | Nama vendor/kontraktor |
| `contract_number` | text | Nomor kontrak |
| `start_date`, `end_date` | text | Tanggal mulai & selesai (format `YYYY-MM-DD`) |
| `status` | text | `"Upcoming"`, `"In Progress"`, `"Done"`, `"Delayed"` |
| `original_contract_value` | double | Baseline nilai kontrak (sebelum addendum) |
| `original_contract_number` | text | Baseline nomor kontrak |
| `original_end_date` | text | Baseline tanggal selesai |
| `geometry` | text | GeoJSON polygon area proyek |

#### `progress_logs` — Log Progress Periodik

Menyimpan data planned vs actual progress per tanggal. Satu proyek bisa punya banyak log. Digunakan untuk render grafik S-Curve.

#### `work_items` — Sub-Pekerjaan

Item pekerjaan (breakdown) suatu proyek, masing-masing punya `weight` (bobot persen) dan `current_progress`. Total weight semua work items = 100%.

#### `project_addendums` — Riwayat Addendum

Setiap perubahan kontrak (nilai, nomor, tanggal akhir) dicatat sebagai addendum. Data asli proyek di-backup ke kolom `original_*` sebelum addendum pertama.

#### `project_events` — Timeline Events

Event log yang bisa auto-generated (saat progress update atau addendum) atau manual (catatan).

---

## 9. Autentikasi & Keamanan

### Alur Autentikasi

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    participant DB as Database

    Note over B: User buka aplikasi
    B->>S: POST /api/auth/verify (token dari localStorage)
    alt Token valid
        S-->>B: { valid: true, username }
        Note over B: Tampilkan dashboard
    else Token expired/invalid
        S-->>B: 401 { valid: false }
        Note over B: Redirect ke halaman login
    end

    Note over B: User submit login form
    B->>S: POST /api/auth/login { username, password }
    S->>S: bcrypt.compare(password, ADMIN_PASSWORD_HASH)
    alt Password cocok
        S->>S: jwt.sign({ username }, JWT_SECRET, { expiresIn: 1h })
        S-->>B: 200 { token, username }
        Note over B: Simpan token di localStorage
        Note over B: Redirect ke dashboard
    else Password salah
        S-->>B: 401 { message: "Username atau password salah" }
    end
```

### Mekanisme Keamanan

| Fitur | Detail |
|-------|--------|
| **Password storage** | bcrypt hash (`$2b$10$...`) di environment variable |
| **Token** | JWT dengan expiry 1 jam |
| **Token storage** | `localStorage` key: `seaweed_auth_token` |
| **Auto-inject** | Semua API call via `authFetch()` otomatis sisipkan `Authorization: Bearer <token>` |
| **Auto-logout (401)** | Client otomatis hapus token & redirect ke `/login` jika response 401 |
| **Idle timeout** | Client auto-logout setelah 60 menit tidak ada aktivitas mouse/keyboard/touch |
| **Warning** | Toast warning muncul 5 menit sebelum auto-logout |
| **Protected routes** | Middleware server memeriksa token di semua `/api/*` kecuali auth endpoints |
| **Bypass lock** | Proyek Delayed memerlukan verifikasi password admin sebelum bisa di-update progress |

### Environment Variables

| Variable | Deskripsi |
|----------|-----------|
| `DATABASE_URL` | Connection string PostgreSQL (Supabase) |
| `ADMIN_USERNAME` | Username admin (default: `admin`) |
| `ADMIN_PASSWORD_HASH` | bcrypt hash password admin |
| `JWT_SECRET` | Secret key untuk signing JWT token |
| `PORT` | Port server (default: `5000`) |
| `NODE_ENV` | `development` atau `production` |

> [!CAUTION]
> File `.env` berisi kredensial database dan JWT secret. **Jangan pernah commit file ini ke repository publik.** Gunakan `.env.example` sebagai template.

---

## 10. Workflow Aplikasi

### 10.1 Membuat Proyek Baru

```mermaid
flowchart TD
    A["User klik 'New Project'"] --> B["ProjectDialog terbuka"]
    B --> C{"Pilih Kategori"}
    C -->|Kontraktual| D["Isi: Nama, Deskripsi, Lokasi, Vendor, No.Kontrak, Nilai, Jadwal"]
    C -->|Non-Kontraktual| E["Isi: Nama, Deskripsi, Lokasi, Jadwal (optional)"]
    D --> F["Tambah Sub-Pekerjaan (Work Items)"]
    E --> F
    F --> G["Klik peta untuk set koordinat"]
    G --> H["Submit"]
    H --> I["POST /api/projects"]
    I --> J["Server buat project + work items"]
    J --> K["Invalidate cache → Dashboard refresh"]
```

### 10.2 Update Progress (Kontraktual)

```mermaid
flowchart TD
    A["User klik 'Update Progress'"] --> B{"Proyek Delayed?"}
    B -->|Ya| C["Minta password admin"]
    C --> D{"Password valid?"}
    D -->|Ya| E["Dialog UpdateProgress terbuka"]
    D -->|Tidak| F["Tolak"]
    B -->|Tidak| E
    E --> G["Set tanggal update"]
    G --> H["Update progress per work item"]
    H --> I["Hitung weighted progress otomatis"]
    I --> J["Submit"]
    J --> K["PATCH /api/work-items/:id per item"]
    K --> L["POST /api/projects/:id/progress"]
    L --> M["Server auto-generate timeline event"]
    M --> N{"actualProgress >= 100?"}
    N -->|Ya| O["Auto-set status = Done"]
    N -->|Tidak| P["Selesai"]
    O --> P
```

### 10.3 Addendum Kontrak

```mermaid
flowchart TD
    A["User klik 'Add Addendum'"] --> B["Dialog AddAddendum terbuka"]
    B --> C["Isi: No.Kontrak baru, Nilai baru, Tanggal akhir baru, Alasan"]
    C --> D["Submit"]
    D --> E["POST /api/projects/:id/addendums"]
    E --> F["Server backup original values"]
    F --> G["Buat record addendum"]
    G --> H["Update project dengan nilai baru"]
    H --> I["Log progress event"]
    I --> J["Auto-generate timeline event"]
    J --> K["Dashboard & detail refresh"]
```

### 10.4 Filter & Pencarian Dashboard

```mermaid
flowchart TD
    A["Dashboard Load"] --> B["Fetch semua proyek"]
    B --> C["User pilih filter kategori"]
    C --> D["User pilih proyek spesifik (multi-select)"]
    D --> E["User buka Advanced Filter"]
    E --> F["Tambah kondisi filter (field, operator, value)"]
    F --> G["Pilih logika AND/OR"]
    G --> H["Evaluasi filter → filteredProjects"]
    H --> I["Re-render: Map, Gantt, Project Cards"]
```

---

## 11. Fitur Utama

### 11.1 WebGIS Map
- **Provider**: OpenStreetMap via Leaflet
- **2 mode symbology**: Status (warna per status) dan Days Remaining (gradasi warna berdasarkan sisa hari)
- **Marker clustering**: Otomatis di zoom rendah, spiderfy di zoom tinggi
- **Custom SVG markers**: Gradient pin dengan lingkaran dalam
- **Delayed blink animation**: Marker merah berkedip untuk proyek delayed
- **Jitter coordinates**: Proyek di lokasi yang sama otomatis saling terpisah sedikit (~33m)
- **Info panel & legend**: Real-time saat hover/klik marker

### 11.2 S-Curve Chart
- **Kalkulasi planned**: Fungsi sigmoid `1 / (1 + e^(-10 * (x - 0.5)))` dinormalisasi ke 0-100%
- **Data actual**: Dari `progress_logs` table
- **Referensi**: Perbandingan planned vs actual pada tanggal log terakhir
- **Deviasi**: Tampilkan selisih dan label "On Track" / "Behind"

### 11.3 Gantt Chart
- **Dashboard Gantt**: Semua proyek dalam satu timeline
- **Project Gantt**: Work items per proyek
- **Sort options**: Start Date, End Date, Status, Duration
- **Freeze column**: Kolom nama proyek tetap saat scroll horizontal
- **Export**: Download sebagai gambar PNG

### 11.4 Kategori Proyek

| Aspek | Kontraktual | Non-Kontraktual |
|-------|-------------|-----------------|
| **Vendor** | Required | Tidak ada |
| **No. Kontrak** | Required | Tidak ada |
| **Nilai Kontrak** | Required | Tidak ada |
| **S-Curve** | ✅ Tampil | ❌ Tidak tampil |
| **Addendum** | ✅ Bisa | ❌ Tidak bisa |
| **Work Items** | ✅ | ✅ |
| **Progress Tracking** | Planned vs Actual | Actual only |
| **Layout Detail** | 2-column (progress + time + contract) | 1-column (simplified) |
| **Warna Aksen** | Biru (primary) | Ungu (purple) |

### 11.5 Auto-Status Transitions

| Dari | Ke | Trigger |
|------|----|---------|
| Upcoming | In Progress | `today >= startDate` (auto saat fetch) |
| In Progress | Done | `actualProgress >= 100%` (auto saat update progress) |
| * | Delayed | Manual oleh user |

---

## 12. Deployment

### 12.1 Render.com (Production)

File konfigurasi: [render.yaml](file:///c:/Stock-Smart/render.yaml)

```yaml
services:
  - type: web
    name: stock-smart
    env: node
    plan: free
    buildCommand: npm ci && npm run build
    startCommand: npm run start
    autoDeploy: true
    envVars:
      - key: NODE_ENV
        value: production
      - key: DATABASE_URL
        sync: false   # Set manual di dashboard Render
```

**Build process:**
1. `npm ci` — Install dependencies
2. `npm run build` → menjalankan `script/build.ts`:
   - Vite build frontend → `dist/public/`
   - esbuild bundle server → `dist/index.cjs`

**Start:** `npm run start` → `NODE_ENV=production node dist/index.cjs`

### 12.2 Prerequisite Database

Aplikasi memerlukan **PostgreSQL** (direkomendasikan Supabase free tier). Schema di-push via:
```bash
npm run db:push   # drizzle-kit push
```

---

## 13. Menjalankan Lokal

### Opsi 1: Quick Start (Supabase) — `jalankan-cepat.bat`

**Prasyarat:** Node.js, `npm install` sudah dijalankan, `.env` sudah diisi `DATABASE_URL` Supabase.

```
jalankan-cepat.bat
```
Langkah:
1. Baca `DATABASE_URL` dari `.env`
2. Cek `node_modules` ada
3. Cek port 5000 tidak dipakai
4. Jalankan `npm run dev`
5. Auto-buka browser ke `http://localhost:5000/login`

### Opsi 2: Full Local (Docker) — `jalankan.bat`

**Prasyarat:** Docker Desktop terinstall dan berjalan, Node.js.

```
jalankan.bat
```
Langkah:
1. Cek Docker daemon
2. `npm install` (jika belum)
3. Buat/start container PostgreSQL (`stocksmart-pg`)
4. Tunggu PostgreSQL ready
5. `npm run db:push` (sync schema)
6. Jalankan `npm run dev`
7. Auto-buka browser ke `http://localhost:5000/login`

### Opsi 3: Manual

```bash
# 1. Install dependencies
npm install

# 2. Buat .env dari .env.example, isi DATABASE_URL

# 3. Push schema ke database
npm run db:push

# 4. Jalankan dev server
npm run dev

# 5. Buka http://localhost:5000
```

---

## 14. Referensi File-by-File

### Server Files

| File | Baris | Deskripsi |
|------|-------|-----------|
| [server/index.ts](file:///c:/Stock-Smart/server/index.ts) | 101 | Server entry. Express setup, middleware, boot sequence. |
| [server/routes.ts](file:///c:/Stock-Smart/server/routes.ts) | 474 | Semua API endpoint handlers + seed database function. |
| [server/storage.ts](file:///c:/Stock-Smart/server/storage.ts) | 296 | DAL — semua database queries (Drizzle ORM). |
| [server/db.ts](file:///c:/Stock-Smart/server/db.ts) | 22 | Database connection setup (pg Pool + Drizzle). |
| [server/auth.ts](file:///c:/Stock-Smart/server/auth.ts) | 103 | JWT login, verify, password verify, auth middleware. |
| [server/vite.ts](file:///c:/Stock-Smart/server/vite.ts) | 59 | Vite dev server middleware integration. |
| [server/static.ts](file:///c:/Stock-Smart/server/static.ts) | 20 | Production static file serving. |

### Client Pages

| File | Baris | Deskripsi |
|------|-------|-----------|
| [pages/Home.tsx](file:///c:/Stock-Smart/client/src/pages/Home.tsx) | 1000 | Dashboard (stats, filters, map, gantt, project cards). |
| [pages/ProjectDetail.tsx](file:///c:/Stock-Smart/client/src/pages/ProjectDetail.tsx) | 939 | Detail proyek (kontraktual & non-kontraktual layout). |
| [pages/LoginPage.tsx](file:///c:/Stock-Smart/client/src/pages/LoginPage.tsx) | 250 | Login dengan animasi underwater. |

### Client Components

| File | Baris | Deskripsi |
|------|-------|-----------|
| [MapComponent.tsx](file:///c:/Stock-Smart/client/src/components/MapComponent.tsx) | 681 | WebGIS map (Leaflet) + symbology + legend + markers. |
| [ProjectDialog.tsx](file:///c:/Stock-Smart/client/src/components/ProjectDialog.tsx) | ~1200 | Dialog create/edit proyek (form dinamis + map picker). |
| [UpdateProgressDialog.tsx](file:///c:/Stock-Smart/client/src/components/UpdateProgressDialog.tsx) | ~700 | Dialog update progress + password bypass. |
| [DashboardGantt.tsx](file:///c:/Stock-Smart/client/src/components/DashboardGantt.tsx) | ~800 | Gantt chart dashboard (semua proyek). |
| [GanttChart.tsx](file:///c:/Stock-Smart/client/src/components/GanttChart.tsx) | ~500 | Gantt chart per proyek (work items). |
| [SCurveChart.tsx](file:///c:/Stock-Smart/client/src/components/SCurveChart.tsx) | ~400 | S-Curve chart (Recharts). |
| [AddAddendumDialog.tsx](file:///c:/Stock-Smart/client/src/components/AddAddendumDialog.tsx) | ~250 | Dialog tambah addendum. |
| [Navigation.tsx](file:///c:/Stock-Smart/client/src/components/Navigation.tsx) | 37 | Navbar (title + logout). |

### Shared Files

| File | Baris | Deskripsi |
|------|-------|-----------|
| [shared/schema.ts](file:///c:/Stock-Smart/shared/schema.ts) | 128 | Database schema (Drizzle) + Zod + TypeScript types. |
| [shared/routes.ts](file:///c:/Stock-Smart/shared/routes.ts) | 181 | API contract (paths, methods, validation schemas). |

---

## 15. Konvensi & Catatan untuk AI Agent

### Naming Conventions

| Aspek | Konvensi | Contoh |
|-------|----------|--------|
| Komponen React | PascalCase | `MapComponent`, `ProjectDialog` |
| Hooks | camelCase dengan prefix `use` | `useProjects`, `useIdleTimeout` |
| API paths | kebab-case | `/api/work-items/:id` |
| DB columns | snake_case | `contract_value`, `start_date` |
| TypeScript types | PascalCase | `Project`, `InsertProject` |
| Files | PascalCase (komponen), camelCase (hooks/utils) | `Home.tsx`, `use-projects.ts` |

### Patterns yang Harus Diikuti

1. **API calls** — Selalu gunakan `authFetch()` dari `queryClient.ts`, JANGAN gunakan `fetch()` langsung.
2. **State mutations** — Gunakan TanStack `useMutation` + `invalidateQueries` untuk update data. Pattern ada di `use-projects.ts`.
3. **Date format** — Database menyimpan semua tanggal sebagai string `YYYY-MM-DD`. Parse dengan `date-fns`.
4. **Status normalization** — Selalu gunakan `normalizeStatus()` untuk compare status. "Completed" = "done".
5. **Category check** — Gunakan `normalizeCategory()`: `"non-kontraktual"` → as-is, selainnya → `"kontraktual"`.
6. **New API endpoint** — Definisikan di `shared/routes.ts`, implementasikan handler di `server/routes.ts`, buat hook di `use-projects.ts`.
7. **UI components** — Gunakan shadcn/ui components dari `components/ui/`. Compose dengan Tailwind classes.
8. **Styling** — Warna utama: biru (`primary`) untuk kontraktual, ungu (`purple-*`) untuk non-kontraktual, merah (`red-*`) untuk delayed.

### Anti-Patterns (Hindari)

- ❌ Jangan buat file SQLite baru atau gunakan `better-sqlite3` — DB sudah pindah ke PostgreSQL
- ❌ Jangan hapus seed data function di `server/routes.ts` — dibutuhkan untuk initial setup
- ❌ Jangan ubah `TOKEN_KEY` di `AuthContext.tsx` tanpa juga mengubah di `queryClient.ts`
- ❌ Jangan tambah CSS framework lain selain Tailwind — sudah ada design system yang established
- ❌ Jangan gunakan `useEffect` untuk data fetching — gunakan `useQuery` dari TanStack

### Known Technical Debt

| Item | Detail |
|------|--------|
| `better-sqlite3` di dependencies | Legacy. Tidak digunakan lagi tapi belum dihapus dari `package.json`. |
| `stocksmart.db` files di root | SQLite files lama. Bisa dihapus. |
| `tmp_*` files di root | Temporary debug files. Bisa dihapus. |
| Status normalization duplikasi | `normalizeStatus()` dan helper functions didefinisikan terpisah di `Home.tsx`, `ProjectDetail.tsx`, dan `MapComponent.tsx`. Seharusnya di satu utility file. |
| `ProjectTimeline.tsx` | Komponen disabled (di-comment import di `ProjectDetail.tsx`). Bisa dihapus jika sudah tidak dibutuhkan. |

---

> [!NOTE]
> Dokumen ini dibuat berdasarkan analisis codebase pada 29 Maret 2026. Pastikan untuk memverifikasi terhadap kode aktual karena aplikasi ini terus berkembang.
