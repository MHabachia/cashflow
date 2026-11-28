import fs from "node:fs";
import path from "node:path";

/** Alle .tsx-Dateien unter den angegebenen Ordnern. */
export function tsxFiles(...dirs: string[]): string[] {
  return dirs.flatMap((dir) =>
    fs
      .readdirSync(path.resolve(dir), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".tsx"))
      .map((e) => path.join(e.parentPath, e.name))
  );
}

/** Index nach dem schließenden ">" eines JSX-Tags; Klammern und Strings werden übersprungen. */
export function tagEnd(source: string, start: number): number {
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === '"' || c === "'" || c === "`") {
      const quote = c;
      for (i++; source[i] !== quote; i++) if (source[i] === "\\") i++;
    } else if (c === ">" && depth === 0) return i + 1;
  }
  throw new Error("JSX-Tag ohne Ende");
}

export function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

/** Alle Elemente eines Tags mit öffnendem Tag und Inhalt bis zum ersten schließenden Tag. */
export function elements(source: string, tag: string): { index: number; openTag: string; inner: string }[] {
  const result: { index: number; openTag: string; inner: string }[] = [];
  for (const m of source.matchAll(new RegExp(`<${tag}\\b`, "g"))) {
    const end = tagEnd(source, m.index);
    const openTag = source.slice(m.index, end);
    if (openTag.endsWith("/>")) {
      result.push({ index: m.index, openTag, inner: "" });
      continue;
    }
    const close = source.indexOf(`</${tag}>`, end);
    result.push({ index: m.index, openTag, inner: close === -1 ? "" : source.slice(end, close) });
  }
  return result;
}
