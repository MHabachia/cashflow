"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useDialogA11y } from "@/lib/use-dialog-a11y";
import { cn } from "@/lib/utils";

const SIZE = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
} as const;

/**
 * Dialog mit Overlay, Kopf (Symbol, Titel, Beschreibung, Schließen) und
 * Fußleiste. Fokusführung und Escape kommen aus useDialogA11y.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  icon,
  size = "md",
  closeDisabled = false,
  footer,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  /** Symbol links neben dem Titel, z. B. in einem farbigen Kästchen */
  icon?: ReactNode;
  size?: keyof typeof SIZE;
  /** Sperrt den Schließen-Button, z. B. während gespeichert wird */
  closeDisabled?: boolean;
  /** Aktionen unten rechts */
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const { dialogProps, titleId } = useDialogA11y({ open, onClose });
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        {...dialogProps}
        className={cn(
          "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl w-full shadow-2xl overflow-hidden p-6 space-y-4 animate-in zoom-in-95 duration-150",
          SIZE[size],
          className
        )}
      >
        <div className="flex items-start gap-3.5">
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
            className="inline-flex items-center justify-center min-w-11 min-h-11 -m-2.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition rounded-lg"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {children}

        {footer && <div className="flex items-center justify-end gap-2 pt-2">{footer}</div>}
      </div>
    </div>
  );
}
