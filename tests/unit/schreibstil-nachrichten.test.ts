import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

test("toast und action messages enden nicht mit Ausrufezeichen", () => {
  const srcRoot = path.resolve(__dirname, "../../src");
  const files = collectFiles(srcRoot, ".tsx").concat(collectFiles(srcRoot, ".ts"));
  const toastPattern = /toast\.(success|error|info|warning)\([^)]*!["']\)/;
  const messagePattern = /\bmessage:\s*(\`[^\`]*|"[^"]*)!["\`]/;
  const offending: string[] = [];

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    if (toastPattern.test(content) || messagePattern.test(content)) {
      offending.push(file);
    }
  }

  assert.deepEqual(offending, []);
});
