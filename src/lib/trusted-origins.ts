import { NextResponse } from "next/server";
import { getAppBaseUrl } from "./url";

function parseList(value: string | undefined): string[] {
  return (value || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * Erlaubte Ursprünge für Anfragen an die Auth-API: APP_URL und die Hosts aus
 * TRUSTED_HOSTS. Die lokalen Entwicklungs-Adressen nur außerhalb von Produktion.
 */
export function buildTrustedOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const origins = new Set<string>();
  if (env.APP_URL) origins.add(env.APP_URL.replace(/\/+$/, ""));
  for (const host of parseList(env.TRUSTED_HOSTS)) {
    origins.add(`https://${host}`);
    origins.add(`http://${host}`);
  }
  if (env.NODE_ENV !== "production") {
    for (const o of ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:3123", "http://127.0.0.1:3123"]) {
      origins.add(o);
    }
  }
  return [...origins];
}


function toOrigin(value: string | null | undefined): string | null {
  if (!value || value === "null") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Prüft den Ursprung einer zustandsändernden Anfrage an eine eigene API-Route.
 *
 * Das Sitzungs-Cookie ist `SameSite=Lax`. Das schützt nur vor fremden Sites,
 * nicht vor Seiten derselben Site (Subdomain, anderer Port im LAN). Deshalb muss
 * `Origin` (ersatzweise die Herkunft aus `Referer`) zu einem erlaubten Ursprung
 * passen. Fehlen beide Header und auch `Sec-Fetch-Site`, kommt die Anfrage nicht
 * aus einem Browser (z. B. curl) und kann kein CSRF sein.
 */
export function isApiOriginAllowed(headers: Headers, allowedOrigins: Iterable<string>): boolean {
  const allowed = new Set<string>();
  for (const o of allowedOrigins) {
    const origin = toOrigin(o);
    if (origin) allowed.add(origin);
  }

  const originHeader = headers.get("origin");
  const referer = headers.get("referer");
  if (originHeader === null && !referer) {
    return headers.get("sec-fetch-site") === null;
  }
  const origin = originHeader !== null ? toOrigin(originHeader) : toOrigin(referer);
  return origin !== null && allowed.has(origin);
}

/**
 * Alle Ursprünge, von denen eigene Seiten die API aufrufen dürfen: die
 * konfigurierten Adressen und der Host, an den die Anfrage gerichtet ist (wie
 * bei der Origin-Prüfung von Next.js für Server Actions). Den Ziel-Host setzt
 * der Browser selbst; eine fremde Seite (andere Subdomain, anderer Port) hat
 * einen anderen Origin und fällt durch.
 */
export function apiAllowedOrigins(req: Request, env: NodeJS.ProcessEnv = process.env): string[] {
  const origins = buildTrustedOrigins(env);
  if (env.BETTER_AUTH_URL) origins.push(env.BETTER_AUTH_URL);
  if (env.NEXT_PUBLIC_APP_URL) origins.push(env.NEXT_PUBLIC_APP_URL);
  origins.push(getAppBaseUrl(req));
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || req.headers.get("host")?.trim();
  if (host) origins.push(`https://${host}`, `http://${host}`);
  return origins;
}

/**
 * Gibt `403` zurück, wenn die Anfrage von einem fremden Ursprung kommt,
 * sonst `null`. Gehört an den Anfang jedes POST/PUT/PATCH/DELETE-Handlers.
 */
export function verifyApiOrigin(req: Request): NextResponse | null {
  if (isApiOriginAllowed(req.headers, apiAllowedOrigins(req))) return null;
  return NextResponse.json({ error: "Anfrage von unbekannter Herkunft abgelehnt." }, { status: 403 });
}
