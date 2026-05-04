# Migrasi ke Supabase (Postgres)

Dokumen ini untuk migrasi backend/database dari SQLite ke Supabase Postgres.

## Perubahan Kode yang Sudah Disiapkan

- `shared/schema.ts` sudah dipindah ke `drizzle-orm/pg-core`.
- `server/db.ts` sekarang memakai `drizzle-orm/node-postgres` + `pg`.
- `drizzle.config.ts` sekarang memakai dialect `postgresql` dan membaca `DATABASE_URL`.

## 1) Ambil Connection String Supabase

1. Buka Supabase Project.
2. Masuk ke `Project Settings` -> `Database`.
3. Ambil `Connection string` format URI.
4. Pastikan ada `?sslmode=require` di akhir.

Contoh:

```env
DATABASE_URL=postgresql://postgres:<PASSWORD>@db.<PROJECT-REF>.supabase.co:5432/postgres?sslmode=require
```

## 2) Set Environment Variable

### Lokal (PowerShell sementara)

```powershell
$env:DATABASE_URL="postgresql://postgres:<PASSWORD>@db.<PROJECT-REF>.supabase.co:5432/postgres?sslmode=require"
```

### Deploy (Render/Platform lain)

Tambahkan env var `DATABASE_URL` di dashboard service.

## 3) Buat Tabel di Supabase

Jalankan:

```bash
npm run db:push
```

Ini akan membuat/menyesuaikan tabel berdasarkan schema Drizzle Postgres terbaru.

## 4) Jalankan Aplikasi

```bash
npm run dev
```

atau production:

```bash
npm run build
npm run start
```

## 5) Catatan Data Lama

- Data SQLite lama **tidak otomatis pindah**.
- Untuk import data lama, lakukan export dari SQLite lalu insert ke Postgres (script migrasi data terpisah).
