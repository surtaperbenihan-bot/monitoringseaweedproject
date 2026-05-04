# 📋 Dokumen Teknis: 3D Construction Progress Monitoring

**Versi:** 2.0  
**Tanggal:** 30 April 2026  
**Stack:** MapLibre GL JS + Supabase (PostGIS) + React  
**Desain Data:** ArcGIS / QGIS  
**Perubahan dari v1.0:** CesiumJS + Cesium ion → **MapLibre GL JS** (gratis, tanpa token)

---

## 1. Arsitektur Sistem

```mermaid
flowchart TB
    subgraph "Fase Setup (Sekali)"
        A["ArcGIS / QGIS"] -->|Digitasi Polygon\nper Segmen| B["Export GeoJSON"]
        B -->|Import via Script| C["Supabase\n(PostgreSQL + PostGIS)"]
    end

    subgraph "Fase Operasional (Harian)"
        C -->|RPC: get_geojson_segmen| D["Backend API\n(Supabase Client)"]
        D -->|GeoJSON Response| E["Frontend React\n+ MapLibre GL JS"]
        E -->|Update Status| D
        D -->|SQL Update| C
    end

    subgraph "User"
        F["Admin/Lapangan"] -->|Klik Segmen\nUpdate Progress| E
        E -->|Render 3D\nWarna Simbologi| F
    end

    style A fill:#2563eb,color:#fff
    style C fill:#22c55e,color:#fff
    style E fill:#f59e0b,color:#fff
```

---

## 2. Desain Database (Supabase + PostGIS)

> ⚠️ **Bagian ini tidak berubah dari v1.0.** Database tetap menggunakan Supabase + PostGIS.

### 2.1 Aktivasi PostGIS
```sql
-- Jalankan di Supabase SQL Editor
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
```

### 2.2 Skema Tabel

#### Tabel Utama: `segmen_konstruksi`
Menyimpan geometri polygon + atribut statis tiap segmen.

```sql
CREATE TABLE segmen_konstruksi (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    kode_segmen     TEXT UNIQUE NOT NULL,  -- ID unik: 'BLK-A-LT1'
    nama_segmen     TEXT NOT NULL,         -- 'Blok A - Lantai 1'
    tipe_struktur   TEXT NOT NULL,         -- 'Fondasi','Kolom','Dinding','Atap'
    project_id      UUID REFERENCES projects(id),
    
    -- Properti 3D (untuk Fill-Extrusion di MapLibre)
    tinggi_dasar    NUMERIC DEFAULT 0,     -- Elevasi dasar (meter)
    tinggi_atap     NUMERIC NOT NULL,      -- Elevasi atas (meter)
    
    -- Geometri Spasial (dari QGIS/ArcGIS)
    geom            geometry(Polygon, 4326) NOT NULL,
    
    -- Metadata
    created_at      TIMESTAMPTZ DEFAULT now(),
    updated_at      TIMESTAMPTZ DEFAULT now()
);

-- Index spasial untuk performa query
CREATE INDEX idx_segmen_geom ON segmen_konstruksi USING GIST (geom);
CREATE INDEX idx_segmen_project ON segmen_konstruksi (project_id);
```

#### Tabel Progress: `progress_segmen`
Menyimpan riwayat update progress harian.

```sql
CREATE TYPE status_enum AS ENUM (
    'belum_mulai',
    'dalam_proses',
    'selesai',
    'bermasalah',
    'ditunda'
);

CREATE TABLE progress_segmen (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    segmen_id       UUID REFERENCES segmen_konstruksi(id) ON DELETE CASCADE,
    status          status_enum DEFAULT 'belum_mulai',
    persentase      NUMERIC CHECK (persentase >= 0 AND persentase <= 100) DEFAULT 0,
    catatan         TEXT,
    foto_url        TEXT,               -- URL foto dokumentasi
    updated_by      UUID REFERENCES auth.users(id),
    updated_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_progress_segmen ON progress_segmen (segmen_id);
CREATE INDEX idx_progress_date ON progress_segmen (updated_at DESC);
```

#### View: `v_segmen_terkini`
Menggabungkan geometri + progress terbaru (untuk konsumsi frontend).

