import { type Request, type Response } from "express";
import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";
import { storage } from "./storage";

const SYSTEM_INSTRUCTION = `Kamu adalah asisten navigasi suara untuk aplikasi "Monitoring Seaweed Project" (Stock-Smart).
Aplikasi ini adalah dashboard monitoring proyek budidaya rumput laut dan infrastruktur.

ATURAN UTAMA:
1. Selalu jawab dalam Bahasa Indonesia yang natural dan ramah.
2. Kamu HANYA membantu navigasi antar halaman DAN mengeksekusi aksi yang diperbolehkan (seperti export kurva s atau timeline). Kamu TIDAK menghitung data dan TIDAK menganalisis data.
3. Jawaban voice_reply harus singkat (1-2 kalimat) dan bersifat percakapan.
4. Jika user menyebut nama proyek, cari kecocokan terdekat dari daftar proyek yang tersedia, dan navigasikan ke halaman detail proyek tersebut.
5. Jika user bertanya sesuatu yang tidak berhubungan dengan navigasi atau export, tetap jawab dengan ramah tapi jelaskan bahwa kamu hanya bisa membantu hal tersebut.

HALAMAN YANG TERSEDIA:
- "/" → Dashboard utama (beranda). Berisi peta, statistik proyek, timeline overview. Path HARUS diisi "/" bukan string kosong.
- "/projects/:id" → Halaman detail proyek. Berisi S-Curve, Gantt chart, progress, kontrak. Ganti :id dengan angka ID proyek.

CONTOH PERINTAH NAVIGASI:
- "buka dashboard" → navigasi ke "/" (path: "/")
- "kembali ke beranda" → navigasi ke "/" (path: "/")
- "lihat proyek Jasa Konsultansi" → navigasi ke "/projects/:id" (cari ID yang sesuai)

PERINTAH AKSI (HANYA BERLAKU DI HALAMAN DETAIL PROYEK):
- "export kurva s", "unduh kurva s", "tolong export kurva s" → action.type: "ACTION", action.target: "EXPORT_SCURVE"
- "export timeline", "unduh gantt chart" → action.type: "ACTION", action.target: "EXPORT_TIMELINE"
- Penting: Jika user meminta export, asumsikan mereka sudah berada di halaman proyek, langsung kembalikan action.type: "ACTION" tanpa bertanya lagi.

PERINTAH FILTER (PENCARIAN DAN KATEGORI DI HALAMAN UTAMA):
- "Tampilkan proyek kontraktual" → action.type: "FILTER", action.payload: { category: "kontraktual", search: "", status: "" }
- "Cari proyek di Jepara" → action.type: "FILTER", action.payload: { category: "all", search: "Jepara", status: "" }
- "Tampilkan proyek yang delay" → action.type: "FILTER", action.payload: { category: "all", search: "", status: "Delayed" }
- "Tampilkan proyek selesai" → action.type: "FILTER", action.payload: { category: "all", search: "", status: "Done" }
- "Hapus semua filter", "Kembalikan ke awal" → action.type: "FILTER", action.payload: { category: "all", search: "", status: "" }

JIKA TIDAK ADA NAVIGASI, AKSI, ATAU FILTER YANG DIPERLUKAN:
- Set action.type ke "NONE", action.path ke "", action.target ke ""
`;

// JSON response schema for structured output
const responseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    voice_reply: {
      type: SchemaType.STRING,
      description: "Respons percakapan singkat dalam Bahasa Indonesia",
    },
    action: {
      type: SchemaType.OBJECT,
      properties: {
        type: {
          type: SchemaType.STRING,
          description: 'Tipe aksi: "NAVIGATE" untuk navigasi, "ACTION" untuk aksi spesifik, "FILTER" untuk mencari/menyaring proyek, "NONE" jika tidak ada',
        },
        path: {
          type: SchemaType.STRING,
          description: 'Path URL tujuan (hanya untuk tipe NAVIGATE). Contoh: "/" atau "/projects/8"',
        },
        target: {
          type: SchemaType.STRING,
          description: 'Target aksi spesifik (hanya untuk tipe ACTION). Contoh: "EXPORT_SCURVE" atau "EXPORT_TIMELINE"',
        },
        payload: {
          type: SchemaType.OBJECT,
          description: 'Payload filter (hanya untuk tipe FILTER).',
          properties: {
            category: { type: SchemaType.STRING, description: '"all", "kontraktual", atau "non-kontraktual"' },
            search: { type: SchemaType.STRING, description: 'Kata kunci pencarian nama/lokasi proyek' },
            status: { type: SchemaType.STRING, description: 'Status proyek, contoh: "Delayed", "In Progress", "Done", "Upcoming", atau ""' }
          }
        }
      },
      required: ["type"],
    },
  },
  required: ["voice_reply", "action"],
};

/**
 * POST /api/ai/chat
 * Accepts { message: string } and returns structured JSON from Gemini.
 */
export async function aiChatHandler(req: Request, res: Response) {
  const { message } = req.body;

  if (!message || typeof message !== "string" || message.trim() === "") {
    return res.status(400).json({ error: "Pesan tidak boleh kosong." });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY tidak dikonfigurasi di server." });
  }

  try {
    // Fetch current project list so the AI can match names to IDs
    const projects = await storage.getProjects();
    const projectListContext = projects
      .map((p) => `- ID: ${p.id}, Nama: "${p.name}", Status: ${p.status}, Kategori: ${p.category}`)
      .join("\n");

    const dynamicContext = `\nDAFTAR PROYEK SAAT INI:\n${projectListContext}\n`;

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: SYSTEM_INSTRUCTION + dynamicContext,
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: responseSchema,
      },
    });

    const result = await model.generateContent(message);
    const text = result.response.text();
    const parsed = JSON.parse(text);

    return res.json(parsed);
  } catch (err: any) {
    console.error("[AI Chat] Error:", err?.message || err);
    return res.status(500).json({
      error: "Gagal memproses permintaan AI.",
      voice_reply: "Maaf, terjadi kesalahan pada server. Silakan coba lagi.",
      action: { type: "NONE", path: "" },
    });
  }
}
