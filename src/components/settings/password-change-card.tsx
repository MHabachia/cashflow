"use client";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-policy";
import { useState } from "react";
import { changeOwnPasswordAction } from "@/actions/auth-actions";
import { Check } from "lucide-react";
import { toast } from "sonner";

export function PasswordChangeCard() {
    const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const res = await changeOwnPasswordAction({
      currentPassword,
      newPassword,
    });
    setLoading(false);

    if (res.success) {
      toast.success("Passwort geändert.");
      setCurrentPassword("");
      setNewPassword("");
    } else {
      toast.error(res.error || "Fehler beim Ändern des Passworts.");
    }
  }

  return (
    <Panel title="Eigenes Passwort ändern">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Aktuelles Passwort">
            <Input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              className="px-3.5"
            />
          </Field>
          <Field label={`Neues Passwort (mind. ${PASSWORD_MIN_LENGTH} Zeichen)`}>
            <Input
              type="password"
              required
              minLength={PASSWORD_MIN_LENGTH}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              className="px-3.5"
            />
          </Field>
        </div>

        <Button type="submit" loading={loading} className="py-2.5">
          {!loading && <Check className="w-4 h-4" aria-hidden="true" />}
          <span>Passwort aktualisieren</span>
        </Button>
      </form>
    </Panel>
  );
}
