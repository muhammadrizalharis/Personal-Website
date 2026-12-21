import { denganLog } from "@/lib/log-keamanan";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Semua permintaan yang tidak cocok dengan halaman, route API, atau file di
// public/ berakhir di sini: dijawab 404 dan dicatat sebagai NOT_FOUND, atau
// SCANNER bila path-nya khas pemindai (/.env, /wp-login.php, traversal, …).
// Tanpa route ini, 404 dilayani statis oleh CDN Vercel dan tidak pernah tercatat.
const HALAMAN_404 = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>404: Halaman tidak ditemukan</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#080b14;color:#e8e6e3;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif">
<main style="text-align:center;padding:24px">
<h1 style="margin:0 0 12px;font-size:24px;font-weight:500">404 · Halaman tidak ditemukan</h1>
<p style="margin:0"><a href="/" style="color:#e5a93c">Kembali ke beranda</a></p>
</main>
</body>
</html>
`;

const tidakDitemukan = denganLog(
  async (req: Request) =>
    new Response(req.method === "HEAD" ? null : HALAMAN_404, {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }),
);

export const GET = tidakDitemukan;
export const HEAD = tidakDitemukan;
export const POST = tidakDitemukan;
export const PUT = tidakDitemukan;
export const PATCH = tidakDitemukan;
export const DELETE = tidakDitemukan;
export const OPTIONS = tidakDitemukan;
