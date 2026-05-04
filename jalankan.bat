@echo off
setlocal EnableExtensions EnableDelayedExpansion

cd /d "%~dp0"

echo ==================================================
echo   Stock Smart - Local Runner (Docker + Postgres)
echo ==================================================

set "PG_CONTAINER=stocksmart-pg"
set "PG_USER=postgres"
set "PG_PASS=postgres"
set "PG_DB=stocksmart"
set "PG_PORT=5432"
set "APP_PORT=5000"

set "NODE_ENV=development"
set "PORT=%APP_PORT%"
set "DATABASE_URL=postgresql://%PG_USER%:%PG_PASS%@localhost:%PG_PORT%/%PG_DB%"

echo.
echo [1/7] Cek Docker...
where docker >nul 2>&1
if errorlevel 1 (
  echo ERROR: Docker belum ter-install / tidak ada di PATH.
  echo Install dan jalankan Docker Desktop terlebih dahulu.
  goto :fail
)

docker info >nul 2>&1
if errorlevel 1 (
  echo ERROR: Docker daemon belum jalan.
  echo Buka Docker Desktop, tunggu hingga status "Running", lalu jalankan ulang file ini.
  goto :fail
)

echo [2/7] Cek dependency Node.js...
if not exist "node_modules" (
  echo Menjalankan npm install...
  call npm install
  if errorlevel 1 goto :fail
)

if not exist "node_modules\pg" (
  echo Menginstall dependency pg...
  call npm install pg
  if errorlevel 1 goto :fail
)

echo [3/7] Menyalakan PostgreSQL lokal...
set "HAS_CONTAINER="
for /f "delims=" %%i in ('docker ps -a --filter "name=^%PG_CONTAINER%$" --format "{{.Names}}"') do set "HAS_CONTAINER=%%i"

if not defined HAS_CONTAINER (
  echo Container belum ada, membuat container baru...
  docker run --name %PG_CONTAINER% ^
    -e POSTGRES_USER=%PG_USER% ^
    -e POSTGRES_PASSWORD=%PG_PASS% ^
    -e POSTGRES_DB=%PG_DB% ^
    -p %PG_PORT%:5432 ^
    -v stocksmart_pgdata:/var/lib/postgresql/data ^
    -d postgres:16-alpine >nul
  if errorlevel 1 goto :fail
) else (
  docker start %PG_CONTAINER% >nul 2>&1
)

echo [4/7] Menunggu PostgreSQL siap...
set "DB_READY="
for /l %%n in (1,1,30) do (
  docker exec %PG_CONTAINER% pg_isready -U %PG_USER% -d %PG_DB% >nul 2>&1
  if not errorlevel 1 (
    set "DB_READY=1"
    goto :db_ready
  )
  timeout /t 1 >nul
)

:db_ready
if not defined DB_READY (
  echo ERROR: PostgreSQL belum siap setelah 30 detik.
  goto :fail
)

echo [5/7] Sinkronisasi schema database (drizzle db:push)...
call npm run db:push
if errorlevel 1 goto :fail

echo [6/7] Menyiapkan auto-open halaman login...
start "" powershell -NoProfile -ExecutionPolicy Bypass -Command "$url='http://localhost:%APP_PORT%/login'; for($i=0; $i -lt 90; $i++){ try { $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2; if($r.StatusCode -ge 200){ Start-Process $url; break } } catch {}; Start-Sleep -Seconds 1 }"

echo [7/7] Menjalankan aplikasi...
echo.
echo Aplikasi: http://localhost:%APP_PORT%/login
echo DB URL  : %DATABASE_URL%
echo Browser akan otomatis terbuka saat server siap.
echo Tekan Ctrl+C untuk berhenti.
echo.
call npm run dev

if errorlevel 1 goto :fail

goto :done

:fail
echo.
echo Terjadi kesalahan saat proses menjalankan aplikasi lokal.
echo Periksa pesan ERROR di atas.
pause
exit /b 1

:done
echo.
echo Aplikasi berhenti.
pause
endlocal
