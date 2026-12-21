import { NextResponse, type NextRequest } from "next/server";
import { HEADER_MULAI, HEADER_RID, ridBaru } from "./lib/log-keamanan";

// Memberi setiap permintaan id unik (rid) untuk log keamanan:
// - selalu MENIMPA header x-request-id dari klien (di Vercel tidak ada proxy
//   tepercaya yang mengisinya), lalu meneruskannya ke route handler;
// - mengembalikannya sebagai header respons `X-Request-ID`.
// Middleware ini tidak mencatat, memblokir, atau mengubah isi respons apa pun.
export function middleware(req: NextRequest) {
  try {
    const rid = ridBaru();
    const headers = new Headers(req.headers);
    headers.set(HEADER_RID, rid);
    headers.set(HEADER_MULAI, String(Date.now()));
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("X-Request-ID", rid);
    return res;
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  // Semua path kecuali aset build Next.js. Path yang tidak ada dan file di
  // public/ sengaja ikut, karena route handler hanya memercayai x-request-id
  // yang sudah ditimpa di sini. Bila diubah, samakan TANPA_MIDDLEWARE di
  // lib/log-keamanan.ts.
  matcher: ["/((?!_next/static/|_next/image).*)"],
};