```sql
CREATE OR REPLACE VIEW v_segmen_terkini AS
SELECT 
    s.id,
    s.kode_segmen,
    s.nama_segmen,
    s.tipe_struktur,
    s.project_id,
    s.tinggi_dasar,
    s.tinggi_atap,
    s.geom,
    COALESCE(p.status, 'belum_mulai') AS status,
    COALESCE(p.persentase, 0) AS persentase,
    p.catatan,
    p.foto_url,
    p.updated_at AS last_updated
FROM segmen_konstruksi s
LEFT JOIN LATERAL (
    SELECT * FROM progress_segmen ps
    WHERE ps.segmen_id = s.id
    ORDER BY ps.updated_at DESC
    LIMIT 1
) p ON true;
```

### 2.3 Stored Procedure: Generate GeoJSON

```sql
CREATE OR REPLACE FUNCTION get_geojson_segmen(p_project_id UUID DEFAULT NULL)
RETURNS json AS $$
BEGIN
    RETURN (
        SELECT json_build_object(
            'type', 'FeatureCollection',
            'features', COALESCE(json_agg(
                json_build_object(
                    'type', 'Feature',
                    'id', v.id,
                    'properties', json_build_object(
                        'kode_segmen',  v.kode_segmen,
                        'nama_segmen',  v.nama_segmen,
                        'tipe_struktur',v.tipe_struktur,
                        'tinggi_dasar', v.tinggi_dasar,
                        'tinggi_atap',  v.tinggi_atap,
                        'status',       v.status,
                        'persentase',   v.persentase,
                        'catatan',      v.catatan,
                        'last_updated', v.last_updated
                    ),
                    'geometry', ST_AsGeoJSON(v.geom)::json
                )
            ), '[]'::json)
        )
        FROM v_segmen_terkini v
        WHERE (p_project_id IS NULL OR v.project_id = p_project_id)
    );
END;
$$ LANGUAGE plpgsql STABLE;
```

### 2.4 RLS (Row Level Security)
```sql
ALTER TABLE segmen_konstruksi ENABLE ROW LEVEL SECURITY;
ALTER TABLE progress_segmen ENABLE ROW LEVEL SECURITY;

-- Semua user authenticated bisa membaca
CREATE POLICY "read_segmen" ON segmen_konstruksi
    FOR SELECT TO authenticated USING (true);

-- Hanya admin yang bisa insert/update geometri
CREATE POLICY "admin_manage_segmen" ON segmen_konstruksi
    FOR ALL TO authenticated
    USING (auth.jwt() ->> 'role' = 'admin');

-- Semua authenticated user bisa menambah progress
CREATE POLICY "insert_progress" ON progress_segmen
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "read_progress" ON progress_segmen
    FOR SELECT TO authenticated USING (true);
```

---

## 3. Alur Kerja Desain di QGIS/ArcGIS

> ⚠️ **Bagian ini tidak berubah dari v1.0.**

### 3.1 Persiapan Project QGIS

| Langkah | Detail |
|---|---|
| **1. Buat Project Baru** | QGIS → Project → New → Set CRS ke **EPSG:4326** (WGS 84) |
| **2. Tambah Basemap** | Plugin QuickMapServices → Google Satellite / Bing Aerial |
| **3. Load Denah (Opsional)** | Jika ada file CAD (.dwg/.dxf), import via Layer → Add Layer → Add Vector Layer |
| **4. Buat Layer Baru** | Layer → Create Layer → New Shapefile Layer |
| **5. Konfigurasi Layer** | Geometry Type: **Polygon**, CRS: **EPSG:4326** |

### 3.2 Struktur Atribut di QGIS

| Nama Field | Tipe | Keterangan |
|---|---|---|
| `kode_segmen` | String (50) | ID unik segmen, misal `BLK-A-LT1` |
| `nama_segmen` | String (100) | Nama deskriptif |
| `tipe_struktur` | String (50) | Fondasi / Kolom / Dinding / Atap |
| `tinggi_dasar` | Real | Elevasi dasar dalam meter |
| `tinggi_atap` | Real | Elevasi atas dalam meter |

> [!IMPORTANT]
> **Jangan tambahkan field `status` atau `persentase` di QGIS.** Data dinamis tersebut dikelola oleh database. QGIS hanya untuk data **statis/fisik**.

### 3.3 Export ke GeoJSON

```
Layer → Export → Save Features As...
  Format    : GeoJSON
  CRS       : EPSG:4326
  File name : segmen_konstruksi.geojson
  Encoding  : UTF-8
```

---

## 4. Import GeoJSON ke Supabase

