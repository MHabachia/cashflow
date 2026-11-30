// Auto‑generated test: ensure no toast messages end with "!"
import * as fs from "fs";
import * as path from "path";

function collectFiles(dir: string, ext: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, ext, out);
    } else if (entry.isFile() && entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
  return out;
}

test("toast messages must not end with exclamation mark", () => {
  const srcRoot = path.resolve(__dirname, "../../src");
  const files = collectFiles(srcRoot, ".tsx");
  const pattern = /toast\.(success|error|info|warning)\([^)]*!["']\)/;
  const offending: string[] = [];
  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    if (pattern.test(content)) {
      offending.push(file);
    }
  }
  expect(offending).toEqual([]);
});
