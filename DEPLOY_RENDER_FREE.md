# 🚀 Panduan Deploy — Render.com + Supabase (Gratis)

Panduan lengkap untuk men-deploy aplikasi **Stock-Smart (Monitoring Seaweed Project)** ke internet secara gratis menggunakan Render (hosting) dan Supabase (database PostgreSQL cloud).

---

## Prasyarat

Sebelum mulai, pastikan Anda sudah memiliki:
- [ ] Akun **GitHub** — [github.com](https://github.com)
- [ ] Akun **Render** — [render.com](https://render.com) (daftar gratis)
- [ ] Akun **Supabase** — [supabase.com](https://supabase.com) (daftar gratis)
- [ ] `git` sudah terinstall di komputer Anda

---

## TAHAP 1 — Persiapkan Repository GitHub

### 1.1 Inisialisasi Git (jika belum)

Buka terminal di folder `c:\Stock-Smart` dan jalankan:

```bash
git init
git add .
git commit -m "Initial commit"
```

### 1.2 Buat Repository di GitHub

1. Buka [github.com/new](https://github.com/new)
2. Isi **Repository name**, contoh: `stock-smart`
3. Set ke **Private** (direkomendasikan karena berisi kode produksi)
4. Klik **Create repository**

### 1.3 Push Kode ke GitHub

Salin perintah yang diberikan GitHub, kurang lebih:

```bash
git remote add origin https://github.com/<username-anda>/stock-smart.git
git branch -M main
git push -u origin main
```

> ✅ Pastikan file `.env` **tidak ikut ter-commit** (sudah aman karena ada di `.gitignore`)

---

## TAHAP 2 — Siapkan Database di Supabase

### 2.1 Buat Project Baru di Supabase (Lewati jika sudah ada)

> **Catatan:** Jika Anda sudah memiliki project Supabase yang dikonfigurasi untuk aplikasi ini (seperti yang ada di `.env` lokal Anda), Anda bisa melewati langkah 2.1 hingga 2.3 dan langsung menuju **Tahap 3**.

1. Login ke [supabase.com](https://supabase.com) → klik **New Project**
2. Isi:
   - **Organization**: pilih atau buat organisasi Anda
   - **Project name**: `stock-smart`
   - **Database Password**: buat password yang kuat — **catat ini!**
   - **Region**: pilih `Southeast Asia (Singapore)` untuk latensi terbaik dari Indonesia
3. Klik **Create new project** dan tunggu sekitar 1-2 menit

### 2.2 Ambil Connection String

1. Di dashboard Supabase, klik ikon **Database** (🗄️) di sidebar kiri
2. Pilih menu **Connect** (atau **Connection Pooling** / **Connection string**)
3. Pilih mode: **Transaction** (untuk Render free tier — penting!)
4. Salin **connection string** yang formatnya seperti ini:

```
postgresql://postgres.<project-ref>:<password>@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=no-verify
```

> ⚠️ Ganti `<password>` dengan password database yang Anda buat di langkah 2.1

### 2.3 Jalankan Migrasi Skema Database

Di komputer Anda, ubah file `.env` untuk sementara menggunakan connection string Supabase tersebut, lalu jalankan:

```bash
npm run db:push
```

Perintah ini akan membuat semua tabel (`projects`, `progress_logs`, `work_items`, `project_addendums`, `project_events`) di Supabase secara otomatis.

> Setelah migrasi selesai, kembalikan `.env` ke nilai semula jika Anda masih perlu development lokal.

---

## TAHAP 3 — Siapkan Nilai Environment Variables

Aplikasi ini membutuhkan 4 environment variables. Siapkan nilainya terlebih dahulu sebelum deploy.

### 3.1 `DATABASE_URL`

Connection string Supabase dari Tahap 2.2.

### 3.2 `ADMIN_USERNAME`

Username untuk login ke aplikasi. Gunakan: `admin` (atau ganti sesuai keinginan).

### 3.3 `ADMIN_PASSWORD_HASH` — Generate bcrypt hash

Password **tidak boleh** disimpan sebagai teks biasa. Harus dibuat bcrypt hash-nya terlebih dahulu.

Cara membuat hash bcrypt dari password Anda (misal password: `RahasiaSaya123`):

**Opsi A — via Node.js di terminal:**
```bash
node -e "const b=require('bcryptjs'); b.hash('RahasiaSaya123', 10).then(h => console.log(h))"
```

**Opsi B — via website online:**
Buka [bcrypt.online](https://bcrypt.online/), masukkan password, set cost factor 10, klik Generate.

Hasilnya berupa string panjang seperti:
```
$2b$10$q702eGYTFzFUg0bbM57Zv.EOKLNoNiUTLBZPVpC9rNI52.UvJKm/.
```

> ⚠️ Simpan password aslinya di tempat aman. Setelah di-hash, Anda tidak bisa melihat password aslinya lagi dari hash.

### 3.4 `JWT_SECRET`

String acak panjang untuk menandatangani token JWT. Buat dengan perintah:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Hasilnya contoh: `a3f8b2c9d1e4f7g0h5i2j8k1l6m3n9o4p7q0r2s5t8u1v4w7x0y3z6`

---

## TAHAP 4 — Deploy di Render.com

### 4.1 Buat Web Service via Blueprint

1. Login ke [render.com](https://render.com)
2. Klik tombol **New +** di navbar atas
3. Pilih **Blueprint**
4. Klik **Connect a repository** → hubungkan akun GitHub Anda
5. Cari dan pilih repository `stock-smart`
6. Render akan otomatis mendeteksi file `render.yaml` di root repo
7. Klik **Apply** / **Deploy Blueprint**

### 4.2 Isi Environment Variables

Setelah Blueprint selesai dibuat, Render akan meminta Anda mengisi env var yang belum ada nilainya:

> Render akan menunjukkan form untuk `DATABASE_URL` (karena di `render.yaml` di-set `sync: false`)

Isi nilai-nilai berikut di dashboard Render → **Environment**:

| Key | Value |
|-----|-------|
| `DATABASE_URL` | Connection string Supabase Anda |
| `ADMIN_USERNAME` | `admin` (atau username pilihan Anda) |
| `ADMIN_PASSWORD_HASH` | Hash bcrypt dari Tahap 3.3 |
| `JWT_SECRET` | String random dari Tahap 3.4 |

Klik **Save Changes** → Render akan otomatis trigger deploy ulang.

### 4.3 Pantau Progress Build

1. Klik tab **Logs** di dashboard service Anda
2. Anda akan melihat proses build: `npm ci && npm run build`
3. Setelah build selesai, Render akan menjalankan `npm run start`
4. Jika berhasil, log akan menampilkan: `Server running on port 10000` (Render menggunakan port 10000)

> ⏱️ Proses build pertama memakan waktu 3-7 menit.

### 4.4 Akses Aplikasi

Setelah status menjadi **Live**, URL aplikasi Anda tersedia di bagian atas dashboard:

```
https://stock-smart.onrender.com
```

(nama domain mengikuti nama service di `render.yaml`)

---

## TAHAP 5 — Verifikasi Setelah Deploy

Lakukan pengecekan berikut setelah berhasil deploy:

- [ ] Buka URL aplikasi → halaman login muncul
- [ ] Login dengan username dan password yang telah Anda set
- [ ] Dashboard terbuka, peta WebGIS tampil
- [ ] Coba tambah proyek baru → tersimpan ke database Supabase
- [ ] Coba update progress → data terupdate
- [ ] Buka kembali URL di browser/tab baru → data masih ada (persistent)

---

## TAHAP 6 — Update Kode (Redeploy Otomatis)

Setelah aplikasi live, alur kerja pengembangan selanjutnya adalah:

```bash
# Edit kode seperti biasa, lalu:
git add .
git commit -m "Deskripsi perubahan"
git push origin main
```

Render secara otomatis mendeteksi push ke branch `main` dan trigger build + deploy baru (`autoDeploy: true` di `render.yaml`).

---

## Catatan Penting — Plan Gratis Render

| Hal | Detail |
|-----|--------|
| **Spin down** | Service gratis akan mati otomatis setelah **15 menit tidak ada request** |
| **Cold start** | Saat pertama dibuka setelah mati, butuh **~30-60 detik** untuk bangun |
| **Data** | Data aman di Supabase (cloud persistent), tidak hilang saat spin down |
| **Build time** | 400 jam build gratis per bulan (lebih dari cukup) |
| **Bandwidth** | 100 GB/bulan gratis |
| **Upgrade** | Bayar $7/bulan untuk menghilangkan spin down (always-on) |

---

## Troubleshooting Umum

### ❌ Build gagal: `Cannot find module`
**Solusi**: Pastikan semua dependency ada di `dependencies` (bukan hanya `devDependencies`) di `package.json`.

### ❌ Server crash: `DATABASE_URL is not set`
**Solusi**: Cek env var di dashboard Render → Environment. Pastikan `DATABASE_URL` sudah terisi dan klik Save.

### ❌ Login gagal: `Username atau password salah`
**Solusi**: Pastikan `ADMIN_PASSWORD_HASH` adalah bcrypt hash yang valid (dimulai dengan `$2b$`), dan `ADMIN_USERNAME` sudah sesuai.

### ❌ Halaman kosong / 404 setelah login
**Solusi**: Database belum punya tabel. Jalankan `npm run db:push` dari lokal dengan `DATABASE_URL` yang mengarah ke Supabase.

### ❌ Aplikasi lambat saat pertama dibuka
**Ini normal** — ini adalah cold start dari plan gratis. Tunggu 30-60 detik.
