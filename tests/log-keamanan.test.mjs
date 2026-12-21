// Tes log keamanan (spec v1 §8). Jalankan: npm test  (Node >= 22.18, memakai
// type stripping bawaan Node untuk mengimpor lib/log-keamanan.ts langsung).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  APP,
  buatEntri,
  catatGalat,
  denganLog,
  formatWaktu,
  ipKlien,
  jalurBersih,
  jenisPemindai,
  kejadianDariStatus,
  metodeTakDidukung,
  perluDicatat,
  ridBaru,
  sidikPerangkat,
  tandai,
} from "../lib/log-keamanan.ts";

const WAJIB = ["ts", "app", "event", "ip", "method", "path", "status", "dur_ms", "rid"];
const RAHASIA = ["RAHASIA-Q1", "RAHASIA-Q2", "RAHASIA-AUTH", "RAHASIA-COOKIE", "RAHASIA-KEY", "RAHASIA-BODY", "RAHASIA-FRAG"];

/** Jalankan fn sambil menangkap console.log; kembalikan baris yang tercetak. */
async function tangkap(fn) {
  const asli = console.log;
  const baris = [];
  console.log = (...a) => baris.push(a.join(" "));
  try {
    await fn();
  } finally {
    console.log = asli;
  }
  return baris;
}

function cekBentuk(e) {
  for (const k of WAJIB) assert.ok(k in e, `kunci wajib hilang: ${k}`);
  assert.equal(e.app, APP);
  assert.match(e.ts, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}\+08:00$/);
  assert.match(e.rid, /^[0-9a-f]{16}$/);
  assert.equal(typeof e.status, "number");
  assert.ok(Number.isInteger(e.status));
  assert.equal(typeof e.dur_ms, "number");
  assert.ok(Number.isInteger(e.dur_ms) && e.dur_ms >= 0);
  assert.ok(!String(e.path).includes("?"), "path tidak boleh memuat query");
  for (const [k, v] of Object.entries(e)) {
    assert.ok(v !== null && v !== undefined, `nilai null/undefined pada ${k}`);
  }
}

test("formatWaktu: ISO-8601 milidetik dengan offset +08:00", () => {
  assert.equal(formatWaktu(Date.UTC(2026, 11, 21, 10, 15, 32, 418)), "2026-12-21T18:15:32.418+08:00");
  assert.equal(formatWaktu(Date.UTC(2026, 11, 31, 16, 0, 0, 5)), "2027-01-01T00:00:00.005+08:00");
});

test("ridBaru: 16 heks acak dan unik", () => {
  const s = new Set();
  for (let i = 0; i < 2000; i++) {
    const r = ridBaru();
    assert.match(r, /^[0-9a-f]{16}$/);
    s.add(r);
  }
  assert.equal(s.size, 2000);
});

test("buatEntri: kunci wajib, tipe, tanpa null, urutan kunci", async () => {
  const e = await buatEntri({
    event: "API_CALL",
    method: "get",
    path: "https://contoh.test/api/messages?x=1#frag",
    status: 200,
    dur_ms: 12.6,
    rid: "0123456789abcdef",
    headers: new Headers({ "user-agent": "UjiUA/1.0", referer: "https://contoh.test/halaman?token=abc#x" }),
    percayaProxy: false,
  });
  cekBentuk(e);
  assert.deepEqual(Object.keys(e).slice(0, 9), WAJIB);
  assert.equal(e.method, "GET");
  assert.equal(e.path, "/api/messages");
  assert.equal(e.dur_ms, 13);
  assert.equal(e.ua, "UjiUA/1.0");
  assert.equal(e.ref, "https://contoh.test/halaman");
  assert.match(e.fp, /^[0-9a-f]{16}$/);
  assert.equal(e.risk, "LOW");
  assert.equal(e.ip, "unknown");
  assert.ok(!("port" in e) && !("did" in e) && !("country" in e));
});

test("jalurBersih: hanya pathname, maks 300 karakter, tanpa query/fragmen", () => {
  assert.equal(jalurBersih("/a/b?password=x"), "/a/b");
  assert.equal(jalurBersih("/a#b"), "/a");
  assert.equal(jalurBersih("https://h.test/x/y?z=1"), "/x/y");
  assert.equal(jalurBersih("tanpa-garis"), "/tanpa-garis");
  assert.equal(jalurBersih(`/${"a".repeat(1000)}`).length, 300);
  assert.equal(jalurBersih(""), "/");
});

