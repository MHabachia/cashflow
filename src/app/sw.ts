import type { PrecacheEntry, SerwistGlobalConfig, SerwistPlugin } from "serwist";
import { CacheFirst, ExpirationPlugin, NetworkOnly, Serwist, StaleWhileRevalidate } from "serwist";
import {
  LEGACY_PERSONAL_CACHE_NAMES,
  OFFLINE_CACHE_NAME,
  OFFLINE_URL,
  swCachePolicy,
} from "@/lib/sw-cache-policy";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

// Ohne Netz zeigen Seitenaufrufe die vorgehaltene Offline-Seite
const offlineFallback: SerwistPlugin = {
  handlerDidError: async ({ request }) => {
    if (request.destination !== "document") return undefined;
    return (await caches.match(OFFLINE_URL, { cacheName: OFFLINE_CACHE_NAME })) ?? undefined;
  },
};

const DAY = 24 * 60 * 60;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // Neue Versionen warten, bis der Nutzer „Aktualisieren“ wählt (SwUpdateNotifier)
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  // Nur statische Dateien ohne persönliche Daten landen im Cache (siehe
  // sw-cache-policy.ts). Seiten, RSC-Daten und API-Antworten gehen immer übers Netz.
  runtimeCaching: [
    {
      matcher: ({ sameOrigin, url: { pathname } }) => swCachePolicy({ sameOrigin, pathname }) === "static",
      handler: new CacheFirst({
        cacheName: "next-static",
        plugins: [new ExpirationPlugin({ maxEntries: 256, maxAgeSeconds: 30 * DAY, maxAgeFrom: "last-used" })],
      }),
    },
    {
      matcher: ({ sameOrigin, url: { pathname } }) => swCachePolicy({ sameOrigin, pathname }) === "font",
      handler: new CacheFirst({
        cacheName: "static-font-assets",
        plugins: [new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 365 * DAY, maxAgeFrom: "last-used" })],
      }),
    },
    {
      matcher: ({ sameOrigin, url: { pathname } }) => {
        const policy = swCachePolicy({ sameOrigin, pathname });
        return policy === "image" || policy === "branding";
      },
      handler: new StaleWhileRevalidate({
        cacheName: "static-image-assets",
        plugins: [new ExpirationPlugin({ maxEntries: 64, maxAgeSeconds: 30 * DAY, maxAgeFrom: "last-used" })],
      }),
    },
    {
      matcher: () => true,
      handler: new NetworkOnly({ plugins: [offlineFallback] }),
    },
  ],
});

self.addEventListener("install", (event) => {
  // Fehlt die Offline-Seite, soll die Installation trotzdem gelingen
  event.waitUntil(
    caches
      .open(OFFLINE_CACHE_NAME)
      .then((cache) => cache.add(OFFLINE_URL))
      .catch(() => undefined)
  );
});

self.addEventListener("activate", (event) => {
  // Ältere Versionen haben Seiten und RSC-Daten gecacht: beim Wechsel entfernen
  event.waitUntil(
    Promise.all(LEGACY_PERSONAL_CACHE_NAMES.map((name) => caches.delete(name))).then(() => undefined)
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

// Push-Benachrichtigungen (Budgets, Bankzugriff, hohe Abbuchungen, Prüf-Inbox)
self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; url?: string; tag?: string } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Cashflow", {
      body: data.body,
      tag: data.tag,
      icon: "/api/branding/icon?size=192",
      badge: "/api/branding/icon?size=64",
      data: { url: data.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification.data as { url?: string } | undefined)?.url || "/";
  // Nur Pfade innerhalb der App öffnen; „//host“ und „/\\host“ wären fremde Hosts
  const isAppPath = raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\");
  const url = new URL(isAppPath ? raw : "/", self.location.origin);
  const target = url.origin === self.location.origin ? url.href : new URL("/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await (client as WindowClient).navigate(target).catch(() => undefined);
          return (client as WindowClient).focus();
        }
      }
      return self.clients.openWindow(target);
    })()
  );
});

serwist.addEventListeners();
