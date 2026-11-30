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

/**
 * Dialog mit Overlay, Kopf (Symbol, Titel, Beschreibung, Schließen),
 * Inhalt und Fußleiste. Fokusführung und Escape kommen aus useDialogA11y.
 *
 * Der Dialog ist höchstens 90 % der Fensterhöhe hoch; Kopf und Fußleiste
 * bleiben stehen, nur der Inhalt scrollt. Mit `onSubmit` liegen Inhalt und
 * Fußleiste in einem gemeinsamen Formular, sodass Enter und ein
 * `type="submit"`-Button in der Fußleiste absenden.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  icon,
  size = "md",
  closeDisabled = false,
  onSubmit,
  footer,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  /** Symbol links neben dem Titel, z. B. <ModalIcon> */
  icon?: ReactNode;
  size?: keyof typeof SIZE;
  /** Sperrt Schließen-Button und Escape, z. B. während gespeichert wird */
  closeDisabled?: boolean;
  /** Macht Inhalt und Fußleiste zu einem Formular */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  /** Aktionen unten rechts */
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  // Ohne onClose ignoriert useDialogA11y die Escape-Taste. Über die Ref im Hook,
  // nicht über closeOnEscape, damit sich der Fokus beim Umschalten nicht verschiebt.
  const { dialogProps, titleId } = useDialogA11y({ open, onClose: closeDisabled ? undefined : onClose });
  if (!open) return null;

  const body = (
    <>
      {children && <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-4">{children}</div>}
      {footer && <div className="flex shrink-0 items-center justify-end gap-2 px-6 pt-6">{footer}</div>}
    </>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        {...dialogProps}
        className={cn(
          "flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-3xl border border-zinc-200 bg-white pb-6 shadow-2xl animate-in zoom-in-95 duration-150 dark:border-zinc-800 dark:bg-zinc-900",
          SIZE[size],
          className
        )}
      >
        <div className="flex shrink-0 items-start gap-3.5 px-6 pt-6">
          {icon}
          <div className="min-w-0 flex-1">
            <h3 id={titleId} className="font-extrabold text-base text-zinc-900 dark:text-zinc-100">
              {title}
            </h3>
            {description && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">{description}</p>
            )}
          </div>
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
