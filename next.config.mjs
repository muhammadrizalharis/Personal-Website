const isDev = process.env.NODE_ENV === "development";

// Content-Security-Policy disusun dari apa yang benar-benar dimuat situs ini:
// - Skrip & CSS hanya dari origin sendiri (/_next/static). Next.js menyisipkan
//   skrip inline (payload RSC) dan React SSR menulis atribut style="…", jadi
//   tanpa nonce 'unsafe-inline' tetap perlu. 'unsafe-eval' hanya untuk `next dev`.
// - Font di-host sendiri oleh next/font (tidak memanggil fonts.googleapis.com).
// - Gambar dari origin sendiri + data: (tekstur grain di globals.css).
// - fetch dari browser hanya ke /api/messages; GitHub & ORCID diambil di server.
// - <iframe> hanya untuk PDF sertifikat dari /api/certificates (origin sendiri).
// Bila kelak memasang analytics, embed, atau CDN, tambahkan sumbernya di sini.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Berlaku untuk semua respons.
const securityHeaders = [
  // Sama persis dengan bawaan Vercel untuk *.vercel.app; ditulis eksplisit agar
  // ikut terkirim saat self-host (Docker di balik Cloudflare) atau domain kustom.
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Build a self-contained server for small Docker images.
  // Vercel ignores this and uses its own build pipeline.
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  // Sertakan folder sertifikat (termasuk thumbnail .thumbs) ke dalam serverless
  // function saat deploy ke Vercel. Tanpa ini, fs.readdir/readFile atas
  // public/certificates gagal di runtime Vercel (folder public/ tidak ikut ke
  // dalam lambda) sehingga galeri & thumbnail kosong. Folder .thumbs ditulis
  // eksplisit karena glob default melewatkan direktori berawalan titik.
  outputFileTracingIncludes: {
    "/": [
      "./public/certificates/**/*",
      "./public/certificates/.thumbs/**/*",
    ],
    "/api/certificates/[file]": [
      "./public/certificates/**/*",
      "./public/certificates/.thumbs/**/*",
    ],
  },
  // Aturan CSP/X-Frame-Options sengaja tidak tumpang-tindih antar-path agar
  // tidak bergantung pada urutan penimpaan header.
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        // Semua path kecuali file sertifikat: tidak boleh dibingkai situs mana pun.
        source: "/:path((?!api/certificates/).*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        // PDF sertifikat dibuka di <iframe> lightbox milik situs ini sendiri,
        // jadi hanya origin sendiri yang boleh membingkainya.
        source: "/api/certificates/:file+",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;
