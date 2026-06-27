# 🌐 Panduan Deploy — Cloudflare Tunnel (Gratis, dari Laptop Sendiri)

Panduan untuk mengekspos aplikasi **Stock-Smart** yang berjalan di komputer/laptop Anda agar bisa diakses dari internet, menggunakan Cloudflare Tunnel secara **gratis**.

## Konsep Cloudflare Tunnel

Berbeda dengan Koyeb atau Render yang meng-*hosting* kode Anda di server mereka, Cloudflare Tunnel bekerja dengan prinsip yang berbeda:

```
Internet → Cloudflare Edge → Terowongan Aman → Laptop Anda (localhost:5000)
```

**Singkatnya:** Aplikasi tetap berjalan di laptop Anda, tapi orang dari luar bisa mengaksesnya lewat URL publik yang disediakan Cloudflare.

### Kapan Menggunakan Ini?

| Cocok untuk | Tidak cocok untuk |
|---|---|
| ✅ Demo ke atasan/rekan kerja | ❌ Website yang harus online 24/7 |
| ✅ Testing dari HP atau perangkat lain | ❌ Laptop sering dimatikan |
| ✅ Menghindari biaya hosting sepenuhnya | ❌ Banyak pengguna mengakses bersamaan |
| ✅ Development + sharing sekaligus | ❌ Performa kritis (latency tinggi) |

> [!WARNING]
> **Syarat Utama:** Laptop/komputer Anda **harus menyala dan terhubung internet** agar website bisa diakses. Jika laptop mati atau koneksi putus, website akan ikut tidak bisa diakses.

---

## Prasyarat

