import { NextResponse, type NextRequest } from "next/server";
import { isHttpsRequest, withHsts } from "@/lib/response-headers";

/**
 * Setzt pro Anfrage eine Content-Security-Policy mit Nonce.
 * Next.js liest die Nonce aus dem CSP-Request-Header und versieht seine
 * eigenen Skripte damit; das Theme-Skript im Root-Layout liest `x-nonce`.
 */
function buildCsp(nonce: string, isDev: boolean): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // sonner und dynamische Brand-Farben setzen Inline-Styles
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!isDev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export function proxy(request: NextRequest) {
  // API-Antworten brauchen keine CSP, tragen aber wie alle Antworten HSTS
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return withHsts(request, NextResponse.next());
  }

  const nonce = btoa(crypto.randomUUID());

  let csp = buildCsp(nonce, process.env.NODE_ENV === "development");
  // Über HTTP (z. B. LAN ohne TLS) würde upgrade-insecure-requests Ressourcen brechen
  if (!isHttpsRequest(request)) csp = csp.replace("; upgrade-insecure-requests", "");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  return withHsts(request, response);
}

export const config = {
  matcher: [
    {
      source: "/((?!api/|_next/static|_next/image|sw.js|swe-worker|favicon.ico|icon-|screenshots/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    // Nur für HSTS (siehe oben). Ohne /api/backup: Läuft der Proxy, kürzt Next.js
    // Uploads auf 10 MB, und größere Sicherungen ließen sich nicht einspielen.
    // Die Route setzt HSTS deshalb selbst.
    "/api/((?!backup$).*)",
  ],
};
