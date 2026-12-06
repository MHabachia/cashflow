/**
 * Welche Anfragen der Service Worker im Cache des Browsers ablegen darf.
 *
 * Gecacht werden nur Dateien ohne persönliche Daten: gehashte Next.js-Dateien
 * unter `/_next/static/`, Schriften, statische Bilder und Icons, die
 * öffentlichen Branding-Icons und die Offline-Seite. Seiten (HTML) und
 * RSC-Daten angemeldeter Bereiche sowie alle übrigen API-Antworten gehen immer
 * über das Netz, damit auf gemeinsam genutzten Geräten keine Finanzdaten im
 * Cache Storage zurückbleiben.
 */

export type SwCachePolicy = "static" | "font" | "image" | "branding" | "network-only";

/** Pfad der Offline-Seite, die beim Installieren vorgehalten wird. */
export const OFFLINE_URL = "/~offline";

/** Cache für die Offline-Seite; wird beim Abmelden nicht geleert. */
export const OFFLINE_CACHE_NAME = "cashflow-offline-shell";

/**
 * Caches älterer Versionen mit Seiten, RSC-Daten oder API-Antworten.
 * Der Service Worker löscht sie beim Aktivieren.
 */
export const LEGACY_PERSONAL_CACHE_NAMES = [
  "pages",
  "pages-rsc",
  "pages-rsc-prefetch",
  "others",
  "apis",
  "next-data",
  "static-data-assets",
  "next-image",
  "cross-origin",
] as const;

const FONT_FILE = /\.(?:eot|otf|ttc|ttf|woff|woff2)$/i;
const IMAGE_FILE = /\.(?:png|svg|ico|webp|jpg|jpeg|gif)$/i;

export function swCachePolicy(input: { sameOrigin: boolean; pathname: string }): SwCachePolicy {
  const { sameOrigin, pathname } = input;
  if (!sameOrigin) return "network-only";
  if (pathname.startsWith("/_next/static/")) return "static";
  if (pathname.startsWith("/api/branding/")) return "branding";
  if (pathname.startsWith("/api/")) return "network-only";
  if (pathname.startsWith("/_next/")) return "network-only";
  if (FONT_FILE.test(pathname)) return "font";
  if (IMAGE_FILE.test(pathname)) return "image";
  return "network-only";
}
