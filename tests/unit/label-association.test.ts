import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tagEnd, tsxFiles } from "./helpers/jsx-source";

/**
 * Prüft den Quelltext: Jedes <label> ist mit seinem Feld verknüpft, entweder
 * über htmlFor oder weil es das Feld umschließt. Ohne Verknüpfung fokussiert
 * ein Klick auf das Label das Feld nicht, und Screenreader lesen keinen Namen vor.
 */

interface LabelInfo {
  file: string;
  line: number;
  htmlFor: string | null;
  wrapsControl: boolean;
}

function labelsIn(file: string): { labels: LabelInfo[]; ids: Set<string> } {
  const source = fs.readFileSync(file, "utf8");
  const labels: LabelInfo[] = [];
  for (const m of source.matchAll(/<label\b/g)) {
    const end = tagEnd(source, m.index);
    const openTag = source.slice(m.index, end);
    const close = source.indexOf("</label>", end);
    const inner = close === -1 ? "" : source.slice(end, close);
    labels.push({
      file,
      line: source.slice(0, m.index).split("\n").length,
      htmlFor: /\shtmlFor=(\{[^}]*\}|"[^"]*")/.exec(openTag)?.[1] ?? null,
      wrapsControl: /<(input|select|textarea)\b/.test(inner),
    });
  }
  const ids = new Set<string>();
  for (const m of source.matchAll(/<(input|select|textarea)\b/g)) {
    const tag = source.slice(m.index, tagEnd(source, m.index));
    const id = /\sid=(\{[^}]*\}|"[^"]*")/.exec(tag)?.[1];
    if (id) ids.add(id);
  }
  return { labels, ids };
}

describe("Labels sind mit ihren Feldern verknüpft", () => {
  const files = tsxFiles("src/components", "src/app");

  it("jedes Label hat htmlFor oder umschließt sein Feld", () => {
    const missing = files.flatMap((f) => labelsIn(f).labels).filter((l) => !l.htmlFor && !l.wrapsControl);
    assert.deepEqual(
      missing.map((l) => `${path.relative(process.cwd(), l.file)}:${l.line}`),
      [],
      "Label ohne Verknüpfung (htmlFor ergänzen oder bei Button-Gruppen <p id> + role=\"group\" nutzen)"
    );
  });

  it("jedes htmlFor verweist auf ein Feld in derselben Datei", () => {
    const dangling = files.flatMap((f) => {
      const { labels, ids } = labelsIn(f);
      return labels
        .filter((l) => l.htmlFor && !ids.has(l.htmlFor))
        .map((l) => `${path.relative(process.cwd(), l.file)}:${l.line} ${l.htmlFor}`);
    });
    assert.deepEqual(dangling, []);
  });
});
