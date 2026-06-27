# Panduan Mengakses Stock-Smart via Jaringan LAN (Wi-Fi Lokal)

Aplikasi **Stock-Smart** secara default sudah dikonfigurasi untuk menerima koneksi dari perangkat lain selama perangkat tersebut berada di **jaringan Wi-Fi atau LAN yang sama**. 

Hal ini sangat berguna jika Anda ingin melakukan presentasi, UAT (User Acceptance Testing) melalui HP/Tablet, atau mengizinkan rekan kerja di satu kantor melihat aplikasi tanpa harus melakukan *cloud deployment*.

Berikut adalah langkah-langkah untuk mengakses aplikasi dari perangkat lain:

## Langkah 1: Pastikan Jaringan Sama
Pastikan PC/Laptop yang menjalankan aplikasi (Host) dan perangkat lain (HP/Tablet/Laptop klien) terhubung ke **jaringan Wi-Fi atau LAN yang sama**.

## Langkah 2: Cari IP Address Komputer (Host)
Anda perlu mengetahui IP Address komputer yang menjalankan aplikasi Stock-Smart.

**Di Windows:**
1. Tekan tombol `Windows + R` di keyboard, ketik `cmd`, lalu tekan Enter.
2. Di jendela Command Prompt yang terbuka, ketik perintah berikut dan tekan Enter:
   ```cmd
   ipconfig
   ```
3. Cari bagian **Wireless LAN adapter Wi-Fi** (jika pakai Wi-Fi) atau **Ethernet adapter** (jika pakai kabel LAN).
4. Catat angka pada baris **IPv4 Address**. 
   *Contoh: `192.168.1.15` atau `10.0.0.5`*

## Langkah 3: Jalankan Aplikasi Stock-Smart
Jalankan server aplikasi di komputer Host seperti biasa:
1. Buka terminal/Powershell di folder `c:\Stock-Smart`.
2. Jalankan perintah:
   ```bash
   npm run dev
   ```
   *(Atau Anda bisa menggunakan file `jalankan-cepat.bat`)*
3. Tunggu hingga muncul tulisan `serving on port 5000`. Server aplikasi sudah dikonfigurasi secara internal (listen pada `0.0.0.0`) sehingga bisa menerima koneksi dari luar localhost.

## Langkah 4: Akses dari Perangkat Lain
1. Buka browser (Chrome, Safari, Firefox) di HP, Tablet, atau Laptop lain.
2. Di bilah alamat (address bar), ketikkan IP Address yang Anda catat di Langkah 2, diikuti dengan titik dua dan port `5000`.
   
   **Format:**
   `http://<IPv4_Address>:5000`

   **Contoh:**
   `http://192.168.1.15:5000`
3. Tekan Enter/Go. Halaman Login Stock-Smart akan muncul. Silakan login menggunakan akun admin Anda.

---

## 🛠️ Troubleshooting (Pemecahan Masalah)

Jika Anda sudah mengikuti langkah di atas tapi browser di perangkat lain hanya **loading terus** atau memunculkan pesan **Site cannot be reached** / **Connection Refused**, kemungkinan besar koneksi diblokir oleh **Windows Firewall** di komputer Host.

**Cara Membuka Port 5000 di Windows Firewall:**
1. Klik tombol **Start** Windows, ketik `Windows Defender Firewall`, dan tekan Enter.
2. Di menu sebelah kiri, klik **Advanced settings** (Pengaturan Lanjutan).
3. Pada panel kiri, klik **Inbound Rules** (Aturan Masuk).
4. Pada panel kanan (Actions), klik **New Rule...** (Aturan Baru...).
5. Pilih **Port**, lalu klik Next.
6. Pilih **TCP**. Di bagian *Specific local ports*, ketik `5000`, lalu klik Next.
7. Pilih **Allow the connection** (Izinkan koneksi), lalu klik Next.
8. Centang semua profil (Domain, Private, Public), lalu klik Next.
9. Beri nama aturan ini, misalnya: `Buka Port 5000 Stock-Smart`, lalu klik **Finish**.
10. Coba akses ulang aplikasi dari browser HP/perangkat lain Anda. Sekarang seharusnya sudah bisa terbuka!
