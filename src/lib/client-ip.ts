import { getIP } from "better-auth/api";
import type { BetterAuthOptions } from "better-auth";

/**
 * IP-Erkennung für Rate-Limiting und Audit-Log: Nur Header verwenden, die ein
 * vorgeschalteter Proxy zuverlässig setzt. Konfigurierbar über
 * IP_ADDRESS_HEADERS (z. B. "cf-connecting-ip") und TRUSTED_PROXIES (IPs/CIDR
 * des Reverse-Proxys). Eigenes Modul ohne Abhängigkeit zu `auth.ts`, damit
 * `audit.ts` es nutzen kann, ohne einen Import-Zyklus zu erzeugen.
 */
export function parseList(value: string | undefined): string[] | undefined {
  const list = (value || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  return list.length > 0 ? list : undefined;
}

const DEFAULT_IP_ADDRESS_HEADERS = ["x-forwarded-for", "x-real-ip"];

/**
 * Header für die Client-IP aus IP_ADDRESS_HEADERS.
 * Nicht gesetzt: Standard-Header eines Reverse Proxys.
 * Gesetzt, aber leer: keinem Header vertrauen (direkter Zugriff ohne Proxy,
 * sonst ließe sich über X-Forwarded-For jede IP vortäuschen). Das Rate-Limit
 * nutzt dann einen gemeinsamen Zähler je Endpunkt.
 */
export function resolveIpAddressHeaders(value: string | undefined): string[] {
  if (value === undefined) return [...DEFAULT_IP_ADDRESS_HEADERS];
  return parseList(value) ?? [];
}

/** Einstellungen für `advanced.ipAddress` in Better Auth. */
export function ipAddressOptions(env: NodeJS.ProcessEnv = process.env) {
  return {
    ipAddressHeaders: resolveIpAddressHeaders(env.IP_ADDRESS_HEADERS),
    trustedProxies: parseList(env.TRUSTED_PROXIES),
  };
}

/**
 * Client-IP nach denselben Regeln wie das Rate-Limit von Better Auth oder
 * `null`, wenn sich keine vertrauenswürdige IP ermitteln lässt.
 */
export function trustedClientIp(headers: Headers): string | null {
  const options = { advanced: { ipAddress: ipAddressOptions() } } as BetterAuthOptions;
  return getIP(headers, options) ?? null;
}