> ⚠️ **Bagian ini tidak berubah dari v1.0.**

### 4.1 Script Import (Node.js)

```javascript
// import_geojson.js
import { createClient } from '@supabase/supabase-js';
import fs from 'fs';

const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_KEY // Gunakan service key untuk bypass RLS
);

async function importGeoJSON(filePath, projectId) {
    const geojson = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    for (const feature of geojson.features) {
        const props = feature.properties;
        const geomJSON = JSON.stringify(feature.geometry);

        const { error } = await supabase.rpc('insert_segmen', {
            p_kode:        props.kode_segmen,
            p_nama:        props.nama_segmen,
            p_tipe:        props.tipe_struktur,
            p_tinggi_dasar: props.tinggi_dasar || 0,
            p_tinggi_atap:  props.tinggi_atap,
            p_project_id:   projectId,
            p_geom:         geomJSON
        });

        if (error) {
            console.error(`Error inserting ${props.kode_segmen}:`, error.message);
        } else {
            console.log(`✅ Imported: ${props.kode_segmen}`);
        }
    }
}

importGeoJSON('./segmen_konstruksi.geojson', 'YOUR_PROJECT_UUID');
```

### 4.2 Stored Procedure Insert (Supabase SQL Editor)

```sql
CREATE OR REPLACE FUNCTION insert_segmen(
    p_kode TEXT, p_nama TEXT, p_tipe TEXT,
    p_tinggi_dasar NUMERIC, p_tinggi_atap NUMERIC,
    p_project_id UUID, p_geom JSON
) RETURNS void AS $$
BEGIN
    INSERT INTO segmen_konstruksi 
        (kode_segmen, nama_segmen, tipe_struktur, tinggi_dasar, tinggi_atap, project_id, geom)
    VALUES 
        (p_kode, p_nama, p_tipe, p_tinggi_dasar, p_tinggi_atap,
         p_project_id, ST_SetSRID(ST_GeomFromGeoJSON(p_geom::text), 4326));
END;
$$ LANGUAGE plpgsql;
```

---

## 5. Frontend: MapLibre GL JS + React ✨ *[DIPERBARUI]*

> ✅ **Tidak memerlukan akun atau token apapun.** MapLibre GL JS sepenuhnya open source dan gratis.

### 5.1 Instalasi Dependencies

```bash
npm install maplibre-gl @supabase/supabase-js
npm install -D @types/maplibre-gl
```

Tambahkan CSS MapLibre di `main.tsx` atau `index.css`:

```typescript
// main.tsx
import 'maplibre-gl/dist/maplibre-gl.css';
```

### 5.2 Peta Warna Simbologi

```typescript
// lib/statusColors.ts

export const STATUS_COLORS: Record<string, string> = {
    'belum_mulai':  '#6b7280',  // Abu-abu
    'dalam_proses': '#f59e0b',  // Kuning
    'selesai':      '#22c55e',  // Hijau
    'bermasalah':   '#ef4444',  // Merah
    'ditunda':      '#8b5cf6',  // Ungu
};

export const STATUS_LABELS: Record<string, string> = {
    'belum_mulai':  'Belum Mulai',
    'dalam_proses': 'Dalam Proses',
    'selesai':      'Selesai',
    'bermasalah':   'Bermasalah',
    'ditunda':      'Ditunda',
};

// Helper: konversi status → warna untuk MapLibre expression
// Menghasilkan array ['match', ['get', 'status'], 'belum_mulai', '#6b7280', ...]
export function buildColorExpression(): maplibregl.ExpressionSpecification {
    const expression: any[] = ['match', ['get', 'status']];
    for (const [status, color] of Object.entries(STATUS_COLORS)) {
        expression.push(status, color);
    }
    expression.push('#ffffff'); // default fallback
    return expression as maplibregl.ExpressionSpecification;
}
```

### 5.3 Komponen Utama: ConstructionViewer

