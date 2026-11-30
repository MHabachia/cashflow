"use client";

import { useState, useEffect, useId } from "react";
import { ArrowRightLeft, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal, ModalIcon } from "@/components/ui/modal";
import { toast } from "sonner";
import { transferBetweenAccountsAction } from "@/actions/bank-actions";
import { parseEuroToCents, formatCents, todayISO } from "@/lib/format";
import type { ConnectedAccountItem } from "./banking-hub-view";

interface AccountTransferModalProps {
  open: boolean;
  onClose: () => void;
  accounts: ConnectedAccountItem[];
  defaultTargetAccountId?: string | null;
}

export function AccountTransferModal({
  open,
  onClose,
  accounts,
  defaultTargetAccountId,
}: AccountTransferModalProps) {
  const formId = useId();
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [targetAccountId, setTargetAccountId] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [dateInput, setDateInput] = useState("");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Neuer Einmal-Schlüssel je Öffnen: Der Server bucht dieselbe Anfrage nur einmal
  const [requestId, setRequestId] = useState("");

  useEffect(() => {
    if (open) {
      setRequestId(
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`
      );
      const today = todayISO();
      setDateInput(today);
      setDescriptionInput("Kartenausgleich / Umbuchung");

      // Auto-Select Giro as Source and Target as specified or Credit Card
      const giro = accounts.find((a) => a.accountType === "checking") || accounts[0];
      const target =
        (defaultTargetAccountId && accounts.find((a) => a.id === defaultTargetAccountId)) ||
        accounts.find((a) => a.accountType === "credit_card" && a.id !== giro?.id) ||
        accounts.find((a) => a.id !== giro?.id);

      if (giro) setSourceAccountId(giro.id);
      if (target) {
        setTargetAccountId(target.id);
        // Wenn das Zielkonto ein negatives Saldo hat (z. B. -450 €), schlagen wir den Betrag direkt vor!
        if (target.balanceCents !== null && target.balanceCents !== undefined && target.balanceCents < 0) {
          const defaultCents = Math.abs(target.balanceCents);
          setAmountInput((defaultCents / 100).toFixed(2).replace(".", ","));
        } else {
          setAmountInput("");
        }
      }
    }
  }, [open, accounts, defaultTargetAccountId]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!sourceAccountId || !targetAccountId) {
      toast.error("Bitte wähle sowohl Ausgangs- als auch Zielkonto aus.");
      return;
    }
    if (sourceAccountId === targetAccountId) {
      toast.error("Ausgangskonto und Zielkonto dürfen nicht identisch sein.");
      return;
    }

    const cents = parseEuroToCents(amountInput);
    if (!cents || cents <= 0) {
      toast.error("Bitte gib einen gültigen Ausgleichsbetrag größer als 0 € an.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await transferBetweenAccountsAction({
        sourceAccountId,
        targetAccountId,
        amountCents: cents,
        date: dateInput || undefined,
        description: descriptionInput.trim() || undefined,
        clientRequestId: requestId || undefined,
      });

      if (res.success) {
        toast.success(`Kartenausgleich über ${formatCents(cents)} erfolgreich verbucht!`);
        onClose();
      } else {
        toast.error(res.error || "Umbuchung fehlgeschlagen.");
      }
    } catch {
      toast.error("Unerwarteter Fehler bei der Umbuchung.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const sourceAccount = accounts.find((a) => a.id === sourceAccountId);
  const targetAccount = accounts.find((a) => a.id === targetAccountId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kartenausgleich & Umbuchung"
      description="Geld zwischen Girokonto, Kreditkarte oder Bargeld übertragen."
      icon={
        <ModalIcon>
          <ArrowRightLeft className="w-5 h-5" />
        </ModalIcon>
      }
      size="lg"
      closeDisabled={isSubmitting}
      onSubmit={handleSubmit}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Abbrechen
          </Button>
          <Button type="submit" loading={isSubmitting} className="font-bold">
            Kartenausgleich durchführen
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Info-Banner: Cashflow-Neutralität */}
        <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/50 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-300">
          <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Cashflow-neutral:</strong> Diese Buchung gleicht deine Karte aus und wird
            nicht fälschlicherweise als doppelte Lebenshaltungsausgabe im Monats-Cashflow gezählt.
          </p>
        </div>

        {/* Ausgangskonto */}
        <div>
          <label htmlFor={`${formId}-ausgangskonto-belastung`} className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
            Ausgangskonto (Belastung)
          </label>
          <select id={`${formId}-ausgangskonto-belastung`}
            value={sourceAccountId}
            onChange={(e) => setSourceAccountId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 text-xs focus:ring-2 focus:ring-blue-500 outline-hidden transition"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} disabled={acc.id === targetAccountId}>
                {acc.accountName} {acc.balanceCents !== null ? `(${formatCents(acc.balanceCents)})` : ""}
              </option>
            ))}
          </select>
        </div>

        {/* Zielkonto */}
        <div>
          <label htmlFor={`${formId}-zielkonto-gutschrift-kartenausgleich`} className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
            Zielkonto (Gutschrift / Kartenausgleich)
          </label>
          <select id={`${formId}-zielkonto-gutschrift-kartenausgleich`}
            value={targetAccountId}
            onChange={(e) => setTargetAccountId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 text-xs focus:ring-2 focus:ring-blue-500 outline-hidden transition"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id} disabled={acc.id === sourceAccountId}>
                {acc.accountName} {acc.balanceCents !== null ? `(${formatCents(acc.balanceCents)})` : ""}
              </option>
            ))}
          </select>
        </div>

        {/* Betrag & Datum */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`${formId}-betrag`} className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Betrag (€) *
            </label>
            <input id={`${formId}-betrag`}
              type="text"
              required
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="z. B. 450,00"
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 text-xs focus:ring-2 focus:ring-blue-500 outline-hidden tabular-nums transition"
            />
          </div>

          <div>
            <label htmlFor={`${formId}-wertstellungsdatum`} className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Wertstellungsdatum
            </label>
            <input id={`${formId}-wertstellungsdatum`}
              type="date"
              required
              value={dateInput}
              onChange={(e) => setDateInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 text-xs focus:ring-2 focus:ring-blue-500 outline-hidden transition"
            />
          </div>
        </div>

        {/* Verwendungszweck */}
        <div>
          <label htmlFor={`${formId}-verwendungszweck-buchungstext-optional`} className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
            Verwendungszweck / Buchungstext (optional)
          </label>
          <input id={`${formId}-verwendungszweck-buchungstext-optional`}
            type="text"
            value={descriptionInput}
            onChange={(e) => setDescriptionInput(e.target.value)}
            placeholder="z. B. Ausgleich Kreditkartenabrechnung November"
            className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 text-xs focus:ring-2 focus:ring-blue-500 outline-hidden transition"
          />
        </div>

        {/* Transfer Summary */}
        {sourceAccount && targetAccount && (
          <div className="text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/40 p-3 rounded-xl border border-zinc-100 dark:border-zinc-800">
            <span className="font-semibold text-zinc-700 dark:text-zinc-300">Vorschau:</span>{" "}
            Überweisung von <span className="font-medium text-zinc-900 dark:text-zinc-100">{sourceAccount.accountName}</span> an{" "}
            <span className="font-medium text-zinc-900 dark:text-zinc-100">{targetAccount.accountName}</span>.
          </div>
        )}
      </div>
    </Modal>
  );
}
