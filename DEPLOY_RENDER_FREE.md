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

### 2.3 Auto-Migrasi Skema Database

Kabar baik! Anda **tidak perlu menjalankan migrasi secara manual**. Kami telah mengatur agar perintah `npm run db:push` dijalankan secara otomatis setiap kali Anda men-deploy ke Render. Semua tabel akan dibuat otomatis di Supabase saat proses build di server berjalan.

---

## TAHAP 3 — Siapkan Nilai Environment Variables

Aplikasi ini tidak menyimpan password atau alamat database langsung di dalam kode demi keamanan. Anda harus menyiapkan 4 nilai (kunci) berikut untuk dimasukkan ke dashboard Render nanti.

### 📋 Checklist Variabel
| Nama Variabel | Kegunaan | Sumber / Cara Buat |
|---------------|----------|-------------------|
| `DATABASE_URL` | Alamat koneksi ke Supabase | Dashboard Supabase (Tahap 2.2) |
| `ADMIN_USERNAME` | Nama user untuk login | Tentukan sendiri (contoh: `admin`) |
| `ADMIN_PASSWORD_HASH` | Password terenkripsi | Generate via Node.js atau Online |
| `JWT_SECRET` | Kunci keamanan sesi login | Generate via Node.js |

---

### 3.1 `DATABASE_URL` (Pondasi Data)

Pastikan Anda menggunakan connection string dari Supabase dengan format **Transaction Mode** (Port 6543) karena Render plan gratis sering memutus koneksi jika tidak dipooling.

*   **Format:** `postgresql://postgres.<ID-PROYEK>:<PASSWORD-DB>@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=no-verify`
*   **Penting:** Jangan lupa ganti `<PASSWORD-DB>` dengan password yang Anda buat saat membuat proyek Supabase di Tahap 2.1.

### 3.2 `ADMIN_USERNAME` (Nama Pengguna)

Ini adalah username yang akan Anda ketik di halaman login.
*   **Contoh:** `admin`, `superadmin`, atau nama Anda sendiri.
*   **Aturan:** Hindari penggunaan spasi.

### 3.3 `ADMIN_PASSWORD_HASH` (Kunci Rahasia)

Sistem keamanan kami **tidak menyimpan password asli**. Kami hanya menyimpan "sidik jari" digitalnya yang disebut **bcrypt hash**.

#### Cara Membuat Hash:
1.  Tentukan password yang Anda inginkan (misal: `PadiSubur2024`).
2.  Buka terminal/CMD di komputer Anda, lalu jalankan perintah ini:
    ```bash
    node -e "const b=require('bcryptjs'); b.hash('PASSWORD_ANDA_DI_SINI', 10).then(h => console.log(h))"
    ```
    *(Ganti `PASSWORD_ANDA_DI_SINI` dengan password pilihan Anda)*.
3.  Hasilnya akan muncul seperti ini: `$2b$10$X7a...`. **Salin seluruh string ini.**

> [!TIP]
> Hash yang valid selalu dimulai dengan `$2b$10$`. Jika hasilnya tidak diawali itu, ulangi langkahnya.

### 3.4 `JWT_SECRET` (Pengaman Sesi)

Ini adalah string acak yang digunakan server untuk memastikan token login tidak dipalsukan.

#### Cara Membuat Secret:
Jalankan perintah ini di terminal Anda:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Hasilnya akan berupa 64 karakter acak. Contoh: `7d9f...`. Salin dan simpan.

---

> [!IMPORTANT]
> **Tips Penting:**
> Saat memasukkan variabel ini di Render nanti:
> 1. Pastikan **tidak ada spasi** di awal atau di akhir nilai yang Anda masukkan.
> 2. Simpan nilai-nilai ini di Notepad sementara di komputer Anda agar mudah di-copy-paste saat di Tahap 4.2.

---

## TAHAP 4 — Deploy di Render.com

Ada dua cara untuk deploy. Jika Anda diminta memasukkan kartu kredit saat menggunakan cara Blueprint, gunakan **Cara B (Manual)** yang 100% tidak memerlukan kartu kredit.

### Cara A — Menggunakan Blueprint (Sangat Direkomendasikan!) 🌟
*Cara ini paling mudah karena file `render.yaml` sudah kami konfigurasikan secara penuh untuk Anda.*
1. Login ke [render.com](https://render.com) → **New +** → **Blueprint**.
2. Hubungkan repository GitHub Anda.
3. Klik **Apply**. Render akan otomatis membaca file `render.yaml` dan membuatkan layanan webnya.
4. Anda akan diminta untuk mengisi nilai Environment Variables (`DATABASE_URL`, `JWT_SECRET`, dll). Isi dengan nilai yang sudah Anda siapkan di Tahap 3.

### Cara B — Web Service Manual
*Gunakan ini jika Anda lebih suka mengatur semuanya satu per satu secara manual.*

1.  Di Dashboard Render, klik **New +** → **Web Service**.
2.  Pilih repository **seaweedprojectmonitor**.
3.  Konfigurasi Dasar:
    *   **Name:** `stock-smart`
    *   **Region:** `Singapore` (ap-southeast-1)
    *   **Branch:** `main`
    *   **Language:** `Node` (Pastikan menggunakan Node versi terbaru)
4.  Pengaturan Build & Start:
    *   **Build Command:** `npm ci --legacy-peer-deps && npm run build && npm run db:push`
    *   **Start Command:** `npm start`
5.  Pilih Paket:
    *   Pastikan memilih **Free ($0/month)**.
6.  Klik tombol **Advanced** (Penting!), lalu klik **Add Environment Variable** untuk memasukkan 4 kunci:
    *   `DATABASE_URL` : (URL Supabase dari Tahap 3.1)
    *   `ADMIN_USERNAME` : `admin`
    *   `ADMIN_PASSWORD_HASH` : (Hasil Hash dari Tahap 3.3)
    *   `JWT_SECRET` : (String acak dari Tahap 3.4)
7.  Klik **Create Web Service**.

---

### 4.2 Pantau Progress Build

1. Klik tab **Logs** di dashboard service Anda
2. Anda akan melihat proses instalasi dan build yang diakhiri dengan auto-migrasi database (`npm run db:push`)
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

### ❌ Halaman kosong / 404 setelah login / Tabel Tidak Ditemukan
**Solusi**: Proses `npm run db:push` mungkin gagal saat build. Periksa Log di dashboard Render. Pastikan URL Supabase Anda valid, menggunakan port 6543, dan ditambahkan parameter `?sslmode=no-verify`.

### ❌ Aplikasi lambat saat pertama dibuka
**Ini normal** — ini adalah cold start dari plan gratis. Tunggu 30-60 detik.