```tsx
// components/ConstructionViewer.tsx
import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import { supabase } from '@/lib/supabaseClient';
import { buildColorExpression } from '@/lib/statusColors';

const SOURCE_ID  = 'segmen-source';
const LAYER_FILL = 'segmen-fill-extrusion';
const LAYER_LINE = 'segmen-outline';

export default function ConstructionViewer({
    projectId,
    onSegmentClick,
}: {
    projectId: string;
    onSegmentClick: (props: any) => void;
}) {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef       = useRef<maplibregl.Map | null>(null);

    useEffect(() => {
        if (!containerRef.current) return;

        // ── 1. Inisialisasi Map ──────────────────────────────────────────────
        const map = new maplibregl.Map({
            container: containerRef.current,
            // Basemap gratis dari OpenFreeMap (tidak perlu token)
            style: 'https://tiles.openfreemap.org/styles/liberty',
            center: [106.827, -6.175], // Default: Jakarta — sesuaikan
            zoom: 17,
            pitch: 50,    // Sudut kemiringan untuk tampilan 3D
            bearing: -20, // Rotasi peta
            antialias: true,
        });

        mapRef.current = map;

        map.addControl(new maplibregl.NavigationControl(), 'top-right');
        map.addControl(new maplibregl.ScaleControl(), 'bottom-left');

        // ── 2. Load Data setelah Map Siap ────────────────────────────────────
        map.on('load', async () => {
            await loadSegments(map, projectId);

            // ── 3. Event Klik Segmen ─────────────────────────────────────────
            map.on('click', LAYER_FILL, (e) => {
                if (!e.features?.length) return;
                const props = e.features[0].properties;
                onSegmentClick(props);

                // Popup info singkat
                new maplibregl.Popup()
                    .setLngLat(e.lngLat)
                    .setHTML(`
                        <strong>${props.nama_segmen}</strong><br/>
                        Status: <b>${props.status}</b><br/>
                        Progress: <b>${props.persentase}%</b>
                    `)
                    .addTo(map);
            });

            // Cursor pointer saat hover
            map.on('mouseenter', LAYER_FILL, () => {
                map.getCanvas().style.cursor = 'pointer';
            });
            map.on('mouseleave', LAYER_FILL, () => {
                map.getCanvas().style.cursor = '';
            });
        });

        return () => map.remove();
    }, [projectId]);

    return (
        <div
            ref={containerRef}
            style={{ width: '100%', height: '100vh' }}
        />
    );
}

// ── Helper: Load GeoJSON dari Supabase → Render ke MapLibre ────────────────
async function loadSegments(map: maplibregl.Map, projectId: string) {
    const { data: geojson, error } = await supabase
        .rpc('get_geojson_segmen', { p_project_id: projectId });

    if (error || !geojson) {
        console.error('Gagal memuat data segmen:', error);
        return;
    }

    // ── Tambah Source ────────────────────────────────────────────────────────
    map.addSource(SOURCE_ID, {
        type: 'geojson',
        data: geojson,
    });

    // ── Layer 3D Extrusion (pengganti CesiumJS polygon extrude) ─────────────
    map.addLayer({
        id:     LAYER_FILL,
        type:   'fill-extrusion',
        source: SOURCE_ID,
        paint: {
            // Warna otomatis berdasarkan status
            'fill-extrusion-color': buildColorExpression(),

            // Tinggi bangunan dari properti GeoJSON
            'fill-extrusion-base':   ['get', 'tinggi_dasar'],
            'fill-extrusion-height': ['get', 'tinggi_atap'],

            // Opacity
            'fill-extrusion-opacity': 0.85,
        },
    });

    // ── Layer Outline (opsional, untuk garis tepi) ───────────────────────────
    map.addLayer({
        id:     LAYER_LINE,
        type:   'line',
        source: SOURCE_ID,
        paint: {
            'line-color':   '#ffffff',
            'line-width':   1,
            'line-opacity': 0.4,
        },
    });

    // Zoom otomatis ke area segmen
    const bounds = new maplibregl.LngLatBounds();
    geojson.features.forEach((f: any) => {
        if (f.geometry?.coordinates) {
            f.geometry.coordinates[0].forEach((coord: number[]) => {
                bounds.extend(coord as [number, number]);
            });
        }
    });
    if (!bounds.isEmpty()) {
        map.fitBounds(bounds, { padding: 80, pitch: 50 });
    }
}
```

### 5.4 Fungsi Refresh Layer (Update Warna Setelah Progress Diubah)

```tsx
// Panggil fungsi ini setelah user menyimpan update progress
// agar warna segmen langsung berubah tanpa reload halaman

async function refreshSegments(map: maplibregl.Map, projectId: string) {
    const { data: geojson, error } = await supabase
        .rpc('get_geojson_segmen', { p_project_id: projectId });

    if (error || !geojson) return;

    // Cukup update data source-nya saja — layer otomatis re-render
    const source = map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource;
    if (source) {
        source.setData(geojson);
    }
}
```

