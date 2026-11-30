"use client";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, LifeBuoy } from "lucide-react";
import {
  generateRecoveryCodesAction,
  getRecoveryCodeStatusAction,
} from "@/actions/password-recovery-actions";

export function RecoveryCodesCard() {
  const [remaining, setRemaining] = useState<number | null>(null);
  const [hasPassword, setHasPassword] = useState(true);
  const [currentPassword, setCurrentPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getRecoveryCodeStatusAction().then((s) => {
      setRemaining(s.remaining);
      setHasPassword(s.hasPassword);
    });
  }, []);

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await generateRecoveryCodesAction({ currentPassword });
    setBusy(false);
    if (!res.success || !res.codes) {
      toast.error(res.error || "Erzeugen fehlgeschlagen.");
      return;
    }
    setCodes(res.codes);
    setRemaining(res.codes.length);
    setCurrentPassword("");
  }

  const asText = codes
    ? `Cashflow – Wiederherstellungscodes\nErstellt: ${new Date().toLocaleString("de-DE")}\nJeder Code ist einmal gültig.\n\n${codes.join("\n")}\n`
    : "";

  function download() {
    const blob = new Blob([asText], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cashflow-wiederherstellungscodes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-labelledby="recovery-heading" className="space-y-4 pb-6 border-b border-zinc-200/80 dark:border-zinc-800">
      <div className="flex items-center gap-2">
        <LifeBuoy className="w-5 h-5 text-brand" aria-hidden="true" />
        <h2 id="recovery-heading" className="font-bold text-base">
          Wiederherstellungscodes
        </h2>
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        Mit einem dieser Codes kannst du unter „Passwort vergessen?“ selbst ein neues Passwort setzen.
        Bewahre sie sicher auf, z. B. ausgedruckt oder im Passwortmanager.{" "}
        {remaining !== null && (
          <strong className="text-zinc-700 dark:text-zinc-300">
            {remaining > 0 ? `${remaining} Code(s) verfügbar.` : "Noch keine Codes erzeugt."}
          </strong>
        )}
      </p>

      {codes ? (
        <div className="space-y-3">
          <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-400">
            Diese Codes werden nur jetzt angezeigt. Ältere Codes sind ab sofort ungültig.
          </p>
          <ul className="grid grid-cols-2 gap-2 tabular-nums text-sm" aria-label="Wiederherstellungscodes">
            {codes.map((c) => (
              <li key={c} className="px-3 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-center">
                {c}
              </li>
            ))}
          </ul>
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="secondary"
              onClick={() => navigator.clipboard.writeText(asText).then(() => toast.success("Kopiert."))}
              className="px-3"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" /> Kopieren
            </Button>
            <Button variant="secondary" onClick={download} className="px-3">
              <Download className="w-3.5 h-3.5" aria-hidden="true" /> Als Datei speichern
            </Button>
            <Button onClick={() => setCodes(null)} className="px-3">
              Gespeichert – ausblenden
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={generate} className="flex flex-col sm:flex-row gap-2 sm:items-end">
          {hasPassword && (
            <Field label="Aktuelles Passwort zur Bestätigung" id="recovery-current-password" className="flex-1">
              <Input
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="px-3.5"
              />
            </Field>
          )}
          <Button type="submit" loading={busy}>
            {remaining ? "Neue Codes erzeugen" : "Codes erzeugen"}
          </Button>
        </form>
      )}
    </section>
  );
}
