import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { denganLog, metodeTakDidukung, tandai } from "@/lib/log-keamanan";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET /api/health — status aplikasi + konektivitas database.
// Log keamanan hanya mencatat respons gagal (>= 400) dari endpoint ini.
export const GET = denganLog(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", database: "up" });
  } catch {
    return tandai(
      NextResponse.json(
        { status: "degraded", database: "down" },
        { status: 503 },
      ),
      { reason: "db_unavailable" },
    );
  }
});

const lain = metodeTakDidukung(["GET"]);
export const POST = lain.tolak;
export const PUT = lain.tolak;
export const PATCH = lain.tolak;
export const DELETE = lain.tolak;
export const OPTIONS = lain.options;
