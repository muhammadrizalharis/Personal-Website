import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { denganLog, metodeTakDidukung, tandai } from "@/lib/log-keamanan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".pdf": "application/pdf",
};

const CERT_DIR = path.join(process.cwd(), "public", "certificates");

function isSafe(name: string): boolean {
  return !(name.includes("/") || name.includes("\\") || name.includes("..") || name.startsWith("."));
}

// Log keamanan: PDF yang dibuka tercatat sebagai API_CALL; thumbnail dan gambar
// (aset) hanya tercatat bila gagal; nama file mencurigakan tercatat SCANNER.
export const GET = denganLog(async (req: NextRequest, { params }: { params: Promise<{ file: string }> }) => {
  const { file } = await params;
  let name: string;
  try {
    name = decodeURIComponent(file);
  } catch {
    // Persen-enkode rusak (khas fuzzer): 404, bukan galat 500.
    return tandai(new Response("Not found", { status: 404 }), {
      event: "SCANNER",
      reason: "scanner_path",
    });
  }
  if (!isSafe(name)) {
    const traversal = name.includes("..") || name.includes("/") || name.includes("\\");
    return tandai(new Response("Not found", { status: 404 }), {
      event: "SCANNER",
      reason: traversal ? "path_traversal" : "scanner_path",
    });
  }

  const wantThumb = req.nextUrl.searchParams.get("thumb") === "1";

  // Thumbnail: halaman pertama PDF yang sudah dirender ke PNG di .thumbs/.
  if (wantThumb) {
    const base = name.replace(/\.[^.]+$/, "");
    const thumbPath = path.join(CERT_DIR, ".thumbs", `${base}.png`);
    try {
      const data = await fs.readFile(thumbPath);
      return tandai(
        new Response(data as unknown as BodyInit, {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=300",
          },
        }),
        { aset: true },
      );
    } catch {
      return new Response("Not found", { status: 404 });
    }
  }

  const ext = path.extname(name).toLowerCase();
  const contentType = CONTENT_TYPES[ext];
  if (!contentType) {
    return new Response("Not found", { status: 404 });
  }

  const filePath = path.join(CERT_DIR, name);
  try {
    const data = await fs.readFile(filePath);
    return new Response(data as unknown as BodyInit, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${name}"`,
        "Cache-Control": "public, max-age=60",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
});

const lain = metodeTakDidukung(["GET"]);
export const POST = lain.tolak;
export const PUT = lain.tolak;
export const PATCH = lain.tolak;
export const DELETE = lain.tolak;
export const OPTIONS = lain.options;