test("tidak ada rahasia: query, body, Authorization, cookie, API key tidak tercatat", async () => {
  const handler = denganLog(async (req) => {
    await req.text(); // handler membaca body; log tetap tidak boleh memuatnya
    return tandai(new Response("x", { status: 400 }), { reason: "invalid_json" });
  });
  const req = new Request("https://contoh.test/api/messages?token=RAHASIA-Q1&password=RAHASIA-Q2#RAHASIA-FRAG", {
    method: "POST",
    headers: {
      authorization: "Bearer RAHASIA-AUTH",
      cookie: "sesi=RAHASIA-COOKIE",
      "x-api-key": "RAHASIA-KEY",
      "content-type": "application/json",
      "user-agent": "UjiUA/1.0",
    },
    body: JSON.stringify({ name: "a", body: "password=RAHASIA-BODY" }),
  });
  const baris = await tangkap(() => handler(req, undefined));
  assert.equal(baris.length, 1);
  for (const r of RAHASIA) assert.ok(!baris[0].includes(r), `bocor: ${r}`);
  const e = JSON.parse(baris[0]);
  cekBentuk(e);
  assert.equal(e.event, "BAD_REQUEST");
  assert.equal(e.reason, "invalid_json");
  assert.equal(e.path, "/api/messages");
  assert.equal(e.method, "POST");
});

