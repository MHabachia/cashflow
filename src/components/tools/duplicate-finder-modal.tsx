"use client";

import { useState } from "react";
import { Copy, Trash2, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";
import { formatCents, formatDateDE } from "@/lib/format";
import { deleteDuplicateTransactionAction } from "@/actions/transaction-actions";
import { toast } from "sonner";
import type { DuplicateGroup } from "@/actions/transaction-actions";
import { isDeletableDuplicate, removeDuplicateItem } from "@/lib/duplicate-detection";
import { isBankBooking } from "@/lib/bank-booking";
import { useConfirm } from "@/components/ui/use-confirm";
import { Button } from "@/components/ui/button";
import { Modal, ModalIcon } from "@/components/ui/modal";

export function DuplicateFinderModal({
  open,
  onClose,
  groups,
  onResolved,
}: {
  open: boolean;
  onClose: () => void;
  groups: DuplicateGroup[];
  onResolved?: () => void;
}) {
  const [duplicateList, setDuplicateList] = useState<DuplicateGroup[]>(groups);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { confirm, confirmDialog } = useConfirm();
  if (!open) return null;

  /**
   * Die Liste stammt aus `groups` beim Öffnen. Der Dialog wird pro Prüfung neu
   * eingebunden (siehe tools-hub-view), sonst bliebe der Anfangswert leer.
   */
  async function handleDeleteSingle(groupId: string, item: DuplicateGroup["items"][number]) {
    const bankHint = isBankBooking(item)
      ? " Zwei gleiche Umsätze am selben Tag können echt sein. Vergleiche vorher mit dem Kontoauszug."
      : "";
    const ok = await confirm({
      title: "Buchung löschen?",
      message: `„${item.description}“ vom ${formatDateDE(item.date)} über ${formatCents(item.amountCents)} wird gelöscht. Die andere Buchung der Gruppe bleibt erhalten.${bankHint}`,
      confirmText: "Löschen",
      variant: "danger",
    });
    if (!ok) return;

    setDeletingId(item.id);
    try {
      const res = await deleteDuplicateTransactionAction(item.id);
      if (res.success) {
        toast.success("Doppelte Buchung gelöscht.");
        setDuplicateList((prev) => removeDuplicateItem(prev, groupId, item.id));
        onResolved?.();
      } else {
        toast.error(res.error || "Fehler beim Löschen des Duplikats.");
      }
    } catch {
      toast.error("Fehler beim Löschen.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Doppelte Buchungen"
        description="Gleicher Betrag, ähnlicher Text, höchstens 3 Tage auseinander. Lösche den doppelten Eintrag oder behalte beide."
        icon={
          <ModalIcon>
            <Copy className="w-5 h-5" />
          </ModalIcon>
        }
        size="2xl"
        footer={
          <Button variant="ghost" onClick={onClose}>
            Schließen
          </Button>
        }
      >
        <div className="space-y-4">
          {duplicateList.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                Keine Duplikate gefunden!
              </p>
              <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                Deine Buchungen sind sauber. Es wurden keine verdächtigen Doppelbuchungen entdeckt.
              </p>
            </div>
          ) : (
            duplicateList.map((group) => (
              <div
                key={group.groupId}
                className="p-3.5 rounded-xl border border-amber-200/70 dark:border-amber-900/40 bg-amber-50/40 dark:bg-amber-950/20 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-300">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Verdacht auf Doppelbuchung:</span>
                  </span>
                  <span className="tabular-nums font-bold">
                    {formatCents(group.amountCents)}
                  </span>
                </div>

                {!group.items.some((item) => isDeletableDuplicate(item, group.items)) && (
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    Alle Buchungen dieser Gruppe stammen von der Bank und unterscheiden sich in Datum, Händler oder
                    Konto. Sie lassen sich deshalb nicht löschen. Prüfe sie im Konto oder ändere bei einer die
                    Kostenart (z. B. „Umbuchung“).
                  </p>
                )}
                <div className="space-y-1.5">
                  {group.items.map((item) => {
                    const isDeleting = deletingId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="tabular-nums text-xs text-zinc-400 shrink-0">
                              {formatDateDE(item.date)}
                            </span>
                            <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {item.description}
                            </span>
                          </div>
                          <span className="text-xs text-zinc-400 block mt-0.5">
                            {item.bankAccountName || "Manuell"}
                            {isBankBooking(item) ? " • Bankumsatz" : " • Manueller Eintrag"}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isDeletableDuplicate(item, group.items) ? (
                            <button
                              type="button"
                              onClick={() => handleDeleteSingle(group.groupId, item)}
                              disabled={isDeleting}
                              aria-label={`Buchung „${item.description}“ vom ${formatDateDE(item.date)} löschen`}
                              className="min-h-11 px-3 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/50 dark:hover:bg-red-900/50 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/50 text-xs font-semibold flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                            >
                              {isDeleting ? (
                                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>Löschen</span>
                            </button>
                          ) : (
                            <span className="text-xs text-zinc-500 dark:text-zinc-400 text-right">
                              Bankumsatz,
                              <br />
                              nicht löschbar
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>
      {confirmDialog}
    </>
  );
}
