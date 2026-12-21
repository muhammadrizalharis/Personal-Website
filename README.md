# Personal Website — Muhammad Rizal Haris

Website portofolio pribadi berbasis **Next.js (App Router) · TypeScript · Prisma · PostgreSQL**.

## Fitur

- Halaman profil (hero, tentang, keahlian, proyek, publikasi, perjalanan, kontak) — responsif,
  mode gelap/terang, dan animasi.
- **Proyek** otomatis dari repositori GitHub publik, **publikasi** otomatis dari ORCID
  (dengan daftar cadangan di `app/data/`).
- **Sertifikat** — taruh file gambar/PDF di `public/certificates/`; judul bisa dirapikan lewat
  `public/certificates/labels.json`, thumbnail PDF dibuat dengan `scripts/gen-cert-thumbs.sh`
  (butuh `pdftoppm` dari poppler-utils).
- **Buku tamu** — pesan pengunjung disimpan ke PostgreSQL lewat REST API.
- API: `GET/POST /api/messages`, `GET /api/health`, `GET /api/certificates/<file>`.
- Header keamanan HTTP diatur di `next.config.mjs`.

## Teknologi

Next.js · React · TypeScript · Prisma · PostgreSQL · Docker (opsional) · Vercel (opsional)

## Menjalankan secara lokal

Butuh Node.js ≥ 20 dan sebuah database PostgreSQL.

```bash
npm install
cp .env.example .env        # isi DATABASE_URL, mis. postgresql://<user>:<password>@localhost:5432/<db>
npm run db:push             # buat tabel
npm run dev                 # http://localhost:3000
```

### Dengan Docker Compose

```bash
cp .env.example .env        # wajib isi POSTGRES_PASSWORD
docker compose up --build -d
# buka http://localhost:3000
```

Skema database disinkronkan otomatis saat container web mulai.

## Environment variables

| Variabel | Keterangan |
| --- | --- |
| `DATABASE_URL` | Connection string PostgreSQL, mis. `<DATABASE_URL>` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | Kredensial container Postgres (Docker Compose) |
| `NEXT_PUBLIC_SITE_URL` | URL publik situs, mis. `https://example.com` (opsional) |
| `GITHUB_TOKEN` | Token read-only untuk menaikkan batas API GitHub (opsional) |
| `WEB_PORT` / `DB_PORT` | Port host untuk Docker Compose (opsional) |

Lihat [`.env.example`](./.env.example). Jangan commit file `.env` berisi kredensial asli.

## Deploy

Repo ini bisa dideploy ke Vercel (atau platform Next.js lain): impor repo, set `DATABASE_URL`
ke database PostgreSQL terkelola, lalu jalankan `npx prisma db push` sekali terhadap database tersebut.

## Skrip npm

| Skrip | Aksi |
| --- | --- |
| `npm run dev` | Mode pengembangan |
| `npm run build` | `prisma generate` + build produksi |
| `npm run start` | Menjalankan hasil build |
| `npm test` | Menjalankan tes (Node ≥ 22.18) |
| `npm run db:push` | Sinkronkan skema ke database |

## Lisensi

[MIT](./LICENSE) © Muhammad Rizal Haris