### 5.5 Komponen: Update Progress Dialog

```tsx
// components/UpdateSegmentDialog.tsx
import { useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { STATUS_LABELS } from '@/lib/statusColors';

interface Props {
    segmenId:      string;
    kodeSemen:     string;
    currentStatus: string;
    onClose:       () => void;
    onSaved:       () => void; // Parent akan panggil refreshSegments()
}

export default function UpdateSegmentDialog({
    segmenId, kodeSemen, currentStatus, onClose, onSaved
}: Props) {
    const [status,     setStatus]     = useState(currentStatus);
    const [persentase, setPersentase] = useState(0);
    const [catatan,    setCatatan]    = useState('');
    const [loading,    setLoading]    = useState(false);

    async function handleSubmit() {
        setLoading(true);
        const { error } = await supabase
            .from('progress_segmen')
            .insert({
                segmen_id:  segmenId,
                status,
                persentase,
                catatan,
            });

        setLoading(false);
        if (!error) {
            onSaved();  // Trigger refresh peta
            onClose();
        } else {
            alert('Gagal menyimpan: ' + error.message);
        }
    }

    return (
        <div className="dialog">
            <h3>Update Progress: {kodeSemen}</h3>

            <label>Status</label>
            <select value={status} onChange={e => setStatus(e.target.value)}>
                {Object.entries(STATUS_LABELS).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                ))}
            </select>

            <label>Persentase: {persentase}%</label>
            <input
                type="range" min={0} max={100} value={persentase}
                onChange={e => setPersentase(Number(e.target.value))}
            />

            <label>Catatan</label>
            <textarea
                value={catatan}
                onChange={e => setCatatan(e.target.value)}
                placeholder="Catatan progres harian..."
            />

            <button onClick={handleSubmit} disabled={loading}>
                {loading ? 'Menyimpan...' : 'Simpan'}
            </button>
            <button onClick={onClose}>Batal</button>
        </div>
    );
}
```

### 5.6 Halaman Utama: ConstructionMonitor

```tsx
// pages/ConstructionMonitor.tsx
import { useState, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import ConstructionViewer from '@/components/ConstructionViewer';
import UpdateSegmentDialog from '@/components/UpdateSegmentDialog';
import MapLegend from '@/components/MapLegend';

export default function ConstructionMonitor({ projectId }: { projectId: string }) {
    const mapRef = useRef<maplibregl.Map | null>(null);
    const [selectedSegment, setSelectedSegment] = useState<any>(null);

    function handleSegmentClick(props: any) {
        setSelectedSegment(props);
    }

    async function handleProgressSaved() {
        // Refresh source MapLibre setelah progress disimpan
        if (mapRef.current) {
            const source = mapRef.current.getSource('segmen-source') as maplibregl.GeoJSONSource;
            const { data: geojson } = await supabase
                .rpc('get_geojson_segmen', { p_project_id: projectId });
            if (geojson) source.setData(geojson);
        }
        setSelectedSegment(null);
    }

    return (
        <div style={{ position: 'relative', width: '100vw', height: '100vh' }}>
            <ConstructionViewer
                projectId={projectId}
                onSegmentClick={handleSegmentClick}
            />
            <MapLegend />
            {selectedSegment && (
                <UpdateSegmentDialog
                    segmenId={selectedSegment.id}
                    kodeSemen={selectedSegment.kode_segmen}
                    currentStatus={selectedSegment.status}
                    onClose={() => setSelectedSegment(null)}
                    onSaved={handleProgressSaved}
                />
            )}
        </div>
    );
}
```

---

## 6. Perbedaan Kunci vs Versi CesiumJS (v1.0)

| Aspek | v1.0 (CesiumJS) | v2.0 (MapLibre GL JS) |
|---|---|---|
| **Token / Akun** | ❌ Wajib Cesium ion token | ✅ Tidak perlu sama sekali |
| **Instalasi** | `npm install cesium resium` | `npm install maplibre-gl` |
| **Basemap** | Cesium ion (berbayar/token) | OpenFreeMap / OpenStreetMap (gratis) |
| **3D Extrusion** | `entity.polygon.extrudedHeight` | `fill-extrusion-height` (layer paint) |
| **Warna Simbologi** | `Cesium.Color.fromCssColorString()` | Expression `['match', ['get', 'status'], ...]` |
| **Update warna** | Loop tiap entity, update material | `source.setData(geojson)` — lebih efisien |
| **Ukuran bundle** | ~15MB+ | ~2MB |
| **Performa** | Berat, cocok globe view | Ringan, cocok city-scale |

