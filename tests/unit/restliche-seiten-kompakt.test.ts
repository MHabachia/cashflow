import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd());

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsx(full));
    else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("Step 5d: Restliche Seiten Kompakt (#155)", () => {
  const panelFiles = [
    "src/components/reports/multi-month-forecast.tsx",
    "src/components/reports/annual-report-view.tsx",
    "src/components/tools/tools-hub-view.tsx",
    "src/components/settings/user-profile-editor.tsx",
    "src/components/settings/notification-card.tsx",
    "src/components/settings/passkey-card.tsx",
    "src/components/settings/two-factor-card.tsx",
    "src/components/settings/password-change-card.tsx",
    "src/components/settings/recovery-codes-card.tsx",
    "src/components/admin/admin-dashboard-view.tsx",
    "src/components/admin/system-health-section.tsx",
    "src/components/admin/audit-log-section.tsx",
    "src/components/admin/auto-backup-section.tsx",
  ];

  it("alle konvertierten Komponenten nutzen Panel", () => {
    for (const file of panelFiles) {
      const src = read(file);
      assert.ok(src.includes("@/components/ui/panel"), `${file} muss Panel importieren`);
      assert.match(src, /<Panel[\s>]/, `${file} muss <Panel verwenden`);
    }
  });

  it("Section ist aus finance.tsx entfernt und wird nirgends in src/ importiert", () => {
    const financeSrc = read("src/components/ui/finance.tsx");
    assert.doesNotMatch(financeSrc, /export\s+function\s+Section\b/);

    for (const full of walkTsx(path.join(ROOT, "src"))) {
      const src = fs.readFileSync(full, "utf8");
      assert.doesNotMatch(
        src,
        /import\s*\{[^}]*\bSection\b[^}]*\}\s*from\s*["']@\/components\/ui\/finance["']/,
        `${full} darf Section nicht aus finance importieren`
      );
    }
  });

  it("inviteEmail-Input im Admin-Bereich hat ein aria-label", () => {
    const adminSrc = read("src/components/admin/admin-dashboard-view.tsx");
    assert.match(adminSrc, /value=\{inviteEmail\}[\s\S]{0,300}aria-label=/);
  });

  it("ADR 0005 ist als abgeschlossen markiert", () => {
    const adr = read("docs/adr/0005-gestaltung-kompakt.md");
    assert.ok(adr.includes("Status: abgeschlossen"));
  });
});