test("aturan percaya: header IP palsu diabaikan di luar Vercel", async () => {
  const h = new Headers({
    "x-real-ip": "192.0.2.66",
    "x-forwarded-for": "192.0.2.77, 192.0.2.88",
    "x-vercel-forwarded-for": "192.0.2.99",
    "x-vercel-ip-country": "ZZ",
    "x-vercel-ip-city": "Kota%20Palsu",
  });
  assert.equal(ipKlien(h, false), "unknown");
  const e = await buatEntri({ event: "API_CALL", method: "GET", path: "/", status: 200, dur_ms: 0, rid: "x", headers: h, percayaProxy: false });
  assert.equal(e.ip, "unknown");
  assert.ok(!("country" in e) && !("city" in e));

  const asli = process.env.VERCEL;
  try {
    delete process.env.VERCEL;
    assert.equal(ipKlien(h), "unknown");
    process.env.VERCEL = "1";
    assert.equal(ipKlien(h), "192.0.2.66");
  } finally {
    if (asli === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = asli;
  }
});

test("aturan percaya: di Vercel pakai x-real-ip, lalu x-forwarded-for; nilai rusak ditolak", async () => {
  assert.equal(ipKlien(new Headers({ "x-real-ip": "203.0.113.7" }), true), "203.0.113.7");
  assert.equal(ipKlien(new Headers({ "x-real-ip": "2001:db8::1" }), true), "2001:db8::1");
  assert.equal(ipKlien(new Headers({ "x-real-ip": "<script>", "x-forwarded-for": "198.51.100.2, 10.0.0.1" }), true), "198.51.100.2");
  assert.equal(ipKlien(new Headers({ "x-forwarded-for": "bukan ip" }), true), "unknown");
  assert.equal(ipKlien(new Headers({}), true), "unknown");
  const e = await buatEntri({
    event: "API_CALL", method: "GET", path: "/", status: 200, dur_ms: 0, rid: "x",
    headers: new Headers({ "x-real-ip": "203.0.113.7", "x-vercel-ip-country": "ID", "x-vercel-ip-city": "Makassar%20Kota" }),
    percayaProxy: true,
  });
  assert.equal(e.ip, "203.0.113.7");
  assert.equal(e.country, "ID");
  assert.equal(e.city, "Makassar Kota");
});

test("fp: 16 heks pertama sha256 enam header, stabil, beda bila UA beda", async () => {
  const nilai = {
    "user-agent": "Mozilla/5.0 Uji",
    "accept-language": "id-ID,id;q=0.9",
    "accept-encoding": "gzip, br",
    "sec-ch-ua": '"Chromium";v="159"',
    "sec-ch-ua-platform": '"Linux"',
    "sec-ch-ua-mobile": "?0",
  };
  const harap = createHash("sha256").update(Object.values(nilai).join("|")).digest("hex").slice(0, 16);
  assert.equal(await sidikPerangkat(new Headers(nilai)), harap);
  assert.equal(await sidikPerangkat(nilai), harap); // objek header Node (onRequestError)
  const lain = await sidikPerangkat(new Headers({ ...nilai, "user-agent": "Lain" }));
  assert.notEqual(lain, harap);
  assert.equal(await sidikPerangkat(new Headers()), createHash("sha256").update("|||||").digest("hex").slice(0, 16));
});

test("X-Request-ID: rid dari middleware dipakai; tanpa middleware dibuat baru dan dikembalikan", async () => {
  const h = denganLog(async () => new Response("ok"));
  // Dengan middleware: request membawa rid sah → log memakai rid itu,
  // header respons diisi oleh middleware (bukan oleh pembungkus).
  let res;
  let baris = await tangkap(async () => {
    res = await h(new Request("https://contoh.test/api/messages", { headers: { "x-request-id": "00112233aabbccdd" } }), undefined);
  });
  assert.equal(JSON.parse(baris[0]).rid, "00112233aabbccdd");
  assert.equal(res.headers.get("x-request-id"), null);

  // Tanpa rid sah (nilai klien aneh): rid baru, dan dikembalikan di respons.
  baris = await tangkap(async () => {
    res = await h(new Request("https://contoh.test/api/messages", { headers: { "x-request-id": "BUKAN-RID-SAH" } }), undefined);
  });
  const e = JSON.parse(baris[0]);
  assert.match(e.rid, /^[0-9a-f]{16}$/);
  assert.equal(res.headers.get("x-request-id"), e.rid);

  // Path yang tidak dilewati middleware (/_next/static): rid klien yang
  // tampak sah pun tidak dipercaya.
  const h404 = denganLog(async () => new Response(null, { status: 404 }));
  baris = await tangkap(async () => {
    res = await h404(new Request("https://contoh.test/_next/static/chunks/x.js", { headers: { "x-request-id": "00112233aabbccdd" } }), undefined);
  });
  const e2 = JSON.parse(baris[0]);
  assert.notEqual(e2.rid, "00112233aabbccdd");
  assert.equal(res.headers.get("x-request-id"), e2.rid);
});

test("penggolongan kejadian dari status", () => {
  assert.equal(kejadianDariStatus(200), "API_CALL");
  assert.equal(kejadianDariStatus(201), "API_CALL");
  assert.equal(kejadianDariStatus(405), "API_CALL");
  assert.equal(kejadianDariStatus(400), "BAD_REQUEST");
  assert.equal(kejadianDariStatus(404), "NOT_FOUND");
  assert.equal(kejadianDariStatus(429), "RATE_LIMITED");
  assert.equal(kejadianDariStatus(500), "SERVER_ERROR");
  assert.equal(kejadianDariStatus(503), "SERVER_ERROR");
});

test("pembungkus: 404 jalur pemindai → SCANNER HIGH; 404 biasa → NOT_FOUND; 429 → RATE_LIMITED", async () => {
  const h404 = denganLog(async () => new Response(null, { status: 404 }));
  let [b] = await tangkap(() => h404(new Request("https://contoh.test/.env?x=1"), undefined));
  let e = JSON.parse(b);
  assert.equal(e.event, "SCANNER");
  assert.equal(e.risk, "HIGH");
  assert.equal(e.reason, "scanner_path");
  assert.equal(e.path, "/.env");

  [b] = await tangkap(() => h404(new Request("https://contoh.test/halaman-lama"), undefined));
  e = JSON.parse(b);
  assert.equal(e.event, "NOT_FOUND");
  assert.equal(e.risk, "LOW");

  const h429 = denganLog(async () => new Response(null, { status: 429 }));
  [b] = await tangkap(() => h429(new Request("https://contoh.test/api/messages", { method: "POST" }), undefined));
  e = JSON.parse(b);
  assert.equal(e.event, "RATE_LIMITED");
  assert.equal(e.reason, "rate_limited");

  const hPaksa = denganLog(async () => tandai(new Response(null, { status: 404 }), { event: "SCANNER", reason: "path_traversal" }));
  [b] = await tangkap(() => hPaksa(new Request("https://contoh.test/api/certificates/x"), undefined));
  e = JSON.parse(b);
  assert.equal(e.event, "SCANNER");
  assert.equal(e.reason, "path_traversal");
});

test("jenisPemindai: jalur pemindai dikenali, jalur situs tidak", () => {
  const pemindai = [
    "/.env", "/.git/config", "/api/.env.local", "/.aws/credentials", "/.DS_Store", "/wp-login.php",
    "/wp-admin/", "/wordpress/wp-includes/x", "/xmlrpc.php", "/phpmyadmin/index.php", "/index.php",
    "/cgi-bin/luci", "/vendor/phpunit/phpunit/src/Util/PHP/eval-stdin.php", "/server-status",
    "/actuator/env", "/backup.sql", "/config.yml", "/web.config", "/etc/passwd", "/owa/auth/logon.aspx",
    "/.well-knownx",
  ];
  for (const p of pemindai) assert.ok(jenisPemindai(p), `harus dikenali: ${p}`);
  assert.equal(jenisPemindai("/api/certificates/..%2f..%2fetc%2fpasswd"), "path_traversal");
  assert.equal(jenisPemindai("/a/%252e%252e/b"), "path_traversal");
  assert.equal(jenisPemindai("/a%5c..%5cwin.ini"), "path_traversal");
  assert.equal(jenisPemindai("/x%00.pdf"), "path_traversal");
  assert.equal(jenisPemindai("/%E0%A4%A"), "scanner_path");

  const biasa = [
    "/", "/api/messages", "/api/health", "/api/certificates/document%20(1).pdf",
    "/api/certificates/Sertifikat-semnas-aptikom-sulsel-%23MUHAMMAD%20RIZAL%20HARIS.pdf",
    "/certificates/labels.json", "/.well-known/security.txt", "/favicon.ico", "/robots.txt",
    "/halaman-lama", "/admin", "/login",
  ];
  for (const p of biasa) assert.equal(jenisPemindai(p), null, `tidak boleh dikenali: ${p}`);
});

test("volume: health & aset 2xx dilewati, gagal tetap dicatat", () => {
  assert.equal(perluDicatat("/api/health", 200), false);
  assert.equal(perluDicatat("/api/health", 503), true);
  assert.equal(perluDicatat("/api/certificates/a.pdf", 200, true), false); // thumbnail
  assert.equal(perluDicatat("/api/certificates/a.pdf", 404, true), true);
  assert.equal(perluDicatat("/api/certificates/a.pdf", 200), true);
  assert.equal(perluDicatat("/api/certificates/a.png", 200), false);
  assert.equal(perluDicatat("/favicon.ico", 404), true);
  assert.equal(perluDicatat("/api/messages", 200), true);
});

test("baris < 4 KB walau UA/referer/path sangat panjang", async () => {
  const [b] = await tangkap(() =>
    denganLog(async () => new Response(null, { status: 404 }))(
      new Request(`https://contoh.test/${"%C3%A9".repeat(400)}`, {
        headers: { "user-agent": "é".repeat(5000), referer: `https://contoh.test/${"x".repeat(5000)}` },
      }),
      undefined,
    ),
  );
  assert.ok(new TextEncoder().encode(b).length < 4096);
  const e = JSON.parse(b);
  assert.ok(e.ua.length <= 200 && e.ref.length <= 200 && e.path.length <= 300);
});

test("catatGalat (onRequestError): SERVER_ERROR 500, query dibuang, rid & durasi dari middleware", async () => {
  const mulai = Date.now() - 250;
  const [b] = await tangkap(() =>
    catatGalat(
      {
        path: "/?token=RAHASIA-Q1",
        method: "GET",
        headers: { "x-request-id": "aabbccddeeff0011", "x-log-mulai": String(mulai), "user-agent": "UjiUA" },
      },
      { routeType: "render", routePath: "/" },
    ),
  );
  assert.ok(!b.includes("RAHASIA"));
  const e = JSON.parse(b);
  cekBentuk(e);
  assert.equal(e.event, "SERVER_ERROR");
  assert.equal(e.status, 500);
  assert.equal(e.path, "/");
  assert.equal(e.rid, "aabbccddeeff0011");
  assert.ok(e.dur_ms >= 250 && e.dur_ms < 5000);
  assert.equal(e.detail, "render /");
});

test("metodeTakDidukung: 405 + Allow, OPTIONS 204 setara bawaan Next.js", async () => {
  const m = metodeTakDidukung(["GET", "POST"]);
  let res;
  const [b] = await tangkap(async () => {
    res = await m.tolak(new Request("https://contoh.test/api/messages", { method: "DELETE" }), undefined);
  });
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET, HEAD, OPTIONS, POST");
  const e = JSON.parse(b);
  assert.equal(e.event, "API_CALL");
  assert.equal(e.method, "DELETE");
  assert.equal(e.reason, "method_not_allowed");
  await tangkap(async () => {
    res = await m.options(new Request("https://contoh.test/api/messages", { method: "OPTIONS" }), undefined);
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("allow"), "GET, HEAD, OPTIONS, POST");
  await tangkap(async () => {
    res = await metodeTakDidukung(["GET"]).options(new Request("https://contoh.test/api/health", { method: "OPTIONS" }), undefined);
  });
  assert.equal(res.headers.get("allow"), "GET, HEAD, OPTIONS");
});

test("galat di handler tidak ditelan pembungkus (dicatat oleh onRequestError)", async () => {
  const h = denganLog(async () => {
    throw new Error("rusak");
  });
  const baris = await tangkap(async () => {
    await assert.rejects(() => h(new Request("https://contoh.test/api/messages"), undefined), /rusak/);
  });
  assert.equal(baris.length, 0);
});
