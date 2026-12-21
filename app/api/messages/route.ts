import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { denganLog, metodeTakDidukung, tandai } from "@/lib/log-keamanan";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NAME_MAX = 80;
const BODY_MAX = 500;

// Setiap permintaan dicatat di log keamanan (lib/log-keamanan.ts) tanpa isi
// pesan; `tandai` hanya menambahkan kode alasan untuk log.

// GET /api/messages — 20 pesan terbaru dari buku tamu.
export const GET = denganLog(async () => {
  try {
    const messages = await prisma.message.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return NextResponse.json({ messages });
  } catch (err) {
    console.error("GET /api/messages gagal:", err);
    return tandai(
      NextResponse.json(
        { error: "Database tidak tersedia.", messages: [] },
        { status: 503 },
      ),
      { reason: "db_unavailable" },
    );
  }
});

// POST /api/messages — simpan pesan baru.
export const POST = denganLog(async (request: Request) => {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return tandai(
      NextResponse.json({ error: "Body JSON tidak valid." }, { status: 400 }),
      { reason: "invalid_json" },
    );
  }

  const data = payload as { name?: unknown; body?: unknown };
  const name = typeof data.name === "string" ? data.name.trim() : "";
  const body = typeof data.body === "string" ? data.body.trim() : "";

  if (!name || !body) {
    return tandai(
      NextResponse.json(
        { error: "Nama dan pesan wajib diisi." },
        { status: 400 },
      ),
      { reason: "missing_fields" },
    );
  }
  if (name.length > NAME_MAX || body.length > BODY_MAX) {
    return tandai(
      NextResponse.json(
        { error: `Nama maks ${NAME_MAX} dan pesan maks ${BODY_MAX} karakter.` },
        { status: 400 },
      ),
      { reason: "too_long" },
    );
  }

  try {
    const message = await prisma.message.create({ data: { name, body } });
    return NextResponse.json({ message }, { status: 201 });
  } catch (err) {
    console.error("POST /api/messages gagal:", err);
    return tandai(
      NextResponse.json(
        { error: "Gagal menyimpan pesan." },
        { status: 503 },
      ),
      { reason: "db_unavailable" },
    );
  }
});

// Metode lain (PUT/PATCH/DELETE) tetap 405 seperti sebelumnya, kini tercatat.
const lain = metodeTakDidukung(["GET", "POST"]);
export const PUT = lain.tolak;
export const PATCH = lain.tolak;
export const DELETE = lain.tolak;
export const OPTIONS = lain.options;
