"use client";

import { useState, useRef } from "react";
import { useConfirm } from "@/components/ui/use-confirm";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Download,
  Upload,
  ArrowRight,
  Copy,
  BarChart3,
} from "lucide-react";
import {
  findDuplicateTransactionsAction,
  type DuplicateGroup,
} from "@/actions/transaction-actions";
import { DuplicateFinderModal } from "./duplicate-finder-modal";
import { toast } from "sonner";
import { Button, buttonClasses } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";

export function ToolsHubView({
  isAdmin = false,
  hasPaypalAccount = false,
}: {
  hasPaypalAccount?: boolean;
  isAdmin?: boolean;
}) {
  const { confirm, confirmDialog } = useConfirm();
  const router = useRouter();
  // Duplikate State
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [duplicateGroups, setDuplicateGroups] = useState<DuplicateGroup[]>([]);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);

  // SQLite Restore State
  const [isRestoring, setIsRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleCheckDuplicates() {
    setCheckingDuplicates(true);
    try {
      const res = await findDuplicateTransactionsAction();
      if (res.success) {
        setDuplicateGroups(res.groups);
        setDuplicateModalOpen(true);
        if (res.totalDuplicates === 0) {
          toast.success("Keine doppelten Buchungen gefunden.");
        } else {
          toast.info(
            res.totalDuplicates === 1
              ? "1 mögliches Duplikat gefunden."
              : `${res.totalDuplicates} mögliche Duplikate gefunden.`
          );
        }
      } else {
        toast.error(res.error || "Fehler bei der Duplikatsprüfung.");
      }
    } catch {
      toast.error("Unerwarteter Fehler bei der Duplikatssuche.");
    } finally {
      setCheckingDuplicates(false);
    }
  }

  async function handleRestoreFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (
      !(await confirm({ title: "Sicherung wiederherstellen?", confirmText: "Wiederherstellen", variant: "warning", message: `ACHTUNG: Möchtest du das Backup „${file.name}“ wirklich wiederherstellen? Die Datei wird geprüft und beim nächsten Neustart der App eingespielt. Vorhandene Daten werden dann ersetzt (der aktuelle Stand wird vorher automatisch gesichert).` }))
    ) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setIsRestoring(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/backup", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(
          data.message ||
            "Sicherung vorgemerkt. Bitte App bzw. Container neu starten.",
          { duration: 15000 }
        );
      } else {
        toast.error(data.error || "Wiederherstellung fehlgeschlagen.");
      }
    } catch {
      toast.error("Fehler beim Upload des Backups.");
    } finally {
      setIsRestoring(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-10 max-w-4xl mx-auto pb-16">
      {/* Page Header (Open Canvas) */}
      <div className="space-y-1 pb-4 border-b border-zinc-200/80 dark:border-zinc-800">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Werkzeuge
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Duplikate prüfen, Daten exportieren und sichern
        </p>
      </div>

      {/* Import und Auto-Regeln haben ihren Hauptort unter Umsätze bzw. Kategorien (#101) */}
      <Panel title="Zu finden unter" flush>
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
          {[
            { href: "/transactions?import=1", label: "Kontoauszug importieren", place: "Umsätze" },
            { href: "/categories?tab=rules", label: "Auto-Regeln verwalten", place: "Kategorien" },
          ].map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="min-h-11 px-4 py-2.5 flex items-center justify-between gap-3 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
              >
                <span>{l.label}</span>
                <span className="flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {l.place}
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>

      {/* 3. Duplikats-Prüfer & Bereinigung */}
      <Panel title="Doppelte Buchungen">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
              Doppelte Buchungen suchen
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Findet Buchungen mit gleichem Betrag und ähnlichem Text innerhalb von drei Tagen.
            </p>
          </div>
          <Button
            onClick={handleCheckDuplicates}
            loading={checkingDuplicates}
            className="w-full sm:w-auto py-2.5 gap-2 font-semibold shrink-0"
          >
            {!checkingDuplicates && <Copy className="w-4 h-4" aria-hidden="true" />}
            <span>Auf Duplikate prüfen</span>
          </Button>
        </div>
      </Panel>

      {/* 4. PayPal & Girokonto Abgleich-Ratgeber */}
      {/* PayPal-Abgleich: nur relevant, wenn ein PayPal-Konto geführt wird */}
      {hasPaypalAccount && (
        <Panel title="PayPal abgleichen">
          <div className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-300">
            <p className="leading-relaxed">
              PayPal bucht Zahlungen als Lastschrift vom Girokonto ab. Lege PayPal als manuelles Konto an und importiere die CSV-Umsätze:
            </p>
            <ul className="space-y-1.5 list-disc pl-5">
              <li>
                Die Lastschrift auf dem Girokonto über die Regel „PayPal-Abbuchung als Umbuchung“ als <strong>⇄ Umbuchung</strong> markieren, damit sie nicht doppelt zählt.
              </li>
              <li>
                Die einzelnen Einkäufe auf dem PayPal-Konto werden über deine <strong>Auto-Regeln</strong> kategorisiert.
              </li>
            </ul>
          </div>
        </Panel>
      )}

      {/* 5. Daten-Export & Vollständiges SQLite-Backup */}
      <Panel title="Sicherung und Export">
        <div className="space-y-4">
          {isAdmin ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Jahresbericht */}
              <div className="p-4 rounded-md border border-zinc-200 dark:border-zinc-800 space-y-3 flex flex-col justify-between">
                <div className="space-y-1">
                  <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                    Jahresbericht
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Jahresauswertung mit 12-Monats-Verlauf, Sparquote, Kategorien und Jahres-CSV.
                  </p>
                </div>
                <Link
                  href="/reports"
                  className={buttonClasses({ className: "w-full py-2.5 gap-2 font-semibold" })}
                >
                  <BarChart3 className="w-4 h-4" aria-hidden="true" />
                  <span>Jahresreport öffnen</span>
                </Link>
              </div>

              {/* SQLite Backup Download */}
              <div className="p-4 rounded-md border border-zinc-200 dark:border-zinc-800 space-y-3 flex flex-col justify-between">
                <div className="space-y-1">
                  <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                    SQLite-Backup herunterladen
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Konsistenter Live-Snapshot der kompletten SQLite-Datenbank mit allen Konten, Buchungen und Einstellungen.
                  </p>
                </div>
                <a
                  href="/api/backup"
                  download
                  className={buttonClasses({ className: "w-full py-2.5 gap-2 font-semibold" })}
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Datenbank-Backup sichern</span>
                </a>
              </div>

              {/* SQLite Restore Upload */}
              <div className="p-4 rounded-md border border-zinc-200 dark:border-zinc-800 space-y-3 flex flex-col justify-between">
                <div className="space-y-1">
                  <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                    Backup wiederherstellen
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Stellt eine gesicherte `.sqlite`-Datei wieder her und sichert vorher den aktuellen Stand automatisch.
                  </p>
                </div>
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".sqlite,.db"
                    onChange={handleRestoreFile}
                    className="hidden"
                    id="restore-sqlite-file"
                  />
                  <Button
                    variant="secondary"
                    onClick={() => fileInputRef.current?.click()}
                    loading={isRestoring}
                    className="w-full py-2.5 gap-2 font-semibold"
                  >
                    {!isRestoring && <Upload className="w-4 h-4" aria-hidden="true" />}
                    <span>.sqlite Backup einspielen</span>
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-md bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
              SQLite-Snapshots und Wiederherstellungen sind Administratoren vorbehalten. Für deine Buchungen steht der CSV-Export bereit.
            </div>
          )}

          {/* CSV Export Card */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <div className="space-y-0.5">
              <h3 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100">
                CSV-Export aller Transaktionen
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Kompatibel mit Excel, Google Sheets und Numbers.
              </p>
            </div>
            <a
              href="/api/csv/export"
              download
              className={buttonClasses({ className: "w-full sm:w-auto py-2.5 gap-2 font-semibold shrink-0" })}
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>CSV herunterladen</span>
            </a>
          </div>
        </div>
      </Panel>

      {/* Duplicate Finder Modal */}
      {/* Pro Prüfung neu einbinden, damit der Dialog die aktuellen Gruppen zeigt (#99) */}
      {duplicateModalOpen && (
        <DuplicateFinderModal
          open
          onClose={() => setDuplicateModalOpen(false)}
          groups={duplicateGroups}
          onResolved={() => router.refresh()}
        />
      )}


      {confirmDialog}
    </div>
  );
}
