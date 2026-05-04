# 📋 Dokumen Teknis: 3D Construction Progress Monitoring

**Versi:** 1.0  
**Tanggal:** 29 April 2026  
**Stack:** CesiumJS + Supabase (PostGIS) + React  
**Desain Data:** ArcGIS / QGIS  

---

## 1. Arsitektur Sistem

```mermaid
flowchart TB
    subgraph "Fase Setup (Sekali)"
        A["ArcGIS / QGIS"] -->|Digitasi Polygon\nper Segmen| B["Export GeoJSON"]
        B -->|Import via Script| C["Supabase\n(PostgreSQL + PostGIS)"]
    end

    subgraph "Fase Operasional (Harian)"
        C -->|RPC: get_geojson| D["Backend API\n(Supabase Client)"]
        D -->|GeoJSON Response| E["Frontend React\n+ CesiumJS"]
        E -->|Update Status| D
        D -->|SQL Update| C
    end

    subgraph "User"
        F["Admin/Lapangan"] -->|Klik Segmen\nUpdate Progress| E
        E -->|Render 3D\nWarna Simbologi| F
    end

    style A fill:#2563eb,color:#fff
    style C fill:#22c55e,color:#fff
    style E fill:#a855f7,color:#fff
```

---

## 2. Desain Database (Supabase + PostGIS)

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
    
    -- Properti 3D (untuk Extrusion di CesiumJS)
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
                        'kode_segmen', v.kode_segmen,
                        'nama_segmen', v.nama_segmen,
                        'tipe_struktur', v.tipe_struktur,
                        'tinggi_dasar', v.tinggi_dasar,
                        'tinggi_atap', v.tinggi_atap,
                        'status', v.status,
                        'persentase', v.persentase,
                        'catatan', v.catatan,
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

### 3.1 Persiapan Project QGIS

| Langkah | Detail |
|---|---|
| **1. Buat Project Baru** | QGIS → Project → New → Set CRS ke **EPSG:4326** (WGS 84) |
| **2. Tambah Basemap** | Plugin QuickMapServices → Google Satellite / Bing Aerial |
| **3. Load Denah (Opsional)** | Jika ada file CAD (.dwg/.dxf), import via Layer → Add Layer → Add Vector Layer. Lakukan Georeferencing jika perlu |
| **4. Buat Layer Baru** | Layer → Create Layer → New Shapefile Layer |
| **5. Konfigurasi Layer** | Geometry Type: **Polygon**, CRS: **EPSG:4326** |

### 3.2 Struktur Atribut di QGIS

Saat membuat layer baru, tambahkan field berikut:

| Nama Field | Tipe | Keterangan |
|---|---|---|
| `kode_segmen` | String (50) | ID unik segmen, misal `BLK-A-LT1` |
| `nama_segmen` | String (100) | Nama deskriptif |
| `tipe_struktur` | String (50) | Fondasi / Kolom / Dinding / Atap |
| `tinggi_dasar` | Real | Elevasi dasar dalam meter |
| `tinggi_atap` | Real | Elevasi atas dalam meter |

> [!IMPORTANT]
> **Jangan tambahkan field `status` atau `persentase` di QGIS.** Data dinamis tersebut akan dikelola oleh database (tabel `progress_segmen`). QGIS hanya untuk data **statis/fisik**.

### 3.3 Proses Digitasi

```
1. Pilih layer → Klik Toggle Editing (ikon pensil)
2. Klik "Add Polygon Feature"
3. Gambar polygon mengikuti denah bangunan
   - Klik kiri untuk setiap titik sudut
   - Klik kanan untuk menyelesaikan polygon
4. Isi atribut pada form popup
5. Ulangi untuk setiap segmen
6. Save Edits → Stop Editing
```

> [!TIP]
> **Tips Digitasi:**
> - Gunakan fitur **Snapping** (Settings → Snapping) agar polygon saling menempel rapi
> - Gunakan **Advanced Digitizing** untuk menggambar dengan ukuran presisi
> - Beri penamaan `kode_segmen` yang sistematis, misal: `FND-01`, `KLM-A1`, `DND-LT1-01`

