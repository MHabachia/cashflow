import type { NextRequest } from "next/server";

/**
 * Content-Security-Policy für Antworten, die Dateien ausliefern (Belege,
 * Profilbilder, CSV-Exporte). Öffnet jemand eine solche Antwort direkt im
 * Browser, darf sie weder Skripte ausführen noch Inhalte nachladen.
 */
export const FILE_RESPONSE_CSP = "default-src 'none'; sandbox";

const HSTS_VALUE = "max-age=31536000";

export function isHttpsRequest(request: NextRequest): boolean {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwarded ? forwarded === "https" : request.nextUrl.protocol === "https:";
}

/** Setzt HSTS, aber nur über HTTPS (Browser ignorieren es über HTTP ohnehin). */
export function withHsts<T extends Response>(request: NextRequest, response: T): T {
  if (isHttpsRequest(request) && process.env.NODE_ENV !== "development") {
    response.headers.set("Strict-Transport-Security", HSTS_VALUE);
  }
  return response;
}
