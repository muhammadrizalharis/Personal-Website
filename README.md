# Personal Website — Muhammad Rizal Haris

Website pribadi full‑stack: **frontend + backend + database**, seluruhnya berjalan di
dalam **Docker**. Dibangun dengan **Next.js 14 (App Router) · TypeScript · Prisma ·
PostgreSQL**.

Fitur:

- Halaman profil modern (hero, tentang, keahlian, proyek, perjalanan, kontak) —
  responsif, dark/light mode, animasi reveal, efek ketik.
- **Buku Tamu (Guestbook)** — pengunjung mengirim pesan yang disimpan ke PostgreSQL
  lewat REST API. Inilah yang memakai *backend* + *database*.
- **Sertifikat** — tampilkan sertifikat/penghargaan hanya dengan menaruh file (gambar
  atau PDF) di folder `public/certificates/`. Lihat [bagian Sertifikat](#-sertifikat).
- API: `GET/POST /api/messages`, `GET /api/health`, `GET /api/certificates/<file>`.

---

## 🧱 Arsitektur

```
Browser ──▶ web (Next.js, port 3000) ──▶ db (PostgreSQL 16)
            ├─ Frontend (React, SSR)
            ├─ Backend  (API routes /api/*)
            └─ Prisma Client ──────────────┘
```

Semua dikemas sebagai 2 container via `docker-compose.yml`:

| Service | Image              | Fungsi                         | Port host            |
| ------- | ------------------ | ------------------------------ | -------------------- |
| `web`   | build dari Dockerfile | Next.js (frontend + backend) | `127.0.0.1:3000` (konfigurabel) |
| `db`    | `postgres:16-alpine`  | Database                     | acak/opsional, `127.0.0.1` |

> Database tidak diekspos ke host secara default (diakses internal lewat host `db`).
> Semua port hanya di-bind ke `127.0.0.1` (tidak terbuka ke LAN); untuk publik pakai
> reverse proxy / Cloudflare Tunnel (lihat bagian Cloudflare di bawah).

---

## 🚀 Menjalankan dengan Docker (disarankan)

```bash
# 1. siapkan environment
cp .env.example .env     # lalu WAJIB isi POSTGRES_PASSWORD (mis. openssl rand -hex 24)

# 2. build + jalankan semua (web + database)
docker compose up --build -d

# 3. buka
#    http://localhost:3000
```

Skema database otomatis disinkronkan saat container `web` start (`prisma db push`).

Perintah lain:

```bash
docker compose logs -f web      # lihat log
docker compose ps               # status container
docker compose down             # hentikan (data DB tetap tersimpan)
docker compose down -v          # hentikan + hapus data DB
```

Mengubah port web (jika 3000 dipakai):

```bash
WEB_PORT=8080 docker compose up -d
```

Mengakses database dari host (mis. Prisma Studio):

```bash
DB_PORT=55433 docker compose up -d
# lalu DATABASE_URL="postgresql://postgres:<POSTGRES_PASSWORD>@localhost:55433/webpribadi" npx prisma studio
```

---

## 💻 Menjalankan tanpa Docker (dev)

Butuh Node ≥ 20 dan sebuah PostgreSQL.

```bash
npm install
cp .env.example .env          # sesuaikan DATABASE_URL
npm run db:push               # buat tabel
npm run dev                   # http://localhost:3000
```

---

## 📜 Sertifikat

Menambah sertifikat **tanpa menyentuh kode** — cukup taruh file di satu folder:

```
public/certificates/
```

- Format didukung: `.jpg .jpeg .png .webp .gif .svg .avif` dan `.pdf`.
- **Judul otomatis** diambil dari nama file. Untuk judul yang rapi sesuai nama
  sertifikat asli, isi `public/certificates/labels.json`:

  ```json
  {
    "nama-file.pdf": { "title": "Judul Sertifikat", "issuer": "Penerbit" }
  }
  ```
- **Preview PDF:** thumbnail halaman pertama dibuat dengan skrip. Setelah menaruh
  PDF baru, jalankan:

  ```bash
  ./scripts/gen-cert-thumbs.sh      # butuh poppler-utils (pdftoppm)
  ```

  File gambar (`.png/.jpg/...`) tidak perlu thumbnail — langsung dipakai.
- Di web, bagian **Sertifikat** menampilkan semua file sebagai kartu dengan preview.
  **Klik kartu** untuk memperbesar (PDF tampil di viewer yang bisa di-zoom).

**Saat memakai Docker:** folder `public/certificates/` di-*mount* sebagai volume ke
container, jadi begitu Anda menaruh file, cukup **refresh halaman** — tidak perlu
rebuild maupun restart. File disajikan lewat route `GET /api/certificates/<file>`
(membaca disk saat request).

**Saat deploy ke Vercel:** Vercel tidak punya volume, jadi **commit** file sertifikat
ke repo agar ikut ter-deploy:

```bash
git add public/certificates
git commit -m "docs: tambah sertifikat"
```

> Catatan privasi: file di `public/certificates/` bersifat publik (bisa diakses
> siapa pun yang punya URL-nya). Jangan taruh dokumen sensitif di sini.

---

## 🔑 Environment variables

| Variabel            | Deskripsi                                   |
| ------------------- | ------------------------------------------- |
| `DATABASE_URL`      | Connection string PostgreSQL (wajib).       |
| `POSTGRES_USER`     | User container Postgres (compose).          |
| `POSTGRES_PASSWORD` | Password container Postgres (compose) — **wajib**, tanpa default. |
| `POSTGRES_DB`       | Nama database (compose).                    |
| `WEB_PORT`          | Port host (`127.0.0.1`) untuk web (default `3000`). |
| `DB_PORT`           | Port host (`127.0.0.1`) untuk DB (opsional). |

Lihat [`.env.example`](./.env.example). **Jangan commit `.env` berisi kredensial asli.**

---

## ▲ Deploy ke Vercel (opsional)

Repo ini siap‑Vercel (`vercel.json`, `output: "standalone"` diabaikan Vercel).

1. Siapkan database PostgreSQL terkelola (Neon / Supabase / Vercel Postgres) atau
   tunnel ke Postgres Anda sendiri.
2. Di dashboard Vercel → **Add New Project** → import repo GitHub ini.
3. Set environment variable **`DATABASE_URL`** pada project Vercel.
4. Setelah deploy pertama, jalankan `npx prisma db push` sekali terhadap DB produksi
   (atau pakai migrasi) untuk membuat tabel.

> Catatan: Vercel bersifat serverless dan tidak menjalankan `docker-compose`. Container
> Docker di repo ini untuk pengembangan/self‑hosting; Vercel memakai build Next.js‑nya
> sendiri.

---

## 🔒 Header keamanan

`headers()` di `next.config.mjs` mengirim header berikut di Vercel, `next start`, maupun
container Docker:

| Header | Nilai / tujuan |
|---|---|
| `Content-Security-Policy` | Skrip, CSS, font, gambar, dan `fetch` hanya dari origin sendiri; `object-src 'none'`; `frame-ancestors 'none'` (anti-clickjacking) |
| `X-Frame-Options` | `DENY` (cadangan untuk browser lama) |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` (sama dengan bawaan Vercel) |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | kamera, mikrofon, lokasi, payment, dan USB dimatikan |

- Pengecualian: `/api/certificates/*` memakai `frame-ancestors 'self'` +
  `X-Frame-Options: SAMEORIGIN` karena PDF sertifikat dibuka di `<iframe>` lightbox situs ini.
- Menambah skrip/analytics, font, gambar, atau embed dari domain lain? Tambahkan domainnya ke
  `contentSecurityPolicy` di `next.config.mjs`; kalau tidak, browser memblokirnya (lihat Console).
  Toolbar/komentar Vercel di deployment Preview juga ikut terblokir.
- Bila kelak memakai domain apex kustom yang masih punya subdomain tanpa HTTPS, hapus
  `includeSubDomains; preload` dari HSTS.

Cek setelah deploy:

```bash
curl -sI https://<domain-anda>/ | grep -iE 'content-security|x-frame|strict-transport|x-content-type|referrer-policy|permissions-policy'
```

---

## 🛡️ Log keamanan

Setiap kejadian penting dicetak sebagai **satu baris JSON** ke stdout (format "log keamanan"
v1 yang sama dengan aplikasi lain milik pemilik). Di Vercel baris ini masuk ke **Runtime Logs**;
tidak ada file, cookie, atau database tambahan. Kode: `lib/log-keamanan.ts`, `middleware.ts`,
`instrumentation.ts`, dan `app/[...jalur]/route.ts`.

| Kejadian | Kapan |
|---|---|
| `API_CALL` | Permintaan ke `/api/*` (termasuk 405 untuk metode yang tidak didukung) |
| `BAD_REQUEST` | 400 dari validasi buku tamu (`reason`: `invalid_json`, `missing_fields`, `too_long`) |
| `NOT_FOUND` | 404 (halaman/file yang tidak ada) |
| `SCANNER` | 404 pada jalur khas pemindai: `/.env`, `/.git`, `/wp-*`, `*.php`, path traversal, dll. (`risk: HIGH`) |
| `RATE_LIMITED` | Respons 429 (saat ini belum ada pembatas laju) |
| `SERVER_ERROR` | 5xx, termasuk galat tak tertangani saat render (`instrumentation.ts`) |

- Halaman yang berhasil (2xx) **tidak** dicatat. Health check, thumbnail, dan gambar hanya
  dicatat bila gagal (status ≥ 400).
- Kolom: `ts` (WITA, `+08:00`), `app` (`webpribadi`), `event`, `ip`, `method`, `path` (tanpa
  query), `status`, `dur_ms`, `rid` (sama dengan header respons `X-Request-ID`), `ua`, `ref`
  (tanpa query), `fp` (16 heks pertama SHA-256 dari header peramban), `risk`, `reason`,
  `detail`, `country`/`city` (dari edge Vercel).
- IP klien: di Vercel diambil dari `x-real-ip` / `x-forwarded-for` yang selalu ditimpa edge
  Vercel (tidak bisa dipalsukan klien). Di luar Vercel (`next start`, Docker) aplikasi tidak
  bisa memeriksa peer TCP, jadi `ip` dicatat `unknown`. Port klien tidak tersedia di Vercel.
- `X-Request-ID` dari klien selalu diganti id baru oleh middleware.
- Tidak pernah dicatat: query string, body/isi pesan, cookie, header `Authorization`, token.
- Respons yang dilayani dari cache CDN Vercel (mis. PDF sertifikat, `max-age=60`) tidak
  sampai ke aplikasi sehingga tidak tercatat.

Melihat log: dashboard Vercel → proyek → **Logs** (cari `webpribadi`, `SCANNER`, atau nilai
`rid`), atau lewat CLI:

```bash
vercel logs --project <proyek> --scope <tim> --environment production --since 1h --json
```

> Retensi Runtime Logs Vercel: **Hobby 1 jam**, Pro 1 hari, Pro + Observability Plus 30 hari.
> Untuk menyimpan 90 hari perlu Log Drain (paket Pro) atau penarikan berkala `vercel logs --json`
> ke berkas.

Tes: `npm test` (Node ≥ 22.18).

---

## ☁️ Cloudflare (saat sudah punya domain)

- **DNS/CDN:** arahkan domain Anda ke Vercel (CNAME) atau ke server self‑host, lalu
  aktifkan proxy Cloudflare (oranye) untuk CDN + SSL.
- **Self‑host tanpa buka port:** gunakan **Cloudflare Tunnel** (`cloudflared` di host
  yang sama) untuk mengekspos container `web` (`127.0.0.1:3000`) ke domain Anda:

  ```bash
  cloudflared tunnel --url http://127.0.0.1:3000
  ```

---

## ⚡ Mode dev hot-reload di Docker (perubahan langsung muncul)

Agar setiap perubahan kode **langsung tampil** di web tanpa `--build` manual,
jalankan stack dalam mode pengembangan (Fast Refresh):

```bash
npm run docker:dev            # = docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build
```

- Web tetap di `http://localhost:3000` (hanya dari host ini).
- Edit file apa pun di `app/`, `lib/`, dll → halaman otomatis ter-reload.
- File-watching memakai **polling** (`WATCHPACK_POLLING`) agar andal di dalam
  container. Hentikan dengan `Ctrl+C` atau `npm run docker:dev:down`.

Untuk kembali ke mode **produksi** (image standalone, lebih ringan/cepat):

```bash
npm run docker:dev:down
npm run docker:up
```

---

## 🔄 Auto-push ke GitHub (commit & push otomatis saat ada perubahan)

`npm run sync` memantau perubahan file, lalu **commit + push otomatis** ke
`origin/main`.

**Satu kali saja — simpan kredensial** agar push jalan tanpa diminta password.
Jalankan di terminal Anda sendiri (token tetap di tangan Anda, tidak masuk repo):

```bash
git config credential.helper store    # sudah diset di repo ini
GIT_TERMINAL_PROMPT=1 GIT_ASKPASS= \
  git -c credential.interactive=always push origin main
# Username: muhammadrizalharis
# Password: <Personal Access Token GitHub Anda>
```

Setelah token tersimpan (di `~/.git-credentials`), nyalakan watcher:

```bash
npm run sync                  # pantau & auto-commit + auto-push
# atau atur interval / cabang:
INTERVAL=5 BRANCH=main npm run sync
```

> Watcher menghormati `.gitignore`, jadi file rahasia (mis. `.env`) tidak
> ikut ter-commit. Tekan `Ctrl+C` untuk berhenti.

---

## 📦 Git & push ke GitHub (manual)

Repo remote: `https://github.com/muhammadrizalharis/Personal-Website`

```bash
git add -A
git commit -m "feat: ..."

# Tempelkan token Anda sendiri saat diminta (JANGAN simpan di file):
git push -u origin main
```

Saat `git push`, isi **Username** dengan `muhammadrizalharis` dan **Password** dengan
*Personal Access Token* GitHub Anda. Token tidak disimpan di repo.

---

## 🗂️ Struktur proyek

```
web-pribadi/
├─ app/
│  ├─ api/
│  │  ├─ certificates/[file]/route.ts # sajikan file sertifikat dari disk
│  │  ├─ health/route.ts      # health check + status DB
│  │  └─ messages/route.ts    # GET/POST guestbook (backend)
│  ├─ components/
│  │  ├─ Certificates.tsx     # baca folder public/certificates (server)
│  │  ├─ Guestbook.tsx        # form + daftar pesan (client)
│  │  └─ SiteInteractions.tsx # tema, scroll spy, animasi
│  ├─ [...jalur]/route.ts     # 404 untuk semua path lain (+ log NOT_FOUND/SCANNER)
│  ├─ globals.css
│  ├─ layout.tsx
│  └─ page.tsx                # halaman utama
├─ lib/prisma.ts              # singleton Prisma Client
├─ lib/log-keamanan.ts        # log keamanan (JSON per baris ke stdout)
├─ middleware.ts              # id permintaan (X-Request-ID)
├─ instrumentation.ts         # galat tak tertangani → SERVER_ERROR
├─ tests/                     # tes `npm test` (node:test)
├─ prisma/schema.prisma       # model Message (database)
├─ public/certificates/       # taruh file sertifikat di sini
├─ Dockerfile                 # build Next.js standalone (produksi)
├─ Dockerfile.dev             # image mode dev (hot-reload)
├─ docker-compose.yml         # web + db (produksi)
├─ docker-compose.dev.yml     # override hot-reload (Fast Refresh)
├─ docker-entrypoint.sh       # sinkron skema saat start
├─ scripts/
│  ├─ auto-sync.sh            # auto commit + push saat ada perubahan
│  └─ gen-cert-thumbs.sh      # buat thumbnail sertifikat
├─ next.config.mjs            # konfigurasi Next.js + header keamanan
├─ .github/dependabot.yml     # pembaruan dependensi mingguan (npm, Docker)
├─ vercel.json
└─ .env.example
```

---

## 🛠️ Skrip npm

| Skrip              | Aksi                                  |
| ------------------ | ------------------------------------- |
| `npm run dev`      | Mode pengembangan                     |
| `npm run build`    | `prisma generate` + build produksi    |
| `npm run start`    | Jalankan hasil build                  |
| `npm test`         | Tes log keamanan (Node ≥ 22.18)       |
| `npm run db:push`  | Sinkronkan skema ke database          |
| `npm run db:studio`| Buka Prisma Studio                    |
| `npm run docker:up`| `docker compose up --build -d`        |
| `npm run docker:down`| `docker compose down`               |
| `npm run docker:dev`| Mode hot-reload di Docker (Fast Refresh) |
| `npm run docker:dev:down`| Hentikan mode hot-reload         |
| `npm run sync`     | Auto commit + push ke GitHub saat ada perubahan |
| `npm run push`     | `git push origin main`                |

---

© Muhammad Rizal Haris. Dibuat dengan ❤️ & sedikit kode.
