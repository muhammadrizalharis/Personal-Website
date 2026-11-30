import { githubLogin, hiddenRepos, projects as featured, type Project } from "../data/projects";

// Repo baru di GitHub muncul di web paling lambat selama ini.
const REVALIDATE_SECONDS = 600;

type Repo = {
  name: string;
  html_url: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  fork: boolean;
  archived: boolean;
  disabled: boolean;
  private: boolean;
  pushed_at: string;
};

const LANG_ICON: Record<string, string> = {
  Python: "🐍",
  TypeScript: "🔷",
  JavaScript: "🟨",
  "Jupyter Notebook": "📓",
  "C#": "🎮",
  C: "⚙️",
  "C++": "⚙️",
  HTML: "🌐",
  CSS: "🎨",
  Astro: "🚀",
  Java: "☕",
  PHP: "🐘",
  Go: "🐹",
  Rust: "🦀",
  Dart: "📱",
  Kotlin: "📱",
};

const normalizeUrl = (url: string) => url.toLowerCase().replace(/\/+$/, "");

function prettyTitle(name: string): string {
  const spaced = name.replace(/[_]+/g, " ").replace(/-+/g, " ").replace(/\s+/g, " ").trim();
  return spaced.length > 56 ? `${spaced.slice(0, 55).trimEnd()}…` : spaced;
}

// Buang markdown/emoji di awal deskripsi repo agar rapi di kartu.
function cleanDescription(text: string | null): string {
  const cleaned = (text ?? "")
    .replace(/[*`_~]/g, "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Repositori publik di GitHub.";
}

function toProject(repo: Repo): Project {
  const tags = [repo.language, ...(repo.topics ?? [])].filter((t): t is string => Boolean(t));
  return {
    title: prettyTitle(repo.name),
    icon: LANG_ICON[repo.language ?? ""] ?? "📦",
    desc: cleanDescription(repo.description),
    tags: tags.length ? tags.slice(0, 4) : ["GitHub"],
    repo: repo.html_url,
    demo: repo.homepage?.trim() || undefined,
    auto: true,
  };
}

async function fetchPublicRepos(): Promise<Repo[]> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "personal-website",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  // Opsional: token read-only menaikkan batas 60 -> 5000 permintaan/jam.
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const res = await fetch(
    `https://api.github.com/users/${githubLogin}/repos?type=owner&sort=pushed&per_page=100`,
    { headers, next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(7000) },
  );
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const repos = (await res.json()) as Repo[];
  // /users/{login}/repos hanya mengembalikan repo publik; filter ulang sebagai pengaman.
  return repos.filter((r) => !r.private && !r.fork && !r.archived && !r.disabled);
}

export async function getProjects(): Promise<Project[]> {
  try {
    const hidden = new Set(hiddenRepos.map((n) => n.toLowerCase()));
    const repos = (await fetchPublicRepos()).filter((r) => !hidden.has(r.name.toLowerCase()));
    const publicUrls = new Set(repos.map((r) => normalizeUrl(r.html_url)));

    // Unggulan: pertahankan urutan; tautan repo dibuang bila repo tidak lagi publik.
    const featuredUrls = new Set<string>();
    const top = featured.map((p) => {
      if (!p.repo) return p;
      const key = normalizeUrl(p.repo);
      if (publicUrls.has(key)) {
        featuredUrls.add(key);
        return p;
      }
      return { ...p, repo: undefined };
    });

    const rest = repos.filter((r) => !featuredUrls.has(normalizeUrl(r.html_url))).map(toProject);
    return [...top, ...rest];
  } catch (err) {
    console.error("Gagal mengambil repo dari GitHub, memakai daftar unggulan saja:", err);
    return featured;
  }
}
