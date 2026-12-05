"use client";

import { Button } from "@/components/ui/button";
import { useState, useEffect, useId } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/auth-error-messages";
import { getBrandingAction } from "@/actions/auth-actions";
import { clearCachedFinancialData } from "@/lib/offline-queue";
import { CashflowLogo } from "@/components/ui/cashflow-logo";
import {
  Lock,
  Mail,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Fingerprint,
} from "lucide-react";
import { toast } from "sonner";

export default function LoginPage() {
  const formId = useId();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [banned, setBanned] = useState(false);
  const hydrated = useHydrated();
  const [branding, setBranding] = useState<{
    appName: string;
    appSubtitle: string;
    primaryColor: string;
    customLogoPath: string | null;
  }>({
    appName: "Cashflow",
    appSubtitle: "Fixkosten & Variable Ausgaben",
    primaryColor: "#2563eb",
    customLogoPath: null,
  });

  // Auf der Anmeldeseite ist niemand angemeldet (abgemeldet, Sitzung
  // abgelaufen oder gesperrt): zwischengespeicherte Finanzdaten entfernen
  useEffect(() => {
    clearCachedFinancialData();
    // requireUser leitet gesperrte Konten mit ?banned=1 hierher
    setBanned(new URLSearchParams(window.location.search).get("banned") === "1");
  }, []);

  useEffect(() => {
    getBrandingAction()
      .then((data) => {
        if (data?.appName) setBranding(data);
      })
      .catch(() => {
        fetch("/api/branding/info")
          .then((r) => r.json())
          .then((data) => {
            if (data?.appName) setBranding(data);
          })
          .catch(() => {});
      });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      const { data, error } = await authClient.signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        toast.error(
          authErrorMessage(error, "Anmeldung fehlgeschlagen. Bitte Zugangsdaten prüfen.")
        );
        setLoading(false);
        return;
      }

      // Falls der Benutzer 2FA aktiviert hat -> 2FA-Eingabe anzeigen
      if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        setNeedsTwoFactor(true);
        setLoading(false);
        return;
      }

      toast.success("Angemeldet.");
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Netzwerkfehler bei der Anmeldung.");
      setLoading(false);
    }
  }

  async function handleVerifyTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      const { error } = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({
            code: totpCode.trim(),
          })
        : await authClient.twoFactor.verifyTotp({
            code: totpCode.trim(),
            trustDevice: true,
          });

      if (error) {
        toast.error(authErrorMessage(error, "Ungültiger 2FA-Code."));
        setLoading(false);
        return;
      }

      toast.success("Angemeldet.");
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Fehler bei der 2FA-Prüfung.");
      setLoading(false);
    }
  }

  async function handlePasskeySignIn() {
    setLoading(true);
    try {
      const res = await authClient.signIn.passkey();
      if (res?.error) {
        toast.error(
          authErrorMessage(res.error, "Passkey-Anmeldung fehlgeschlagen.")
        );
        setLoading(false);
        return;
      }
      toast.success("Angemeldet.");
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Passkey-Anmeldung abgebrochen.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh flex flex-col justify-center px-5 py-10 pt-safe pb-safe max-w-md mx-auto">
      <div className="flex flex-col items-center text-center mb-8">
        <CashflowLogo
          className="w-16 h-16 shadow-xl rounded-lg mb-4"
          primaryColor={branding.primaryColor}
          customLogoPath={branding.customLogoPath}
        />
        <h1 className="text-2xl font-bold tracking-tight">
          {branding.appName}
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
          {branding.appSubtitle}
        </p>
      </div>

      {banned && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          Dieses Konto ist gesperrt.
        </p>
      )}

      {needsTwoFactor ? (
        <form
          onSubmit={handleVerifyTwoFactor}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-brand dark:text-brand-light">
            <ShieldCheck className="w-5 h-5" />
            <h2 className="font-bold text-base">
              Zwei-Faktor-Bestätigung
            </h2>
          </div>
          <p className="text-xs text-zinc-500">
            {useBackupCode
              ? "Gib einen deiner Notfall-Backup-Codes ein."
              : "Gib den 6-stelligen Code aus deiner Authenticator-App ein."}
          </p>

          <input
            type="text"
            inputMode={useBackupCode ? "text" : "numeric"}
            required
            autoFocus
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder={useBackupCode ? "Backup-Code" : "000000"}
            aria-label={useBackupCode ? "Notfall-Backup-Code" : "6-stelliger Code aus der Authenticator-App"}
            className="w-full px-4 py-3 text-center text-xl tabular-nums rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-brand"
          />

          <Button
            type="submit"
            disabled={loading || !hydrated}
            aria-busy={loading || undefined}
            className="w-full py-3 px-4 gap-2 text-base disabled:opacity-60"
          >
            {loading ? (
              <>
                {/* Ohne Text hätte der Button beim Laden keinen Namen */}
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                <span className="sr-only">Wird angemeldet …</span>
              </>
            ) : (
              <>
                <span>Bestätigen & Anmelden</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </Button>

          <div className="flex items-center justify-between text-xs pt-1">
            <button
              type="button"
              onClick={() => {
                setUseBackupCode((v) => !v);
                setTotpCode("");
              }}
              className="text-brand dark:text-brand-light hover:underline"
            >
              {useBackupCode
                ? "Authenticator-Code nutzen"
                : "Notfall-Backup-Code nutzen"}
            </button>
            <button
              type="button"
              onClick={() => {
                setNeedsTwoFactor(false);
                setTotpCode("");
              }}
              className="text-zinc-500 hover:underline"
            >
              Zurück
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg p-6 space-y-4"
        >
          <div>
            <label htmlFor={`${formId}-e-mail-adresse`} className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
              E-Mail-Adresse
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input id={`${formId}-e-mail-adresse`}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@beispiel.de"
                className="w-full pl-10 pr-3.5 py-2.5 text-base rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-brand"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor={`${formId}-passwort`} className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Passwort
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-brand dark:text-brand-light font-medium hover:underline"
              >
                Passwort vergessen?
              </Link>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input id={`${formId}-passwort`}
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-3.5 py-2.5 text-base rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 focus:outline-none focus:ring-2 focus:ring-brand"
              />
            </div>
          </div>

          <Button
            type="submit"
            disabled={loading || !hydrated}
            aria-busy={loading || undefined}
            className="w-full py-3 px-4 gap-2 text-base active:scale-[0.99] disabled:opacity-60"
          >
            {loading ? (
              <>
                {/* Ohne Text hätte der Button beim Laden keinen Namen */}
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                <span className="sr-only">Wird angemeldet …</span>
              </>
            ) : (
              <>
                <span>Anmelden</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </Button>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-zinc-200 dark:border-zinc-800" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-white dark:bg-zinc-900 px-2 text-zinc-400">
                oder
              </span>
            </div>
          </div>

          <Button
            variant="secondary"
            disabled={loading}
            onClick={handlePasskeySignIn}
            className="w-full py-2.5 px-4 gap-2 text-sm border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 disabled:opacity-60"
          >
            <Fingerprint className="w-4 h-4 text-brand" aria-hidden="true" />
            <span>Mit Passkey anmelden (Face ID / Touch ID)</span>
          </Button>
        </form>
      )}

      <p className="text-center text-sm text-zinc-500 dark:text-zinc-400 mt-6">
        Noch kein Konto?{" "}
        <Link
          href="/register"
          className="text-brand dark:text-brand-light font-medium hover:underline"
        >
          Ersteinrichtung / Einladung einlösen
        </Link>
      </p>
    </div>
  );
}
