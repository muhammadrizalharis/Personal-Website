// Log keamanan terpadu ("log keamanan", spec v1 21 Des 2026) untuk web pribadi.
//
// Setiap kejadian dicetak sebagai SATU baris JSON ke stdout (console.log).
// Di Vercel baris ini masuk ke Runtime Logs (dashboard → Logs, atau `vercel logs`).
// Tidak ada file, cookie, database, atau layanan luar yang dipakai.
//
// Tidak pernah dicatat: query string, body permintaan/respons, isi pesan buku
// tamu, cookie, header Authorization, token, atau kata sandi.
//
// Modul ini sengaja tanpa import lokal dan hanya memakai Web Crypto, jadi bisa
// dipakai di middleware (edge), route handler (Node.js), instrumentation, dan tes
// `node --test`.

export const APP = "webpribadi";

/**
 * Id permintaan. Middleware selalu MENIMPA header ini dengan nilai baru (nilai
 * dari klien tidak pernah dipercaya karena di Vercel tidak ada proxy tepercaya
 * yang mengisinya), lalu route handler membacanya dari request agar baris log
 * dan header respons `X-Request-ID` memakai id yang sama.
 */
export const HEADER_RID = "x-request-id";
/** Waktu mulai (epoch ms) dari middleware; hanya untuk dur_ms galat render. */
export const HEADER_MULAI = "x-log-mulai";

export type Kejadian =
  | "API_CALL"
  | "NOT_FOUND"
  | "SCANNER"
  | "RATE_LIMITED"
  | "SERVER_ERROR"
  | "BAD_REQUEST";

export type Risiko = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

/** `Headers` (Request) atau objek header Node (instrumentation onRequestError). */
export type SumberHeader =
  | Headers
  | Readonly<Record<string, string | string[] | undefined>>;

export type Catatan = {
  event: Kejadian;
  method: string;
  /** Path atau URL lengkap; hanya pathname yang dicatat (tanpa query). */
  path: string;
  status: number;
  dur_ms: number;
  rid: string;
  headers: SumberHeader;
  reason?: string;
  detail?: string;
  risk?: Risiko;
  /** Bawaan: percaya header IP hanya bila berjalan di Vercel (lihat ipKlien). */
  percayaProxy?: boolean;
  /** Waktu kejadian (epoch ms); bawaan sekarang. */
  waktu?: number;
};

type Entri = Record<string, string | number>;

const BATAS_BARIS = 4000; // byte; spec: setiap baris < 4 KB

function ambil(h: SumberHeader, nama: string): string {
  if (typeof (h as Headers).get === "function") {
    return (h as Headers).get(nama) ?? "";
  }
  const v = (h as Record<string, string | string[] | undefined>)[nama];
  return Array.isArray(v) ? v.join(", ") : v ?? "";
}

/** Buang karakter kontrol (termasuk baris baru) agar satu kejadian = satu baris. */
function bersihkan(s: string): string {
  let out = "";
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c >= 0x20 && c !== 0x7f) out += ch;
  }
  return out;
}

