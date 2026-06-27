# 🚀 Panduan Deploy — Koyeb (Gratis, Tanpa Kartu Kredit)

Panduan lengkap untuk men-deploy aplikasi **Stock-Smart (Monitoring Seaweed Project)** ke internet secara gratis menggunakan Koyeb (hosting) dan Supabase (database PostgreSQL cloud).

## Kenapa Koyeb?

| Keunggulan | Detail |
|---|---|
| 💳 **Tanpa kartu kredit** | Cukup daftar dengan akun GitHub |
| ⚡ **Always-on** | Tidak ada *cold start / spin down* seperti Render gratis |
| 🔄 **Auto-deploy** | Setiap `git push` ke GitHub otomatis ter-deploy ulang |
| 🌏 **Global CDN** | Edge network untuk performa cepat dari Indonesia |
| 🆓 **Free tier** | 1 web service, 512 MB RAM, cukup untuk aplikasi ini |

---

## Prasyarat

Sebelum mulai, pastikan Anda sudah memiliki:
- [x] Repository **GitHub** berisi kode Stock-Smart (sudah di-push)
- [x] Database **Supabase** sudah aktif dan memiliki tabel
- [ ] Akun **Koyeb** — [koyeb.com](https://www.koyeb.com) (daftar gratis via GitHub)
- [x] 4 Environment Variables sudah disiapkan (lihat Tahap 1)

---

## TAHAP 1 — Siapkan Environment Variables

Sama seperti pada Render, Anda membutuhkan 4 kunci berikut. Jika sudah punya dari file `.env` lokal, Anda bisa langsung copy-paste nilainya.

| Nama Variabel | Kegunaan | Contoh Nilai |
|---|---|---|
| `DATABASE_URL` | Alamat koneksi Supabase | `postgresql://postgres.xxx:yyy@...supabase.com:6543/postgres` |
| `ADMIN_USERNAME` | Nama user login | `admin` |
| `ADMIN_PASSWORD_HASH` | Password terenkripsi (bcrypt) | `$2b$10$X7a...` |
| `JWT_SECRET` | Kunci pengaman sesi | `7d9f...` (64 karakter acak) |

> Jika belum punya, lihat **Tahap 3** pada file `DEPLOY_RENDER_FREE.md` untuk cara membuatnya.

---

## TAHAP 2 — Daftar Akun Koyeb

1. Buka [koyeb.com](https://www.koyeb.com)
2. Klik **Sign Up** atau **Get Started for Free**
3. Pilih **Continue with GitHub** (cara termudah dan tanpa kartu kredit)
4. Berikan izin akses ke repository GitHub Anda
5. Setelah berhasil masuk, Anda akan dibawa ke **Koyeb Dashboard**

---

## TAHAP 3 — Buat Web Service

### 3.1 Mulai Buat Service

1. Di Dashboard Koyeb, klik tombol **Create Web Service**
2. Pilih **GitHub** sebagai sumber deployment
3. Pilih repository **seaweedprojectmonitor** (atau nama repo Anda)
4. Pilih branch: **main**

### 3.2 Konfigurasi Build

Koyeb biasanya mendeteksi otomatis bahwa ini adalah proyek Node.js. Pastikan pengaturan berikut sudah benar:

| Pengaturan | Nilai |
|---|---|
| **Builder** | Buildpack (otomatis) |
| **Build command** | `npm ci && npm run build` |
| **Run command** | `npm start` |
| **Port** | `5000` |

> **Catatan tentang Port:**
> Aplikasi Stock-Smart berjalan di port `5000` secara default. Pastikan Anda mengatur port di Koyeb ke `5000` agar Koyeb tahu ke mana harus mengarahkan traffic.

### 3.3 Tambahkan Environment Variables

Scroll ke bagian **Environment variables**, lalu klik **Add variable** untuk setiap kunci berikut:

```
Key: NODE_ENV          → Value: production
Key: DATABASE_URL      → Value: (URL Supabase Anda)
Key: ADMIN_USERNAME    → Value: admin
Key: ADMIN_PASSWORD_HASH → Value: (Hash bcrypt Anda)
Key: JWT_SECRET        → Value: (String acak 64 karakter)
```

> [!IMPORTANT]
> Pastikan **tidak ada spasi** di awal atau akhir setiap nilai yang Anda masukkan.

### 3.4 Konfigurasi Service

| Pengaturan | Nilai |
|---|---|
| **Service name** | `stock-smart` |
| **Instance type** | **Free** (pastikan ini terpilih!) |
| **Region** | Pilih yang terdekat (misal: `fra` untuk Frankfurt, atau yang tersedia di free tier) |

### 3.5 Deploy!

1. Review semua pengaturan
2. Klik **Deploy**
3. Koyeb akan mulai proses build dari kode GitHub Anda

---

## TAHAP 4 — Pantau Progress Build

1. Setelah klik Deploy, Anda akan dibawa ke halaman **Deployment Logs**
2. Proses build pertama memakan waktu sekitar **3-7 menit**
3. Anda akan melihat log seperti:
   ```
   -----> Installing node modules
   -----> Building application
   -----> Starting application
   ```
4. Jika berhasil, status service akan berubah menjadi **Healthy** ✅

---

## TAHAP 5 — Akses Aplikasi

Setelah status menjadi **Healthy**, URL aplikasi Anda akan muncul di bagian atas dashboard:

```
https://stock-smart-<kode-unik>.koyeb.app
```

1. Klik URL tersebut → halaman login akan muncul
2. Login menggunakan username dan password yang telah Anda set

---

## TAHAP 6 — Verifikasi Setelah Deploy

Lakukan pengecekan berikut:

- [ ] Buka URL aplikasi → halaman login muncul
- [ ] Login dengan username dan password yang telah di-set
- [ ] Dashboard terbuka, peta WebGIS tampil
- [ ] Coba tambah proyek baru → data tersimpan
- [ ] Coba update progress → data terupdate
- [ ] Refresh halaman → data masih ada (persistent)

---

## TAHAP 7 — Update Kode (Redeploy Otomatis)

Setiap kali Anda melakukan perubahan kode:

```bash
# Edit kode di lokal seperti biasa, lalu:
git add .
git commit -m "Deskripsi perubahan"
git push origin main
```

Koyeb akan **otomatis** mendeteksi push baru dan melakukan build + deploy ulang. Anda bisa memantau prosesnya di tab **Deployments** pada dashboard Koyeb.

---

## Catatan Penting — Free Tier Koyeb

| Hal | Detail |
|---|---|
| **Always-on** | Service gratis di Koyeb **tidak mati** saat idle (tidak ada cold start!) |
| **Instance** | 1 service gratis, 512 MB RAM, 0.1 vCPU |
| **Auto-deploy** | Otomatis deploy setiap push ke branch `main` |
| **Domain** | Subdomain gratis `*.koyeb.app` (bisa custom domain jika punya) |
| **Data** | Data aman di Supabase, tidak tergantung pada Koyeb |
| **Bandwidth** | 100 GB/bulan gratis |

---

## Troubleshooting Umum

### ❌ Build gagal: `Cannot find module`
**Solusi**: Pastikan semua dependency ada di `dependencies` (bukan hanya `devDependencies`) di `package.json`.

### ❌ Build gagal: `npm start` error
**Solusi**: Pastikan script `start` di `package.json` sudah benar: `"start": "NODE_ENV=production node dist/index.cjs"`.

### ❌ Service status: Unhealthy
**Solusi**: Cek apakah port yang dikonfigurasi di Koyeb sesuai dengan port aplikasi (`5000`). Cek juga apakah `DATABASE_URL` sudah terisi dengan benar.

### ❌ Login gagal: Username atau password salah
**Solusi**: Pastikan `ADMIN_PASSWORD_HASH` adalah bcrypt hash yang valid (dimulai dengan `$2b$`), dan `ADMIN_USERNAME` sudah sesuai.

### ❌ Halaman kosong / error setelah login
**Solusi**: Database belum punya tabel. Jalankan `npm run db:push` dari komputer lokal Anda dengan `DATABASE_URL` yang mengarah ke Supabase.

### ❌ Koyeb mendeteksi port yang salah
**Solusi**: Di dashboard Koyeb, buka pengaturan service → pastikan port diatur ke `5000` (bukan 8080 atau 3000).
