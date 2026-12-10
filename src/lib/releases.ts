/**
 * App builds for the download page. Every Android build is published as a GitHub Release of this (public)
 * repository with its APK attached, so the list here is read live from the GitHub API: publish a release and it
 * shows up on the website, no redeploy needed.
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

/** Newest first. Cached for a few minutes (GitHub allows 60 unauthenticated requests an hour per address). */
export async function loadBuilds(): Promise<AppBuild[]> {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (cached && Date.now() - cached.at < CACHE_MS && Array.isArray(cached.builds)) return cached.builds;
  } catch {
    // ignore a broken cache
  }
  const res = await fetch(`https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=50`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  const builds = ((await res.json()) as GhRelease[])
    .map(toBuild)
    .filter((b): b is AppBuild => b !== null)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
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