---

## 7. Pilihan Basemap Gratis untuk MapLibre

```typescript
// Opsi basemap gratis — tidak perlu token apapun

// 1. OpenFreeMap (Recommended — tampilan modern)
style: 'https://tiles.openfreemap.org/styles/liberty'

// 2. OpenFreeMap (Dark theme)
style: 'https://tiles.openfreemap.org/styles/dark'

// 3. Stadia Maps (perlu daftar gratis, tidak perlu kartu kredit)
style: 'https://tiles.stadiamaps.com/styles/alidade_smooth_dark.json'

// 4. MapTiler (free tier 100k tile/bulan — perlu daftar)
style: `https://api.maptiler.com/maps/streets/style.json?key=${MAPTILER_KEY}`
```

---

## 8. Alur Kerja Operasional

```mermaid
sequenceDiagram
    participant GIS as QGIS/ArcGIS
    participant DB as Supabase (PostGIS)
    participant Web as React + MapLibre
    participant User as Admin/Lapangan

    Note over GIS,DB: === FASE SETUP (Sekali) ===
    GIS->>GIS: Digitasi polygon segmen
    GIS->>GIS: Export GeoJSON
    GIS->>DB: Import via script Node.js
    DB->>DB: Simpan geometri + atribut statis

    Note over DB,User: === FASE OPERASIONAL (Harian) ===
    User->>Web: Buka halaman monitoring
    Web->>DB: RPC get_geojson_segmen()
    DB-->>Web: GeoJSON + status terkini
    Web->>Web: Render fill-extrusion 3D + warna
    Web-->>User: Tampilkan model 3D berwarna

    User->>Web: Klik segmen → Update Progress
    Web->>DB: INSERT progress_segmen
    DB-->>Web: OK
    Web->>Web: source.setData() → warna refresh
```

---

## 9. Struktur Folder Proyek

```
project-root/
├── client/src/
│   ├── components/
│   │   ├── ConstructionViewer.tsx     # Viewer MapLibre utama
│   │   ├── SegmentInfoPanel.tsx       # Panel info saat klik segmen
│   │   ├── UpdateSegmentDialog.tsx    # Dialog update progress
│   │   └── MapLegend.tsx              # Legend warna status
│   ├── lib/
│   │   ├── statusColors.ts           # Mapping status → warna + expression
│   │   └── supabaseClient.ts         # Koneksi Supabase
│   └── pages/
│       └── ConstructionMonitor.tsx    # Halaman utama 3D monitoring
├── scripts/
│   └── import_geojson.js             # Script import data GIS
└── data/
    └── segmen_konstruksi.geojson     # Output dari QGIS (master)
```

---

## 10. Checklist Implementasi

| # | Task | Status |
|---|---|---|
| 1 | Aktifkan PostGIS di Supabase | ⬜ |
| 2 | Buat tabel `segmen_konstruksi` + `progress_segmen` | ⬜ |
| 3 | Buat View `v_segmen_terkini` | ⬜ |
| 4 | Buat Function `get_geojson_segmen` | ⬜ |
| 5 | Buat Function `insert_segmen` | ⬜ |
| 6 | Setup RLS policies | ⬜ |
| 7 | Digitasi segmen di QGIS → Export GeoJSON | ⬜ |
| 8 | Jalankan script import GeoJSON ke Supabase | ⬜ |
| 9 | `npm install maplibre-gl @supabase/supabase-js` | ⬜ |
| 10 | Import CSS MapLibre di `main.tsx` | ⬜ |
| 11 | Buat `lib/statusColors.ts` dengan `buildColorExpression()` | ⬜ |
| 12 | Buat komponen `ConstructionViewer` (MapLibre) | ⬜ |
| 13 | Buat komponen `UpdateSegmentDialog` | ⬜ |
| 14 | Buat halaman `ConstructionMonitor` + routing | ⬜ |
| 15 | Testing end-to-end | ⬜ |

> [!TIP]
> **Tidak ada token atau akun tambahan yang diperlukan.** Cukup `npm install maplibre-gl` dan langsung jalan. Untuk basemap terbaik gunakan OpenFreeMap yang gratis tanpa registrasi.