### 3.4 Export ke GeoJSON

```
Layer → Export → Save Features As...
  Format    : GeoJSON
  CRS       : EPSG:4326
  File name : segmen_konstruksi.geojson
  Encoding  : UTF-8
```

---

## 4. Import GeoJSON ke Supabase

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
    const raw = fs.readFileSync(filePath, 'utf-8');
    const geojson = JSON.parse(raw);

    for (const feature of geojson.features) {
        const props = feature.properties;
        const geomJSON = JSON.stringify(feature.geometry);

        const { error } = await supabase.rpc('insert_segmen', {
            p_kode: props.kode_segmen,
            p_nama: props.nama_segmen,
            p_tipe: props.tipe_struktur,
            p_tinggi_dasar: props.tinggi_dasar || 0,
            p_tinggi_atap: props.tinggi_atap,
            p_project_id: projectId,
            p_geom: geomJSON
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

### 4.2 Stored Procedure untuk Insert (di Supabase SQL Editor)

```sql
CREATE OR REPLACE FUNCTION insert_segmen(
    p_kode TEXT,
    p_nama TEXT,
    p_tipe TEXT,
    p_tinggi_dasar NUMERIC,
    p_tinggi_atap NUMERIC,
    p_project_id UUID,
    p_geom JSON
) RETURNS void AS $$
BEGIN
    INSERT INTO segmen_konstruksi (kode_segmen, nama_segmen, tipe_struktur, 
                                    tinggi_dasar, tinggi_atap, project_id, geom)
    VALUES (p_kode, p_nama, p_tipe, p_tinggi_dasar, p_tinggi_atap, 
            p_project_id, ST_SetSRID(ST_GeomFromGeoJSON(p_geom::text), 4326));
END;
$$ LANGUAGE plpgsql;
```

---

## 5. Frontend: CesiumJS + React

### 5.1 Instalasi Dependencies

```bash
npm install cesium resium @supabase/supabase-js
```

### 5.2 Konfigurasi Cesium (Vite)

```javascript
// vite.config.ts - tambahkan cesium plugin
import cesium from 'vite-plugin-cesium';

export default defineConfig({
    plugins: [react(), cesium()]
});
```

### 5.3 Peta Warna Simbologi

```typescript
// lib/statusColors.ts
import * as Cesium from 'cesium';

export const STATUS_COLORS: Record<string, Cesium.Color> = {
    'belum_mulai':  Cesium.Color.fromCssColorString('#6b7280').withAlpha(0.6),
    'dalam_proses': Cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.8),
    'selesai':      Cesium.Color.fromCssColorString('#22c55e').withAlpha(0.8),
    'bermasalah':   Cesium.Color.fromCssColorString('#ef4444').withAlpha(0.9),
    'ditunda':      Cesium.Color.fromCssColorString('#8b5cf6').withAlpha(0.7),
};

export const STATUS_LABELS: Record<string, string> = {
    'belum_mulai':  'Belum Mulai',
    'dalam_proses': 'Dalam Proses',
    'selesai':      'Selesai',
    'bermasalah':   'Bermasalah',
    'ditunda':      'Ditunda',
};
```

### 5.4 Komponen Utama: ConstructionViewer

```tsx
// components/ConstructionViewer.tsx
import { useEffect, useRef, useState } from 'react';
import * as Cesium from 'cesium';
import { supabase } from '@/lib/supabaseClient';
import { STATUS_COLORS } from '@/lib/statusColors';

export default function ConstructionViewer({ projectId }: { projectId: string }) {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewerRef = useRef<Cesium.Viewer | null>(null);

    useEffect(() => {
        if (!containerRef.current) return;

        // Inisialisasi Cesium Viewer
        const viewer = new Cesium.Viewer(containerRef.current, {
            terrain: Cesium.Terrain.fromWorldTerrain(),
            baseLayerPicker: false,
            geocoder: false,
            timeline: false,
            animation: false,
        });
        viewerRef.current = viewer;

        loadSegments(viewer, projectId);

        return () => { viewer.destroy(); };
    }, [projectId]);

    return <div ref={containerRef} style={{ width: '100%', height: '100vh' }} />;
}

async function loadSegments(viewer: Cesium.Viewer, projectId: string) {
    // 1. Ambil GeoJSON dari Supabase
    const { data: geojson, error } = await supabase
        .rpc('get_geojson_segmen', { p_project_id: projectId });

    if (error || !geojson) return;

    // 2. Load ke Cesium
    const dataSource = await Cesium.GeoJsonDataSource.load(geojson, {
        clampToGround: false,
        fill: Cesium.Color.GRAY.withAlpha(0.5),
    });

    // 3. Terapkan Extrusion & Simbologi Warna
    const entities = dataSource.entities.values;
    for (const entity of entities) {
        const props = entity.properties;
        if (!props || !entity.polygon) continue;

        // Extrude 3D
        entity.polygon.height = new Cesium.ConstantProperty(
            props.tinggi_dasar?.getValue() ?? 0
        );
        entity.polygon.extrudedHeight = new Cesium.ConstantProperty(
            props.tinggi_atap?.getValue() ?? 4
        );

        // Warna berdasarkan status
        const status = props.status?.getValue() ?? 'belum_mulai';
        const color = STATUS_COLORS[status] ?? Cesium.Color.WHITE;
        entity.polygon.material = new Cesium.ColorMaterialProperty(color);
        entity.polygon.outline = new Cesium.ConstantProperty(true);
        entity.polygon.outlineColor = new Cesium.ConstantProperty(
            Cesium.Color.WHITE.withAlpha(0.3)
        );
    }

    viewer.dataSources.add(dataSource);
    viewer.zoomTo(dataSource);
}
```

### 5.5 Komponen: Update Progress Dialog

```tsx
// components/UpdateSegmentDialog.tsx  (Pseudocode / Struktur)
interface Props {
    segmenId: string;
    kodeSemen: string;
    currentStatus: string;
    onClose: () => void;
    onSaved: () => void;
}

export default function UpdateSegmentDialog(props: Props) {
    // State: status, persentase, catatan, foto
    // Form dengan dropdown status, slider persentase, textarea catatan
    // Submit → supabase.from('progress_segmen').insert({...})
    // onSaved → parent component reload peta
}
```

---

## 6. Alur Kerja Operasional

```mermaid
sequenceDiagram
    participant GIS as QGIS/ArcGIS
    participant DB as Supabase (PostGIS)
    participant Web as React + CesiumJS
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
    Web->>Web: Render 3D + warna simbologi
    Web-->>User: Tampilkan model 3D berwarna

    User->>Web: Klik segmen → Update Progress
    Web->>DB: INSERT progress_segmen
    DB-->>Web: OK
    Web->>Web: Refresh warna segmen
```

---

## 7. Struktur Folder Proyek

```
Stock-Smart/
├── client/src/
│   ├── components/
│   │   ├── ConstructionViewer.tsx    # Viewer CesiumJS utama
│   │   ├── SegmentInfoPanel.tsx      # Panel info saat klik segmen
│   │   ├── UpdateSegmentDialog.tsx   # Dialog update progress
│   │   └── MapLegend.tsx             # Legend warna status
│   ├── lib/
│   │   ├── statusColors.ts          # Mapping status → warna
│   │   └── supabaseClient.ts        # Koneksi Supabase
│   └── pages/
│       └── ConstructionMonitor.tsx   # Halaman utama 3D monitoring
├── scripts/
│   └── import_geojson.js            # Script import data GIS
└── data/
    └── segmen_konstruksi.geojson    # Output dari QGIS (master)
```

---

## 8. Checklist Implementasi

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
| 9 | Install CesiumJS + Resium di project React | ⬜ |
| 10 | Buat komponen `ConstructionViewer` | ⬜ |
| 11 | Buat komponen `UpdateSegmentDialog` | ⬜ |
| 12 | Buat halaman `ConstructionMonitor` + routing | ⬜ |
| 13 | Testing end-to-end | ⬜ |

> [!WARNING]
> **Prasyarat:** Pastikan Anda sudah memiliki akun Cesium ion dan mendapatkan **Access Token** (gratis). Token ini diperlukan untuk basemap dan terrain data.
