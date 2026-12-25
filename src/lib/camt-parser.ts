import type { ParsedStatementTransaction } from "@/lib/pdf-statement-parser";
import { UserFacingError } from "@/lib/errors";

/**
 * Parser für ISO-20022-Kontoauszüge (CAMT.053, auch CAMT.052/054), wie sie
 * deutsche Banken im Online-Banking anbieten.
 *
 * Bewusst ohne XML-Bibliothek: Es werden nur die benötigten Elemente gelesen,
 * Namensraum-Präfixe werden ignoriert und Entitäten dekodiert. Externe
 * Entitäten/DTDs werden nie aufgelöst (kein XXE-Risiko).
 */

export interface CamtTransaction extends ParsedStatementTransaction {
  status: "booked" | "pending";
  reference?: string;
  counterparty?: string;
}

export interface CamtStatement {
  iban?: string;
  currency?: string;
  transactions: CamtTransaction[];
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

/** Zeichen zu einer numerischen Entität; ungültige Codepunkte werden verworfen. */
function codePointToString(codePoint: number): string {
  if (
    !Number.isInteger(codePoint) ||
    codePoint < 1 ||
    codePoint > 0x10ffff ||
    (codePoint >= 0xd800 && codePoint <= 0xdfff)
  ) {
    return "";
  }
  return String.fromCodePoint(codePoint);
}

/**
 * Entfernt Abschnitte von `open` bis `close`, mit `keepContent` nur die Begrenzer.
 * Fehlt das Ende, bricht die Suche ab: Ein Ausdruck wie `/<!--[\s\S]*?-->/g` liefe
 * bei jedem offenen Anfang bis zum Dateiende und blockierte den Server minutenlang.
 */
function stripSections(text: string, open: RegExp, close: string, keepContent = false): string {
  const opener = new RegExp(open.source, `g${open.flags.replace("g", "")}`);
  const parts: string[] = [];
  let position = 0;
  for (let match = opener.exec(text); match; match = opener.exec(text)) {
    const contentStart = match.index + match[0].length;
    const contentEnd = text.indexOf(close, contentStart);
    if (contentEnd === -1) break;
    parts.push(text.slice(position, match.index));
    if (keepContent) parts.push(text.slice(contentStart, contentEnd));
    position = contentEnd + close.length;
    opener.lastIndex = position;
  }
  parts.push(text.slice(position));
  return parts.join("");
}

function decode(value: string): string {
  return stripSections(value, /<!\[CDATA\[/, "]]>", true)
    // In einem Durchlauf, damit „&amp;#65;“ nicht doppelt entschlüsselt wird
    .replace(/&(?:(amp|lt|gt|quot|apos)|#(\d{1,8})|#x([0-9a-f]{1,8}));/gi, (m, named, dec, hex) => {
      if (named) return ENTITIES[m] ?? m;
      return codePointToString(dec !== undefined ? Number(dec) : parseInt(hex, 16));
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** Entfernt Namensraum-Präfixe (`<ns2:Ntry>` → `<Ntry>`), Kommentare und DTDs. */
function normalizeXml(xml: string): string {
  const withoutComments = stripSections(xml, /<!--/, "-->");
  return stripSections(withoutComments, /<!DOCTYPE/i, ">")
    .replace(/<(\/?)[A-Za-z0-9_.-]+:/g, "<$1");
}

/** Inhalte aller `<tag>…</tag>`. Endet beim ersten Tag ohne Abschluss (siehe stripSections). */
function blocks(xml: string, tag: string): string[] {
  const open = `<${tag}`;
  const close = `</${tag}>`;
  const contents: string[] = [];
  let start = xml.indexOf(open);
  while (start !== -1) {
    const afterName = start + open.length;
    let next = afterName;
    // `<Ntry` ist auch der Anfang von `<NtryDtls>`
    if (/[\s>]/.test(xml.charAt(afterName))) {
      const tagEnd = xml.indexOf(">", afterName);
      const contentEnd = tagEnd === -1 ? -1 : xml.indexOf(close, tagEnd + 1);
      if (contentEnd === -1) break;
      contents.push(xml.slice(tagEnd + 1, contentEnd));
      next = contentEnd + close.length;
    }
    start = xml.indexOf(open, next);
  }
  return contents;
}

function first(xml: string, path: string[]): string | undefined {
  let current: string | undefined = xml;
  for (const tag of path) {
    if (current === undefined) return undefined;
    current = blocks(current, tag)[0];
  }
  return current === undefined ? undefined : decode(current);
}

function amountWithCurrency(xml: string): { value: number; currency?: string } | null {
  let start = xml.indexOf("<Amt");
  while (start !== -1) {
    const tagEnd = xml.indexOf(">", start);
    const contentEnd = tagEnd === -1 ? -1 : xml.indexOf("<", tagEnd + 1);
    if (contentEnd === -1) return null;
    const content = xml.slice(tagEnd + 1, contentEnd).trim();
    if (xml.startsWith("</Amt>", contentEnd) && /^[0-9]+(?:\.[0-9]+)?$/.test(content)) {
      const attributes = xml.slice(start + "<Amt".length, tagEnd);
      return { value: Number(content), currency: attributes.match(/^\s+Ccy="([A-Z]{3})"/)?.[1] };
    }
    start = xml.indexOf("<Amt", tagEnd + 1);
  }
  return null;
}

export function isCamtXml(text: string): boolean {
  return /urn:iso:std:iso:20022:tech:xsd:camt\.05[234]/.test(text) || /<(\w+:)?BkToCstmrStmt>/.test(text);
}

export function parseCamtStatement(xmlText: string): CamtStatement {
  const xml = normalizeXml(xmlText);
  if (!/<(BkToCstmrStmt|BkToCstmrAcctRpt|BkToCstmrDbtCdtNtfctn)>/.test(xml)) {
    throw new UserFacingError("Keine CAMT-Datei (BkToCstmrStmt nicht gefunden).");
  }

  const iban = first(xml, ["Acct", "Id", "IBAN"]);
  const currency = first(xml, ["Acct", "Ccy"]);
  const transactions: CamtTransaction[] = [];

  for (const entry of blocks(xml, "Ntry")) {
    const amount = amountWithCurrency(entry);
    if (!amount || !Number.isFinite(amount.value)) continue;

    const indicator = first(entry, ["CdtDbtInd"]);
    // Storno (RvslInd=true) kehrt die Richtung um
    const reversal = first(entry, ["RvslInd"]) === "true";
    let isCredit = indicator === "CRDT";
    if (reversal) isCredit = !isCredit;

    const statusRaw = first(entry, ["Sts", "Cd"]) ?? first(entry, ["Sts"]) ?? "BOOK";
    const status = /PDNG|INFO/i.test(statusRaw) ? "pending" : "booked";

    const dateRaw =
      first(entry, ["BookgDt", "Dt"]) ??
      first(entry, ["BookgDt", "DtTm"]) ??
      first(entry, ["ValDt", "Dt"]) ??
      first(entry, ["ValDt", "DtTm"]);
    if (!dateRaw) continue;
    const date = dateRaw.slice(0, 10);

    const details = blocks(entry, "TxDtls")[0] ?? entry;
    // Gegenpartei: bei Lastschrift der Zahlungsempfänger, bei Gutschrift der Zahler
    const creditor =
      first(details, ["RltdPties", "Cdtr", "Pty", "Nm"]) ?? first(details, ["RltdPties", "Cdtr", "Nm"]);
    const debtor =
      first(details, ["RltdPties", "Dbtr", "Pty", "Nm"]) ?? first(details, ["RltdPties", "Dbtr", "Nm"]);
    const counterparty = isCredit ? debtor : creditor;

    const remittance = blocks(details, "Ustrd").map(decode).join(" ").trim();
    const additional = first(entry, ["AddtlNtryInf"]);
    const reference = first(entry, ["AcctSvcrRef"]) ?? first(details, ["Refs", "EndToEndId"]);

    const description =
      [counterparty, remittance || additional].filter(Boolean).join(" – ").slice(0, 200) ||
      "Kontoumsatz";

    transactions.push({
      date,
      amountCents: Math.round(amount.value * 100),
      type: isCredit ? "income" : "expense",
      description,
      status,
      reference: reference && reference !== "NOTPROVIDED" ? reference : undefined,
      counterparty,
    });
  }

  return { iban, currency, transactions };
}
