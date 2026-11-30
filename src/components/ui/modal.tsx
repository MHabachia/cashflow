"use client";

import type { FormEvent, ReactNode } from "react";
import { X } from "lucide-react";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import { cn } from "@/lib/utils";

const SIZE = {
  xs: "max-w-xs",
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
} as const;

/** Kopf mit sichtbarem Titel (Standard) oder mit eigenem Inhalt und Beschriftung per aria-label */
type ModalHeading =
  | {
      title: ReactNode;
      description?: ReactNode;
      /** Symbol links neben dem Titel, z. B. <ModalIcon> */
      icon?: ReactNode;
      ariaLabel?: never;
      header?: never;
    }
  | {
      /** Name des Dialogs für Screenreader, wenn es keinen sichtbaren Titel gibt */
      ariaLabel: string;
      /** Ersetzt Symbol, Titel und Beschreibung im Kopf, z. B. durch einen Umschalter */
      header: ReactNode;
      title?: never;
      description?: never;
      icon?: never;
    };

type ModalProps = ModalHeading & {
  open: boolean;
  onClose: () => void;
  size?: keyof typeof SIZE;
  /** "sheet": auf dem Handy unten angedockt (Bottom-Sheet), ab `sm` wie ein normaler Dialog */
  variant?: "dialog" | "sheet";
  /** Sperrt Schließen-Button und Escape, z. B. während gespeichert wird */
  closeDisabled?: boolean;
  /** Macht Inhalt und Fußleiste zu einem Formular */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  /** Aktionen unten rechts */
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
};

/**
 * Dialog mit Overlay, Kopf (Symbol, Titel, Beschreibung, Schließen),
 * Inhalt und Fußleiste. Fokusführung und Escape kommen aus useDialogA11y.
 *
 * Der Dialog ist höchstens 90 % der Fensterhöhe hoch; Kopf und Fußleiste
 * bleiben stehen, nur der Inhalt scrollt. Mit `onSubmit` liegen Inhalt und
 * Fußleiste in einem gemeinsamen Formular, sodass Enter und ein
 * `type="submit"`-Button in der Fußleiste absenden.
 */
export function Modal(props: ModalProps) {
  const {
    open,
    onClose,
    size = "md",
    variant = "dialog",
    closeDisabled = false,
    onSubmit,
    footer,
    className,
    children,
  } = props;
  // Ohne onClose ignoriert useDialogA11y die Escape-Taste. Über die Ref im Hook,
  // nicht über closeOnEscape, damit sich der Fokus beim Umschalten nicht verschiebt.
  const { dialogProps, titleId } = useDialogA11y({ open, onClose: closeDisabled ? undefined : onClose });
  if (!open) return null;

  const sheet = variant === "sheet";
  // Ohne sichtbaren Titel gibt es nichts, worauf aria-labelledby zeigen könnte
  const labelProps =
    props.ariaLabel !== undefined ? { "aria-labelledby": undefined, "aria-label": props.ariaLabel } : {};

  const body = (
    <>
      {children && <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-4">{children}</div>}
      {footer && <div className="flex shrink-0 items-center justify-end gap-2 px-6 pt-6">{footer}</div>}
    </>
  );

  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-150",
        sheet ? "items-end sm:items-center sm:p-4" : "items-center p-4"
      )}
    >
      <div
        {...dialogProps}
        {...labelProps}
        className={cn(
          "flex w-full flex-col overflow-hidden border border-zinc-200 bg-white shadow-2xl animate-in zoom-in-95 duration-150 dark:border-zinc-800 dark:bg-zinc-900",
          sheet
            ? // Unten Platz für den Home-Indikator (wie .pb-safe, aber mindestens pb-6)
              "max-h-[92dvh] rounded-t-3xl border-b-0 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:max-h-[90dvh] sm:rounded-3xl sm:border-b sm:pb-6"
            : "max-h-[90dvh] rounded-3xl pb-6",
          SIZE[size],
          className
        )}
      >
        {sheet && (
          <div
            aria-hidden="true"
            className="mx-auto mt-2 -mb-3 h-1 w-10 shrink-0 rounded-full bg-zinc-300 dark:bg-zinc-700 sm:hidden"
          />
        )}
        <div className={cn("flex shrink-0 gap-3.5 px-6 pt-6", props.header !== undefined ? "items-center" : "items-start")}>
          {props.header !== undefined ? (
            <div className="min-w-0 flex-1">{props.header}</div>
          ) : (
            <>
              {props.icon}
              <div className="min-w-0 flex-1">
                <h3 id={titleId} className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
                  {props.title}
                </h3>
                {props.description && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">{props.description}</p>
                )}
              </div>
            </>
          )}
          <button
            aria-label="Schließen"
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            className="inline-flex items-center justify-center min-w-11 min-h-11 -m-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition rounded-lg disabled:opacity-50"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {onSubmit ? (
          <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
            {body}
          </form>
        ) : (
          body
        )}
      </div>
    </div>
  );
}

/** Symbol im Kopf eines Modals in neutralem Kästchen */
export function ModalIcon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400",
        className
      )}
    >
      {children}
    </div>
  );
}
