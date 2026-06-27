# Dokumentasi Integrasi Agentic Voice UI

Dokumen ini menjelaskan arsitektur, teknologi, dan alur kerja (workflow) dari fitur **Agentic Voice UI** yang telah diimplementasikan dalam aplikasi **Stock-Smart (Seaweed Project Monitor)**.

## 1. Ikhtisar Fitur
Fitur ini memungkinkan pengguna untuk berinteraksi dengan aplikasi menggunakan perintah suara bahasa alami (Natural Language). Asisten AI akan:
1. Memahami ucapan pengguna (Speech-to-Text).
2. Merespons dengan suara kembali (Text-to-Speech).
3. Mengeksekusi aksi cerdas di dalam aplikasi (Navigasi halaman atau Ekspor dokumen/grafik).

## 2. Stack Teknologi
- **Frontend**: React.js, Web Speech API (`webkitSpeechRecognition` & `speechSynthesis`), Wouter (untuk navigasi).
- **Backend**: Express.js, TypeScript.
- **AI Model**: Google Gemini API (`gemini-2.5-flash`) menggunakan pustaka `@google/generative-ai`.

---

## 3. Workflow Integrasi AI (Alur Kerja)

Berikut adalah diagram sekuens (*Sequence Diagram*) yang menggambarkan bagaimana data mengalir dari pengguna hingga aplikasi mengambil tindakan:

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Frontend as Frontend (VoiceAssistant.tsx)
    participant Backend as Backend (ai.ts)
    participant Database as Database (Storage)
    participant Gemini as Google Gemini API
    participant UI as UI Components (Charts)

    User->>Frontend: Klik tombol Mic & Bicara (Misal: "Tolong export kurva S dong")
    Note over Frontend: Web Speech API mengubah<br/>suara menjadi Teks
    Frontend->>Backend: POST /api/ai/chat { message: "tolong export kurva S dong" }
    
    Backend->>Database: getProjects()
    Database-->>Backend: Daftar Proyek (ID, Nama, Lokasi)
    
    Note over Backend: Menggabungkan Teks User +<br/>System Prompt + Daftar Proyek
    
    Backend->>Gemini: generateContent() dengan JSON Schema
    Note over Gemini: AI menganalisis maksud (Intent)
    Gemini-->>Backend: JSON Response { voice_reply, action: { type, target } }
    
    Backend-->>Frontend: HTTP 200 OK (JSON)
    
    par Eksekusi Respon
        Frontend->>User: Text-to-Speech berbicara (voice_reply)
        
        alt Jika action.type == "NAVIGATE"
            Frontend->>Frontend: setLocation(action.path)
        else Jika action.type == "ACTION"
            Frontend->>UI: window.dispatchEvent('voice-action')
            Note over UI: Komponen SCurveChart/GanttChart<br/>menangkap event dan mengeksekusi fungsi Export
        end
    end
```

---

## 4. Komponen Utama

### A. Frontend (`client/src/components/VoiceAssistant.tsx`)
Komponen ini adalah **Floating Action Button (FAB)** yang selalu ada di pojok kanan bawah aplikasi.
- **Tugas Utama**: 
  - Mendengarkan suara pengguna menggunakan `window.SpeechRecognition`.
  - Mengirim teks hasil transkripsi ke API AI backend.
  - Membaca respons JSON dari AI.
  - Menggunakan `window.speechSynthesis` untuk membacakan `voice_reply` dari AI ke pengguna.
  - Melakukan navigasi URL menggunakan `useLocation()` dari `wouter` atau men-dispatch event kustom `voice-action`.

### B. Backend API (`server/ai.ts` & `server/routes.ts`)
Endpoint `POST /api/ai/chat` adalah jembatan antara aplikasi dan model AI.
- **Tugas Utama**:
  - Mengambil daftar proyek dari database untuk memberikan konteks terkini (Dynamic Context) kepada AI.
  - Mengatur **System Instructions** yang melarang AI bertindak di luar kapabilitas navigasi/eksport.
  - **Memaksa output AI agar berbentuk JSON terstruktur** dengan `responseSchema`. Format yang diwajibkan:
    ```json
    {
      "voice_reply": "Teks percakapan singkat",
      "action": {
        "type": "NAVIGATE" | "ACTION" | "NONE",
        "path": "/url/tujuan",
        "target": "EXPORT_SCURVE"
      }
    }
    ```

### C. Eksekutor Aksi Lokal (`SCurveChart.tsx` & `GanttChart.tsx`)
Untuk aksi yang berada di dalam halaman spesifik (seperti menekan tombol ekspor), kita menggunakan pola *Event-Driven*:
- Komponen grafik mendaftarkan event listener global (`window.addEventListener('voice-action', ...)`).
- Ketika AI menentukan intent adalah ekspor, `VoiceAssistant` menembakkan (dispatch) event tersebut.
- Komponen grafik mendengar event tersebut dan menjalankan fungsi pengunduhan High-Res PNG.

---

## 5. Cara AI Memahami Konteks Tanpa Script Kaku
Alih-alih menggunakan aturan kaku (*if-else* statements untuk keyword), sistem menggunakan kemampuan penalaran **LLM (Large Language Model)** dari Gemini. Salah satu kekuatan utama LLM adalah **NLU (Natural Language Understanding)**, yaitu kemampuan untuk memahami makna di balik kalimat manusia yang beragam:

1. **Fleksibilitas Kata**: User bisa berkata *"kembali"*, *"balik ke awal"*, *"home"*, atau *"dashboard"*, dan AI akan menyimpulkan hal yang sama: `action.path = "/"`.
2. **Pencarian Proyek Cerdas**: Jika user berkata *"Lihat proyek yang ada di Jepara"*, backend memberikan daftar proyek ke AI. AI akan menganalisis daftar tersebut, menemukan proyek dengan alamat "Jepara", lalu mengirim kembali instruksi `action.path = "/projects/24"`.
3. **Validasi Kondisi**: Jika user meminta *"export kurva S"* namun sedang tidak berada di halaman detail proyek (sehingga tidak ada konteks proyek spesifik), AI dirancang untuk membalas *"Tolong sebutkan nama proyeknya dulu"* alih-alih memberikan aksi yang salah.