- [x] Aplikasi Stock-Smart sudah bisa dijalankan di localhost (`npm run dev`)
- [x] Database Supabase sudah aktif
- [ ] Akun **Cloudflare** — [dash.cloudflare.com](https://dash.cloudflare.com) (daftar gratis)

---

## OPSI A — Quick Tunnel (Tanpa Domain, Paling Cepat) ⚡

Cara ini paling mudah dan cepat. Anda **tidak perlu punya domain sendiri**, tapi URL yang diberikan akan berubah setiap kali Anda menjalankan ulang tunnel.

### Langkah 1: Install `cloudflared`

Buka PowerShell sebagai Administrator, lalu jalankan:

```powershell
winget install --id Cloudflare.cloudflared
```

Setelah selesai, tutup dan buka ulang PowerShell. Verifikasi dengan:

```powershell
cloudflared --version
```

Jika muncul versi (contoh: `cloudflared version 2025.x.x`), instalasi berhasil.

### Langkah 2: Jalankan Aplikasi di Localhost

Buka terminal pertama dan jalankan aplikasi seperti biasa:

```powershell
cd c:\Stock-Smart
npm run dev
```

Pastikan aplikasi berjalan di `http://localhost:5000`.

### Langkah 3: Buat Quick Tunnel

Buka **terminal kedua** (jangan tutup yang pertama), lalu jalankan:

```powershell
cloudflared tunnel --url http://localhost:5000
```

Setelah beberapa detik, akan muncul output seperti:

```
+--------------------------------------------------------------------------------------------+
|  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
|  https://random-words-here.trycloudflare.com                                               |
+--------------------------------------------------------------------------------------------+
```

### Langkah 4: Akses dari Mana Saja

Salin URL `https://random-words-here.trycloudflare.com` dan:
- Buka di browser HP Anda
- Kirim ke rekan kerja via WhatsApp
- Akses dari perangkat mana pun yang terhubung internet

> [!TIP]
> **URL akan berubah** setiap kali Anda menjalankan ulang perintah `cloudflared tunnel`. Jika ingin URL tetap (permanen), gunakan **Opsi B** di bawah.

### Langkah 5: Hentikan Tunnel

Untuk menghentikan tunnel, tekan `Ctrl + C` di terminal yang menjalankan `cloudflared`.

---

## OPSI B — Named Tunnel + Custom Domain (URL Permanen) 🔒

Cara ini memberikan URL permanen (contoh: `https://monitor.domainanda.com`), tapi memerlukan domain sendiri yang di-manage oleh Cloudflare.

### Prasyarat Tambahan
- [ ] **Domain sendiri** (beli di Namecheap, Niagahoster, dll. — mulai dari Rp 15.000/tahun untuk domain `.my.id`)
- [ ] Domain sudah dipindahkan nameserver-nya ke Cloudflare

### Langkah 1: Install & Login

```powershell
# Install (jika belum)
winget install --id Cloudflare.cloudflared

# Login ke akun Cloudflare
cloudflared tunnel login
```

Browser akan terbuka. Login ke Cloudflare dan pilih domain Anda. Sebuah file sertifikat (`cert.pem`) akan tersimpan otomatis di komputer.

### Langkah 2: Buat Named Tunnel

```powershell
cloudflared tunnel create stock-smart
```

Catat **Tunnel ID** yang muncul (contoh: `a1b2c3d4-e5f6-7890-abcd-ef1234567890`).

Sebuah file kredensial JSON akan dibuat di folder:
```
C:\Users\<NamaAnda>\.cloudflared\a1b2c3d4-e5f6-7890-abcd-ef1234567890.json
```

### Langkah 3: Buat File Konfigurasi

Buat file `config.yml` di folder `C:\Users\<NamaAnda>\.cloudflared\`:

```yaml
tunnel: a1b2c3d4-e5f6-7890-abcd-ef1234567890
credentials-file: C:\Users\<NamaAnda>\.cloudflared\a1b2c3d4-e5f6-7890-abcd-ef1234567890.json

ingress:
  - hostname: monitor.domainanda.com
    service: http://localhost:5000
  - service: http_status:404
```

> Ganti `monitor.domainanda.com` dengan subdomain pilihan Anda dan ganti `<NamaAnda>` dengan nama folder user Windows Anda.

### Langkah 4: Arahkan DNS

```powershell
cloudflared tunnel route dns stock-smart monitor.domainanda.com
```

Perintah ini akan otomatis membuat record CNAME di Cloudflare DNS.

### Langkah 5: Jalankan Tunnel

```powershell
# Terminal 1: Jalankan aplikasi
cd c:\Stock-Smart
npm run dev

# Terminal 2: Jalankan tunnel
cloudflared tunnel run stock-smart
```

Sekarang `https://monitor.domainanda.com` akan mengarah ke aplikasi di laptop Anda!

### Langkah 6 (Opsional): Jalankan sebagai Windows Service

Agar tunnel berjalan otomatis saat komputer dinyalakan (tanpa perlu buka terminal):

```powershell
# Jalankan PowerShell sebagai Administrator
cloudflared service install
```

---

## Perbandingan Quick Tunnel vs Named Tunnel

| Fitur | Quick Tunnel (Opsi A) | Named Tunnel (Opsi B) |
|---|---|---|
| **Kecepatan setup** | ⚡ 2 menit | 🕐 15-30 menit |
| **Perlu domain?** | ❌ Tidak | ✅ Ya |
| **URL tetap?** | ❌ Berubah setiap restart | ✅ Permanen |
| **Cocok untuk** | Demo cepat, testing | Penggunaan rutin |
| **Biaya** | Gratis 100% | Gratis (kecuali biaya domain) |

---

## Alur Kerja Harian dengan Cloudflare Tunnel

Setiap hari ketika Anda ingin "menghidupkan" website:

```
1. Nyalakan laptop
2. Buka Terminal 1 → jalankan: npm run dev
3. Buka Terminal 2 → jalankan: cloudflared tunnel --url http://localhost:5000
4. Salin URL dan bagikan
5. Selesai bekerja? Tekan Ctrl+C di kedua terminal
```

---

## Troubleshooting Umum

### ❌ `cloudflared: command not found`
**Solusi**: Tutup dan buka ulang PowerShell setelah instalasi. Atau coba jalankan dari path lengkap: `C:\Program Files\cloudflared\cloudflared.exe`.

### ❌ Tunnel berjalan tapi halaman tidak muncul
**Solusi**: Pastikan aplikasi sudah berjalan di `http://localhost:5000` sebelum menjalankan tunnel. Cek juga apakah port `5000` yang benar (bukan `5173`).

> [!IMPORTANT]
> Gunakan port `5000` (server Express), **bukan** port `5173` (Vite dev HMR). Port `5000` adalah server utama yang melayani API sekaligus halaman web.

### ❌ Quick Tunnel sangat lambat
**Solusi**: Ini normal karena traffic harus melewati jalur: `HP pengguna → Cloudflare Edge → Internet Indonesia → Laptop Anda`. Pastikan koneksi internet Anda stabil dan cepat (minimal 10 Mbps upload).

### ❌ Website mati saat laptop di-sleep
**Solusi**: Ubah pengaturan **Power & Sleep** di Windows agar laptop tidak otomatis tidur:
1. Buka **Settings → System → Power & battery**
2. Set **Screen and sleep** → **Never** (saat dicolok charger)

---

## Ringkasan: Koyeb vs Cloudflare Tunnel

| Aspek | Koyeb | Cloudflare Tunnel |
|---|---|---|
| **Laptop harus nyala?** | ❌ Tidak | ✅ Ya |
| **Kartu kredit?** | ❌ Tidak | ❌ Tidak |
| **Online 24/7?** | ✅ Ya | ⚠️ Tergantung laptop |
| **Kecepatan setup** | 🕐 10-15 menit | ⚡ 2 menit (Quick) |
| **Biaya** | Gratis | Gratis |
| **Terbaik untuk** | Produksi / Demo permanen | Demo cepat / Development |