function heks(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** ISO-8601 dengan milidetik dan offset +08:00 (WITA, tanpa DST). */
export function formatWaktu(ms: number): string {
  return new Date(ms + 8 * 3_600_000).toISOString().replace("Z", "+08:00");
}

/** Id permintaan baru: 16 heks (64 bit acak). */
export function ridBaru(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return heks(b);
}

export function ridSah(v: string | null | undefined): v is string {
  return typeof v === "string" && /^[0-9a-f]{16}$/.test(v);
}

// Path yang TIDAK dilewati middleware (cermin `config.matcher` di middleware.ts).
// Di path ini x-request-id pasti berasal dari klien, jadi tidak dipercaya.
const TANPA_MIDDLEWARE = /^\/_next\/(?:static\/|image)/;

/** rid dari middleware bila ada & sah; selain itu id baru. */
export function ridDari(
  h: SumberHeader,
  path: string,
): { rid: string; dariMiddleware: boolean } {
  const v = ambil(h, HEADER_RID);
  return ridSah(v) && !TANPA_MIDDLEWARE.test(jalurBersih(path))
    ? { rid: v, dariMiddleware: true }
    : { rid: ridBaru(), dariMiddleware: false };
}

/**
 * Di Vercel, edge Vercel adalah satu-satunya proxy dan ia MENIMPA
 * X-Forwarded-For / X-Real-IP dengan IP klien asli (header dari klien tidak
 * diteruskan), jadi header itu bisa dipercaya. Di luar Vercel (next start,
 * Docker) aplikasi tidak bisa memeriksa peer TCP, jadi header IP tidak
 * dipercaya sama sekali dan ip dicatat "unknown".
 */
export function diVercel(): boolean {
  return typeof process !== "undefined" && process.env?.VERCEL === "1";
}

function ipSah(v: string): boolean {
  return /^[0-9A-Fa-f.:]{2,45}$/.test(v) && /[.:]/.test(v);
}

export function ipKlien(h: SumberHeader, percayaProxy: boolean = diVercel()): string {
  if (!percayaProxy) return "unknown";
  for (const nama of ["x-real-ip", "x-forwarded-for", "x-vercel-forwarded-for"]) {
    const v = (ambil(h, nama).split(",")[0] ?? "").trim();
    if (ipSah(v)) return v;
  }
  return "unknown";
}

/** Hanya pathname (tanpa query/fragmen), maks 300 karakter. */
export function jalurBersih(pathAtauUrl: string): string {
  let p = pathAtauUrl || "/";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) {
    try {
      p = new URL(p).pathname;
    } catch {
      p = "/";
    }
  }
  const potong = p.search(/[?#]/);
  if (potong >= 0) p = p.slice(0, potong);
  if (!p.startsWith("/")) p = `/${p}`;
  return bersihkan(p).slice(0, 300);
}

function metode(m: string): string {
  const v = (m || "").toUpperCase();
  return /^[A-Z]{1,16}$/.test(v) ? v : "OTHER";
}

/** Referer: origin + path saja (tanpa query), maks 200 karakter. */
function asal(h: SumberHeader): string | undefined {
  const r = ambil(h, "referer");
  if (!r) return undefined;
  try {
    const u = new URL(r);
    if (u.origin === "null") return undefined;
    return bersihkan(u.origin + u.pathname).slice(0, 200);
  } catch {
    return undefined;
  }
}

const HEADER_SIDIK = [
  "user-agent",
  "accept-language",
  "accept-encoding",
  "sec-ch-ua",
  "sec-ch-ua-platform",
  "sec-ch-ua-mobile",
];

/** fp: 16 heks pertama sha256("UA|Accept-Language|Accept-Encoding|Sec-CH-UA|…"). */
export async function sidikPerangkat(h: SumberHeader): Promise<string> {
  const data = new TextEncoder().encode(HEADER_SIDIK.map((n) => ambil(h, n)).join("|"));
  const hash = await crypto.subtle.digest("SHA-256", data);
  return heks(new Uint8Array(hash)).slice(0, 16);
}

// Pola jalur yang tidak pernah sah untuk situs Next.js ini (tidak ada PHP,
// WordPress, file tersembunyi, panel admin, dsb.). Hanya dipakai untuk
// MENGGOLONGKAN respons 404 sebagai SCANNER — tidak pernah memblokir apa pun.
const POLA_PEMINDAI: RegExp[] = [
  // Segmen berawalan titik (.env, .git, .aws, .ssh, .DS_Store, .htaccess, …),
  // kecuali /.well-known/ yang sah.
  /(?:^|\/)\.(?!well-known(?:\/|$))[^/]/,
  // Skrip sisi-server, cadangan, konfigurasi, kunci.
  /\.(?:php\d?|phtml|phar|aspx?|ashx|asmx|jspx?|do|action|cgi|pl|env|ini|conf|cfg|config|ya?ml|toml|sql|sqlite3?|db|bak|backup|old|orig|save|swp|tmp|log|pem|key|p12|pfx)(?:\/|$)/,
  // Aplikasi/panel yang biasa dicari pemindai otomatis.
  /(?:^|\/)(?:wp-[^/]*|wordpress|xmlrpc|phpmyadmin|phpinfo|pma|myadmin|adminer|cgi-bin|vendor\/phpunit|server-status|server-info|actuator|boaform|hnap1|_ignition|telescope|solr|jenkins|manager\/html|owa|ecp|autodiscover|remote\/(?:login|fgt_lang)|geoserver|druid)(?:\/|$|\.)/,
  // Berkas sistem (sisa path traversal setelah normalisasi URL).
  /(?:^|\/)(?:etc\/(?:passwd|shadow|hosts)|proc\/self|win\.ini|boot\.ini)(?:\/|$)/,
];

/**
 * Menggolongkan path sebagai jalur pemindai. Hasil: "path_traversal",
 * "scanner_path", atau null bila tampak biasa.
 */
export function jenisPemindai(path: string): "path_traversal" | "scanner_path" | null {
  const mentah = jalurBersih(path).toLowerCase();
  let urai: string;
  try {
    urai = decodeURIComponent(mentah);
  } catch {
    return "scanner_path"; // persen-enkode rusak: khas fuzzer
  }
  if (
    /(?:^|[/\\])\.\.(?:[/\\]|$)/.test(urai) ||
    urai.includes("\\") ||
    urai.includes("\0") ||
    /%25(?:2e|2f|5c)|%c0%ae|%c0%af/.test(mentah)
  ) {
    return "path_traversal";
  }
  return POLA_PEMINDAI.some((re) => re.test(urai)) ? "scanner_path" : null;
}

export function kejadianDariStatus(status: number): Kejadian {
  if (status === 429) return "RATE_LIMITED";
  if (status === 404) return "NOT_FOUND";
  if (status >= 500) return "SERVER_ERROR";
  if (status === 400) return "BAD_REQUEST";
  return "API_CALL";
}

function risikoBawaan(e: Kejadian): Risiko {
  return e === "SCANNER" ? "HIGH" : "LOW";
}

function kode(v: string): string | undefined {
  const k = v.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 40);
  return k || undefined;
}

/** Menyusun objek log (urutan kunci mengikuti spec). Tidak melempar galat. */
export async function buatEntri(c: Catatan): Promise<Entri> {
  const percaya = c.percayaProxy ?? diVercel();
  const e: Entri = {
    ts: formatWaktu(c.waktu ?? Date.now()),
    app: APP,
    event: c.event,
    ip: ipKlien(c.headers, percaya),
    method: metode(c.method),
    path: jalurBersih(c.path),
    status: Number.isInteger(c.status) && c.status >= 0 ? c.status : 0,
    dur_ms: Number.isFinite(c.dur_ms) ? Math.max(0, Math.round(c.dur_ms)) : 0,
    rid: ridSah(c.rid) ? c.rid : ridBaru(),
  };
  const ua = bersihkan(ambil(c.headers, "user-agent")).slice(0, 200);
  if (ua) e.ua = ua;
  const ref = asal(c.headers);
  if (ref) e.ref = ref;
  e.fp = await sidikPerangkat(c.headers);
  e.risk = c.risk ?? risikoBawaan(c.event);
  const reason = c.reason ? kode(c.reason) : undefined;
  if (reason) e.reason = reason;
  const detail = c.detail ? bersihkan(c.detail).slice(0, 200) : "";
  if (detail) e.detail = detail;
  if (percaya) {
    // Lokasi kasar dari edge Vercel (bukan lookup GeoIP di aplikasi).
    const negara = ambil(c.headers, "x-vercel-ip-country").trim();
    if (/^[A-Z]{2}$/.test(negara)) e.country = negara;
    const kotaMentah = ambil(c.headers, "x-vercel-ip-city");
    if (kotaMentah) {
      let kota = kotaMentah;
      try {
        kota = decodeURIComponent(kotaMentah);
      } catch {
        // biarkan apa adanya
      }
      kota = bersihkan(kota).trim().slice(0, 64);
      if (kota) e.city = kota;
    }
  }
  return e;
}

/** Cetak satu baris JSON ke stdout. Tidak pernah melempar galat. */
export async function catat(c: Catatan): Promise<void> {
  try {
    const e = await buatEntri(c);
    let baris = JSON.stringify(e);
    if (new TextEncoder().encode(baris).length >= BATAS_BARIS) {
      delete e.ua;
      delete e.ref;
      delete e.detail;
      delete e.city;
      baris = JSON.stringify(e);
    }
    console.log(baris);
  } catch {
    // Log tidak boleh mengganggu permintaan.
  }
}

// ---------------------------------------------------------------------------
// Pembungkus route handler

type Tanda = {
  /** Kode alasan singkat, mis. "invalid_json", "db_unavailable". */
  reason?: string;
  detail?: string;
  /** Paksa jenis kejadian (mis. SCANNER untuk nama file traversal). */
  event?: Kejadian;
  /** Respons berupa aset (gambar/thumbnail): tidak dicatat bila status < 400. */
  aset?: boolean;
};

const tandaRespons = new WeakMap<Response, Tanda>();

/** Lampirkan info log ke respons tanpa mengubah isinya. */
export function tandai<T extends Response>(res: T, tanda: Tanda): T {
  tandaRespons.set(res, tanda);
  return res;
}

// Spec §7: aset statis dan health check tidak dicatat kecuali status >= 400.
const POLA_ASET =
  /^\/(?:_next|static|assets)\/|(?:^|\/)(?:favicon[^/]*|robots\.txt|manifest[^/]*|site\.webmanifest)$|\.(?:js|css|png|jpe?g|gif|svg|ico|webp|woff2?|map)$/i;
const POLA_HEALTH = /(?:^|\/)healthz?$/i;

export function perluDicatat(path: string, status: number, aset = false): boolean {
  if (status >= 400) return true;
  const p = jalurBersih(path);
  return !(aset || POLA_ASET.test(p) || POLA_HEALTH.test(p));
}

/** Catat satu respons route handler (dipakai denganLog dan catch-all 404). */
export async function catatRespons(
  req: Request,
  res: Response,
  mulai: number,
): Promise<void> {
  try {
    const tanda = tandaRespons.get(res) ?? {};
    const path = jalurBersih(req.url);
    const status = res.status;
    if (!perluDicatat(path, status, tanda.aset)) return;

    let event = tanda.event ?? kejadianDariStatus(status);
    let reason = tanda.reason;
    if (!tanda.event && status === 404) {
      const pemindai = jenisPemindai(path);
      if (pemindai) {
        event = "SCANNER";
        reason = reason ?? pemindai;
      }
    }
    if (event === "RATE_LIMITED") reason = reason ?? "rate_limited";

    const { rid, dariMiddleware } = ridDari(req.headers, path);
    if (!dariMiddleware) {
      // Middleware tidak berjalan (mis. dihapus): kembalikan id kita sendiri.
      try {
        res.headers.set("X-Request-ID", rid);
      } catch {
        // header respons immutable: abaikan
      }
    }
    await catat({
      event,
      method: req.method,
      path,
      status,
      dur_ms: Date.now() - mulai,
      rid,
      headers: req.headers,
      reason,
      detail: tanda.detail,
    });
  } catch {
    // Log tidak boleh mengganggu permintaan.
  }
}

/**
 * Bungkus route handler: catat API_CALL / BAD_REQUEST / NOT_FOUND / SCANNER /
 * RATE_LIMITED / SERVER_ERROR sesuai status respons. Galat yang dilempar handler
 * TIDAK ditangkap di sini (Next.js tetap mencatat stack trace-nya) — galat itu
 * dicatat sebagai SERVER_ERROR oleh `onRequestError` di instrumentation.ts.
 */
export function denganLog<R extends Request, C = unknown>(
  handler: (req: R, ctx: C) => Response | Promise<Response>,
): (req: R, ctx: C) => Promise<Response> {
  return async (req: R, ctx: C) => {
    const mulai = Date.now();
    const res = await handler(req, ctx);
    await catatRespons(req, res, mulai);
    return res;
  };
}

/**
 * Handler untuk metode yang tidak didukung sebuah route, agar percobaan seperti
 * `DELETE /api/messages` ikut tercatat. Hasilnya setara bawaan Next.js: 405
 * tanpa body (kini dengan header Allow), dan OPTIONS 204 dengan header Allow
 * yang sama persis dengan yang dibuat Next.js otomatis.
 */
export function metodeTakDidukung(didukung: string[]) {
  const ada = new Set(didukung.map((m) => m.toUpperCase()));
  ada.add("OPTIONS");
  if (ada.has("GET")) ada.add("HEAD");
  const allow = [...ada].sort().join(", ");
  const tolak = denganLog(async () =>
    tandai(new Response(null, { status: 405, headers: { Allow: allow } }), {
      reason: "method_not_allowed",
    }),
  );
  const options = denganLog(
    async () => new Response(null, { status: 204, headers: { Allow: allow } }),
  );
  return { tolak, options };
}

/** Catat galat yang tak tertangani (render halaman / route handler). */
export async function catatGalat(
  request: Readonly<{ path: string; method: string; headers: SumberHeader }>,
  konteks: Readonly<{ routeType?: string; routePath?: string }>,
): Promise<void> {
  try {
    const { rid } = ridDari(request.headers, request.path);
    const mulai = Number(ambil(request.headers, HEADER_MULAI));
    const selisih = Date.now() - mulai;
    const dur = Number.isFinite(mulai) && mulai > 0 && selisih >= 0 && selisih < 600_000 ? selisih : 0;
    await catat({
      event: "SERVER_ERROR",
      method: request.method,
      path: request.path,
      status: 500,
      dur_ms: dur,
      rid,
      headers: request.headers,
      reason: "unhandled_error",
      detail: `${konteks.routeType ?? "?"} ${konteks.routePath ?? "?"}`,
    });
  } catch {
    // Log tidak boleh mengganggu permintaan.
  }
}
