@echo off
setlocal EnableExtensions DisableDelayedExpansion

cd /d "%~dp0"

echo ================================================
echo   Stock Smart - Quick Runner (Supabase)
echo ================================================

echo Mode cepat: tanpa Docker, tanpa npm install, tanpa db:push.
echo Gunakan file ini jika database sudah di Supabase.

set "APP_PORT=5000"
set "NODE_ENV=development"
set "PORT=%APP_PORT%"

call :load_database_url

echo.
echo [1/4] Cek DATABASE_URL...
if not defined DATABASE_URL (
  echo ERROR: DATABASE_URL belum diset.
  echo.
  echo Solusi:
  echo 1. Buat file .env dari .env.example
  echo 2. Isi DATABASE_URL Supabase di file .env
  echo.
  echo Contoh:
  echo DATABASE_URL=postgresql://postgres.xxx:password@aws-1-...pooler.supabase.com:6543/postgres?sslmode=no-verify
  goto :fail
)

echo [2/4] Cek dependency lokal...
if not exist "node_modules" (
  echo ERROR: node_modules belum ada.
  echo Jalankan npm install dulu.
  goto :fail
)

echo [3/4] Cek port %APP_PORT%...
call :check_port_in_use %APP_PORT%
if defined PORT_PID (
  echo Port %APP_PORT% sedang dipakai PID %PORT_PID%.
  echo Kemungkinan server sudah berjalan di terminal lain.
  echo Membuka halaman login tanpa menjalankan server baru.
  start "" "http://localhost:%APP_PORT%/login"
  goto :done
)

echo [4/4] Menjalankan aplikasi...
start "" powershell -NoProfile -ExecutionPolicy Bypass -Command "$url='http://localhost:%APP_PORT%/login'; for($i=0; $i -lt 60; $i++){ try { $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2; if($r.StatusCode -ge 200){ Start-Process $url; break } } catch {}; Start-Sleep -Seconds 1 }"

echo.
echo Aplikasi: http://localhost:%APP_PORT%/login
echo Browser akan otomatis terbuka saat server siap.
echo Tekan Ctrl+C untuk berhenti.
echo.
call npm run dev
if errorlevel 1 goto :fail

goto :done

:load_database_url
set "_DOTENV_DBURL="
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (`findstr /R /B /C:"DATABASE_URL=" ".env"`) do (
    if /I "%%A"=="DATABASE_URL" set "_DOTENV_DBURL=%%B"
  )
)

if defined _DOTENV_DBURL set "DATABASE_URL=%_DOTENV_DBURL%"
if not defined DATABASE_URL exit /b 0
set "DATABASE_URL=%DATABASE_URL:"=%"
exit /b 0

:check_port_in_use
set "PORT_PID="
for /f %%P in ('powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort %1 -State Listen -ErrorAction SilentlyContinue ^| Select-Object -First 1 -ExpandProperty OwningProcess)"') do (
  set "PORT_PID=%%P"
)
exit /b 0

:fail
echo.
echo Quick runner gagal dijalankan.
pause
exit /b 1

:done
echo.
echo Quick runner selesai.
pause
endlocal
