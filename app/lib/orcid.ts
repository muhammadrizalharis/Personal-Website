import {
  orcidId,
  orcidUrl,
  publicationOverrides,
  publications as fallbackPublications,
  type Publication,
} from "../data/publications";

// Karya baru di ORCID muncul di web paling lambat selama ini.
const REVALIDATE_SECONDS = 600;
const API = `https://pub.orcid.org/v3.0/${orcidId}`;

type ExternalId = {
  "external-id-type"?: string;
  "external-id-value"?: string;
  "external-id-relationship"?: string;
};

type OrcidWork = {
  "put-code": number;
  type?: string;
  title?: { title?: { value?: string } };
  "journal-title"?: { value?: string } | null;
  url?: { value?: string } | null;
  "publication-date"?: {
    year?: { value?: string } | null;
    month?: { value?: string } | null;
  } | null;
  "external-ids"?: { "external-id"?: ExternalId[] } | null;
  contributors?: {
    contributor?: {
      "credit-name"?: { value?: string } | null;
      "contributor-orcid"?: { path?: string } | null;
    }[];
  } | null;
};

const TYPE_LABEL: Record<string, string> = {
  "journal-article": "Jurnal",
  "conference-paper": "Prosiding",
  "conference-abstract": "Abstrak",
  "conference-poster": "Poster",
  "data-set": "Dataset",
  "book-chapter": "Bab Buku",
  book: "Buku",
  preprint: "Preprint",
  "dissertation-thesis": "Tesis",
  report: "Laporan",
};

const SMALL_WORDS = new Set([
  "a", "an", "and", "as", "at", "by", "for", "from", "in", "of", "on", "or", "the", "to", "with", "using", "via",
]);
const ACRONYMS = new Set(["ai", "ml", "pca", "fcm", "iot", "gis", "nlp", "uav", "usa", "uk", "ii", "iii", "iv"]);

// Judul huruf kapital semua (umum di prosiding) dirapikan jadi Title Case.
function normalizeTitle(raw: string): string {
  const title = raw.replace(/\s+/g, " ").trim();
  if (title !== title.toUpperCase()) return title;
  return title
    .toLowerCase()
    .split(" ")
    .map((word, i) => {
      if (i > 0 && SMALL_WORDS.has(word)) return word;
      if (ACRONYMS.has(word)) return word.toUpperCase();
      return word.replace(/(^|[-(])([a-z])/g, (_, pre: string, ch: string) => pre + ch.toUpperCase());
    })
    .join(" ");
}

function pickDoi(ids: ExternalId[]): string | undefined {
  const dois = ids.filter((e) => e["external-id-type"]?.toLowerCase() === "doi" && e["external-id-value"]);
  const self = dois.find((e) => e["external-id-relationship"] === "self") ?? dois[0];
  return self?.["external-id-value"]?.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
}

function roleFor(work: OrcidWork): string | undefined {
  const list = work.contributors?.contributor ?? [];
  const index = list.findIndex(
    (c) =>
      c["contributor-orcid"]?.path === orcidId ||
      /rizal\s+haris|haris,\s*m\.?\s*r\.?/i.test(c["credit-name"]?.value ?? ""),
  );
  if (index === -1) return undefined;
  return index === 0 ? "Penulis pertama" : "Co-author";
}

function venueFor(work: OrcidWork, url?: string): string {
  const journal = work["journal-title"]?.value?.trim();
  if (journal) return journal;
  if (url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, "");
      return host.split(".")[0].replace(/^./, (c) => c.toUpperCase());
    } catch {
      /* abaikan, pakai fallback di bawah */
    }
  }
  return "ORCID";
}

function toPublication(work: OrcidWork): Publication & { sort: number } | null {
  const rawTitle = work.title?.title?.value;
  if (!rawTitle) return null;

  const doi = pickDoi(work["external-ids"]?.["external-id"] ?? []);
  const workUrl = work.url?.value?.trim();
  const year = work["publication-date"]?.year?.value ?? "";
  const month = work["publication-date"]?.month?.value ?? "00";

  const base: Publication = {
    title: normalizeTitle(rawTitle),
    venue: venueFor(work, workUrl),
    year,
    type: TYPE_LABEL[work.type ?? ""] ?? "Publikasi",
    role: roleFor(work),
    doi,
    url: doi ? `https://doi.org/${doi}` : workUrl || orcidUrl,
  };

  const override = (doi && publicationOverrides[doi.toLowerCase()]) || {};
  const merged: Publication = { ...base, ...override };
  return { ...merged, sort: Number(year || 0) * 100 + Number(month || 0) };
}

async function orcidFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: { Accept: "application/json" },
    next: { revalidate: REVALIDATE_SECONDS },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`ORCID ${res.status}`);
  return (await res.json()) as T;
}

export async function getPublications(): Promise<Publication[]> {
  try {
    const summary = await orcidFetch<{ group?: { "work-summary"?: { "put-code": number }[] }[] }>("/works");
    const codes = (summary.group ?? [])
      .map((g) => g["work-summary"]?.[0]?.["put-code"])
      .filter((c): c is number => typeof c === "number");
    if (codes.length === 0) return fallbackPublications;

    // Satu permintaan massal untuk detail lengkap (maks. 100 karya).
    const bulk = await orcidFetch<{ bulk?: { work?: OrcidWork }[] }>(`/works/${codes.slice(0, 100).join(",")}`);
    const items = (bulk.bulk ?? [])
      .map((b) => (b.work ? toPublication(b.work) : null))
      .filter((p): p is Publication & { sort: number } => p !== null)
      .sort((a, b) => b.sort - a.sort);

    if (items.length === 0) return fallbackPublications;
    return items.map(({ sort: _sort, ...pub }) => pub);
  } catch (err) {
    console.error("Gagal mengambil publikasi dari ORCID, memakai daftar cadangan:", err);
    return fallbackPublications;
  }
}
