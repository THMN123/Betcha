/**
 * App builds for the download page, from two places:
 * - the website itself: public/downloads/builds.json and the APKs next to it (added with scripts/add-build.mjs);
 * - GitHub Releases of this (public) repository that have an APK attached (CI publishes there on v* tags).
 * Both are read live, so a new build shows up as soon as it's deployed or released.
 */
export const RELEASES_REPO: string = import.meta.env.VITE_RELEASES_REPO || 'thmn123/betcha';
export const RELEASES_PAGE = `https://github.com/${RELEASES_REPO}/releases`;

/** SHA-256 of the certificate every release is signed with (also in public/.well-known/assetlinks.json). */
export const SIGNING_CERT_SHA256 = '4E:17:A7:DF:7D:B6:00:84:97:EC:2D:FA:70:06:90:DD:21:7B:62:AC:21:DD:30:68:92:FD:C8:5C:7D:A9:DD:ED';

export interface AppBuild {
  version: string;
  title: string;
  publishedAt: string;
  notes: string;
  fileName: string;
  url: string;
  size: number;
  sha256: string | null;
  prerelease: boolean;
  pageUrl: string;
}

interface GhAsset {
  name: string;
  size: number;
  browser_download_url: string;
  digest?: string | null;
}
interface GhRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  created_at: string;
  html_url: string;
  assets: GhAsset[];
}

const CACHE_KEY = 'betcha_app_builds';
const CACHE_MS = 5 * 60 * 1000;

function toBuild(r: GhRelease): AppBuild | null {
  if (r.draft) return null;
  // Debug-key builds can't install over a release build, so they are never offered for download.
  const apk = r.assets.find((a) => a.name.toLowerCase().endsWith('.apk') && !/debugkey/i.test(a.name));
  if (!apk) return null;
  const version = r.tag_name.replace(/^v/i, '');
  return {
    version,
    title: r.name?.trim() || `Betcha ${version}`,
    publishedAt: r.published_at || r.created_at,
    notes: (r.body || '').trim(),
    fileName: apk.name,
    url: apk.browser_download_url,
    size: apk.size,
    sha256: apk.digest?.startsWith('sha256:') ? apk.digest.slice(7) : null,
    prerelease: r.prerelease,
    pageUrl: r.html_url,
  };
}

interface SiteBuild {
  version: string;
  date: string;
  file: string;
  size: number;
  sha256?: string;
  notes?: string;
}

async function siteBuilds(): Promise<AppBuild[]> {
  const res = await fetch('/downloads/builds.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`builds.json: ${res.status}`);
  const { builds = [] } = (await res.json()) as { builds?: SiteBuild[] };
  return builds.map((b) => ({
    version: b.version,
    title: `Betcha ${b.version}`,
    publishedAt: b.date,
    notes: (b.notes || '').trim(),
    fileName: b.file,
    url: `/downloads/${encodeURIComponent(b.file)}`,
    size: b.size,
    sha256: b.sha256 || null,
    prerelease: false,
    pageUrl: '',
  }));
}

async function githubBuilds(): Promise<AppBuild[]> {
  const res = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=50`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return ((await res.json()) as GhRelease[]).map(toBuild).filter((b): b is AppBuild => b !== null);
}

/** 1.10.0 sorts after 1.9.0. */
function versionKey(v: string): number {
  const [a = 0, b = 0, c = 0] = v.split(/[.-]/).map((p) => Number(p) || 0);
  return a * 1e6 + b * 1e3 + c;
}

/**
 * Every build, newest version first. The website's own copy wins when a version is in both places. Fails only if
 * neither place answers. Cached for a few minutes (GitHub allows 60 unauthenticated requests an hour per address).
 */
export async function loadBuilds(): Promise<AppBuild[]> {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (cached && Date.now() - cached.at < CACHE_MS && Array.isArray(cached.builds)) return cached.builds;
  } catch {
    // ignore a broken cache
  }
  const [site, github] = await Promise.allSettled([siteBuilds(), githubBuilds()]);
  if (site.status === 'rejected' && github.status === 'rejected') throw site.reason;
  const byVersion = new Map<string, AppBuild>();
  for (const b of github.status === 'fulfilled' ? github.value : []) byVersion.set(b.version, b);
  for (const b of site.status === 'fulfilled' ? site.value : []) byVersion.set(b.version, b);
  const builds = [...byVersion.values()].sort(
    (a, b) => versionKey(b.version) - versionKey(a.version) || b.publishedAt.localeCompare(a.publishedAt)
  );
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), builds }));
  } catch {
    // private mode: no cache
  }
  return builds;
}

export function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
}
