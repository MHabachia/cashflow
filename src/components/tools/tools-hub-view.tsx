"use client";

import { useState, useRef } from "react";
import { useConfirm } from "@/components/ui/use-confirm";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Download,
  Upload,
  Loader2,
  Landmark,
  ShieldCheck,
  CheckCircle2,
  HelpCircle,
  ArrowRight,
  Wallet,
  Copy,
  Database,
  AlertTriangle,
  BarChart3,
} from "lucide-react";
import {
  findDuplicateTransactionsAction,
  type DuplicateGroup,
} from "@/actions/transaction-actions";
import { DuplicateFinderModal } from "./duplicate-finder-modal";
import { toast } from "sonner";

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
          toast.success("Keine doppelten Buchungen gefunden. Alles sauber!");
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
          Werkzeuge & Datenverwaltung
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Duplikate prüfen, Daten exportieren und sichern
        </p>
      </div>

      {/* Import und Auto-Regeln haben ihren Hauptort unter Umsätze bzw. Kategorien (#101) */}
      <section aria-labelledby="tools-elsewhere" className="space-y-2">
        <h2 id="tools-elsewhere" className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
          Zu finden unter
        </h2>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 border-y border-zinc-100 dark:border-zinc-800 text-sm">
          {[
            { href: "/transactions?import=1", label: "Kontoauszug importieren", place: "Umsätze" },
            { href: "/categories?tab=rules", label: "Auto-Regeln verwalten", place: "Kategorien" },
          ].map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="min-h-11 py-2.5 flex items-center justify-between gap-3 text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100"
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
      </section>

      {/* 3. Duplikats-Prüfer & Bereinigung */}
      <section className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Copy className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
              <span>Dubletten-Prüfer & Bereinigung</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Spürt versehentlich doppelt erfasste oder importierte Buchungen auf
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
          <div className="space-y-0.5">
            <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
              Doppelte Buchungen scannen
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Findet Buchungen mit gleichem Betrag und ähnlichem Text, die höchstens 3 Tage auseinanderliegen,
              z. B. doppelt erfasst oder zusätzlich importiert.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCheckDuplicates}
            disabled={checkingDuplicates}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-brand text-white hover:opacity-90 font-bold text-xs flex items-center justify-center gap-2 transition shrink-0 cursor-pointer disabled:opacity-50"
          >
            {checkingDuplicates ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span>Auf Duplikate prüfen</span>
          </button>
        </div>
      </section>

      {/* 4. PayPal & Girokonto Abgleich-Ratgeber */}
      {/* PayPal-Abgleich: nur relevant, wenn ein PayPal-Konto geführt wird */}
      {hasPaypalAccount && (
      <section className="space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
                <span>PayPal & Girokonto nahtlos abgleichen</span>
              </h2>
              <p className="text-xs text-zinc-400">
                Wie Zahlungen zwischen PayPal und deinem Girokonto neutral bleiben
              </p>
            </div>
          </div>
  
          <div className="p-5 rounded-lg bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200/70 dark:border-zinc-800 space-y-3 text-xs text-zinc-600 dark:text-zinc-300">
            <p className="leading-relaxed">
              <strong>So funktioniert der Abgleich:</strong> PayPal bucht Zahlungen als Lastschrift von deinem
              Girokonto ab. Wenn du dein PayPal-Konto als manuelles Konto anlegst und die CSV-Umsätze von
              PayPal importierst:
            </p>
            <ul className="space-y-1.5 list-disc pl-5">
              <li>
                Die Lastschrift auf dem Girokonto wird als <strong>⇄ Umbuchung</strong> markiert
                (damit die Ausgabe nicht doppelt zählt). Aktiviere dafür in den Regeln
                „PayPal-Abbuchung als Umbuchung“.
              </li>
              <li>
                Die eigentlichen Einkäufe (z. B. Lieferando, Steam, eBay) liegen auf deinem PayPal-Konto
                und werden über deine <strong>Auto-Kategorisierungs-Regeln</strong> automatisch der passenden
                Kategorie zugeordnet.
              </li>
            </ul>
          </div>
        </section>
      )}

      {/* 5. Daten-Export & Vollständiges SQLite-Backup */}
      <section className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-zinc-100 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Datenbank-Sicherung & Export</span>
            </h2>
            <p className="text-xs text-zinc-400">
              Sichere deine komplette SQLite-Datenbank oder exportiere CSV-Dateien
            </p>
          </div>
        </div>

        {isAdmin ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Jahresbericht */}
            <div className="p-5 rounded-lg border border-zinc-200/80 dark:border-zinc-800 space-y-3 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-zinc-900 dark:text-zinc-100" />
                    <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                      Jahresbericht
                    </h3>
                  </div>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400 border border-purple-500/20">
                    Jahresbilanz
                  </span>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Umfassende Jahresauswertung mit 12-Monats-Verlauf, Sparquote, Ausgabenkategorien für die Einkommensteuererklärung und separatem Jahres-CSV-Download.
                </p>
              </div>
              <Link
                href="/reports"
                className="w-full px-4 py-2.5 rounded-xl bg-brand text-white hover:opacity-90 font-bold text-xs flex items-center justify-center gap-2 transition"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Jahresreport öffnen</span>
              </Link>
            </div>

            {/* SQLite Backup Download */}
            <div className="p-5 rounded-lg border border-zinc-200/80 dark:border-zinc-800 space-y-3 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                    SQLite-Backup herunterladen
                  </h3>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Erstellt einen konsistenten Live-Snapshot deiner SQLite-Datenbank (`.sqlite`). Enthält alle Konten,
                  Buchungen, Kategorien und Einstellungen für sichere Server-Backups.
                </p>
              </div>
              <a
                href="/api/backup"
                download
                className="w-full px-4 py-2.5 rounded-xl bg-brand text-white hover:opacity-90 font-bold text-xs flex items-center justify-center gap-2 transition"
              >
                <Download className="w-4 h-4" />
                <span>Datenbank-Backup sichern</span>
              </a>
            </div>

            {/* SQLite Restore Upload */}
            <div className="p-5 rounded-lg border border-zinc-200/80 dark:border-zinc-800 space-y-3 flex flex-col justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Upload className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                    Backup wiederherstellen
                  </h3>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Stellt eine zuvor gesicherte `.sqlite`-Datei wieder her. Ein automatisches Sicherheits-Backup des
                  aktuellen Zustands wird vor dem Austausch angelegt.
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
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isRestoring}
                  className="w-full px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  {isRestoring ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>.sqlite Backup einspielen</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-lg bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/80 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-2.5">
            <Database className="w-4 h-4 text-zinc-400 shrink-0" />
            <span>
              Vollständige SQLite-Datenbank-Snapshots und Wiederherstellungen sind aus Sicherheitsgründen Administratoren vorbehalten. Für deine Buchungen steht der CSV-Export bereit.
            </span>
          </div>
        )}

        {/* CSV Export Card */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-lg border border-zinc-200/80 dark:border-zinc-800">
          <div className="space-y-0.5">
            <h3 className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
              CSV-Export aller Transaktionen
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Kompatibel mit Excel, Google Sheets und Numbers.
            </p>
          </div>
          <a
            href="/api/csv/export"
            download
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-brand text-white hover:opacity-90 font-bold text-xs flex items-center justify-center gap-2 transition shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>CSV herunterladen</span>
          </a>
        </div>
      </section>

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
