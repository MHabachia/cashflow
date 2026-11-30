import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { elements, lineOf, tsxFiles } from "./helpers/jsx-source";

/**
 * Überschriften, Panel-/Modal-Titel und metadata.title nach docs/schreibstil.md:
 * keine „&“, keine Klammerzusätze, keine Doppelpunkte, keine Werbewörter.
 */

const WERBEWOERTER = /\b(nahtlos\w*|smart\w*|intelligent\w*|modern\w*|1-klick)\b/i;

function stripBraceBlocks(input: string): string {
  let out = "";
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (c === "{") depth++;
    else if (c === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0) out += c;
  }
  return out;
}

function headingTextParts(inner: string): string[] {
  // Kind-Tags entfernen, String-Literale aus JSX-Ausdrücken (z. B. Ternary) mitprüfen
  const withoutTags = inner.replace(/<[^>]+>/g, " ");
  const literals: string[] = [];
  for (const m of withoutTags.matchAll(/"([^"]+)"|`([^`]+)`/g)) {
    literals.push((m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " ").trim());
  }
  const plain = stripBraceBlocks(withoutTags).replace(/\s+/g, " ").trim();
  return [plain, ...literals].filter(Boolean);
}

function titleLiterals(openTag: string): string[] {
  const m = openTag.match(/\btitle=(?:"([^"]+)"|\{([^}]+)\})/);
  if (!m) return [];
  if (m[1]) return [m[1]];
  return Array.from(m[2].matchAll(/"([^"]+)"/g), (hit) => hit[1]);
}

function checkHeadingText(text: string): string | null {
  if (!text) return null;
  if (text.includes("&")) return "enthält „&“";
  if (/[()]/.test(text)) return "enthält Klammern";
  if (text.includes(":")) return "enthält Doppelpunkt";
  if (WERBEWOERTER.test(text)) return "enthält Werbewort";
  return null;
}

describe("Schreibstil: Überschriften und Titel (docs/schreibstil.md)", () => {
  it("h1–h4 enthalten kein „&“, keine Klammern, keinen Doppelpunkt und keine Werbewörter", () => {
    const violations: string[] = [];
    for (const file of tsxFiles("src")) {
      const source = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file);
      for (const tag of ["h1", "h2", "h3", "h4"]) {
        for (const el of elements(source, tag)) {
          for (const text of headingTextParts(el.inner)) {
            const issue = checkHeadingText(text);
            if (issue) {
              violations.push(`${rel}:${lineOf(source, el.index)} <${tag}> „${text}“ (${issue})`);
            }
          }
        }
      }
    }
    assert.deepEqual(violations, []);
  });

  it("Panel- und Modal-Titel enthalten kein „&“, keine Klammern, keinen Doppelpunkt und keine Werbewörter", () => {
    const violations: string[] = [];
    for (const file of tsxFiles("src")) {
      const source = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file);
      for (const comp of ["Panel", "Modal"]) {
        for (const el of elements(source, comp)) {
          for (const title of titleLiterals(el.openTag)) {
            const issue = checkHeadingText(title);
            if (issue) {
              violations.push(`${rel}:${lineOf(source, el.index)} <${comp} title="…"> „${title}“ (${issue})`);
            }
          }
        }
      }
    }
    assert.deepEqual(violations, []);
  });

  it("metadata.title der Seiten ist kurz und ohne „&“ oder Klammern", () => {
    const violations: string[] = [];
    for (const file of tsxFiles("src/app")) {
      const source = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file);
      for (const m of source.matchAll(/export const metadata\s*=\s*\{[\s\S]*?\btitle:\s*"([^"]+)"/g)) {
        const title = m[1];
        const issue = checkHeadingText(title);
        if (issue) {
          violations.push(`${rel}:${lineOf(source, m.index)} metadata.title „${title}“ (${issue})`);
        }
      }
    }
    assert.deepEqual(violations, []);
  });

  it("feste Einträge der Befehlsleiste enthalten in title und subtitle kein „&“ und keine Klammerzusätze", () => {
    const source = fs.readFileSync("src/components/layout/command-bar.tsx", "utf8");
    const violations: string[] = [];
    for (const m of source.matchAll(/\b(title|subtitle):\s*"([^"]+)"/g)) {
      const field = m[1];
      const value = m[2];
      const issue = checkHeadingText(value);
      if (issue) {
        violations.push(`command-bar.tsx:${lineOf(source, m.index)} ${field} „${value}“ (${issue})`);
      }
    }
    assert.deepEqual(violations, []);
  });
});
