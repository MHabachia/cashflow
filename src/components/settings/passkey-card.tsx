"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { useState } from "react";
import { useConfirm } from "@/components/ui/use-confirm";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-error-messages";
import {
  Plus,
  Trash2,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";

export interface PasskeyItem {
  id: string;
  name: string | null;
  deviceType: string;
  createdAt: string | null;
}

export function PasskeyCard({
  initialPasskeys,
}: {
  initialPasskeys: PasskeyItem[];
}) {
  const { confirm, confirmDialog } = useConfirm();
  const router = useRouter();
  const [passkeys, setPasskeys] = useState<PasskeyItem[]>(initialPasskeys);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);

  async function handleAddPasskey(e: React.FormEvent) {
    e.preventDefault();
    setAdding(true);
    try {
      const label = newName.trim() || "Mein Gerät (Passkey)";
      const res = await authClient.passkey.addPasskey({
        name: label,
      });

      if (res?.error) {
        toast.error(
          authErrorMessage(
            res.error,
            "Passkey konnte nicht registriert werden (HTTPS / Passkey-Unterstützung erforderlich)."
          )
        );
        setAdding(false);
        return;
      }

      setNewName("");
      toast.success(`Passkey „${label}“ hinterlegt.`);
      router.refresh();

      // Lokale Liste aktualisieren
      const listed = await authClient.passkey.listUserPasskeys();
      if (listed?.data) {
        setPasskeys(
          listed.data.map((p) => ({
            id: p.id,
            name: p.name ?? null,
            deviceType: p.deviceType,
            createdAt: p.createdAt
              ? new Date(p.createdAt).toLocaleDateString("de-DE")
              : null,
          }))
        );
      }
    } catch {
      toast.error(
        "Passkey-Registrierung abgebrochen oder vom Browser nicht unterstützt."
      );
    } finally {
      setAdding(false);
    }
  }

  async function handleDeletePasskey(id: string) {
    if (!(await confirm({ title: "Passkey entfernen?", confirmText: "Entfernen", variant: "danger", message: "Möchtest du diesen Passkey wirklich entfernen?" }))) {
      return;
    }
    const res = await authClient.passkey.deletePasskey({ id });
    if (res?.error) {
      toast.error(authErrorMessage(res.error, "Löschen fehlgeschlagen."));
      return;
    }
    setPasskeys((prev) => prev.filter((p) => p.id !== id));
    toast.success("Passkey entfernt.");
    router.refresh();
  }

  return (
    <Panel title="Passkeys">
      <div className="space-y-4">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Anmelden ohne Passwort per Biometrie oder Sicherheitsschlüssel.
        </p>

        <form onSubmit={handleAddPasskey} className="flex flex-col sm:flex-row gap-2">
          <Input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Gerätename (z. B. iPhone, MacBook, Android)"
            aria-label="Gerätename für den neuen Passkey"
            className="flex-1 w-auto px-3.5"
          />
          <Button type="submit" loading={adding} className="shrink-0">
            {!adding && <Plus className="w-4 h-4" aria-hidden="true" />}
            <span>Passkey hinzufügen</span>
          </Button>
        </form>

        {passkeys.length > 0 && (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 pt-1">
            {passkeys.map((pk) => (
              <div
                key={pk.id}
                className="py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {pk.name || "Passkey"}
                    </p>
                    <p className="text-zinc-500">
                      {pk.deviceType} {pk.createdAt ? `• Erstellt: ${pk.createdAt}` : ""}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeletePasskey(pk.id)}
                  className="p-2 rounded-md text-red-600 hover:bg-red-500/10"
                  title="Passkey entfernen"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
        {confirmDialog}
      </div>
    </Panel>
  );
}
