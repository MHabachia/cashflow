"use client";

import { AlertTriangle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";

export function ConfirmModal({
  open,
  title = "Bestätigung erforderlich",
  message,
  confirmText = "Löschen",
  cancelText = "Abbrechen",
  variant = "danger",
  onConfirm,
  onCancel,
  loading = false,
}: {
  open: boolean;
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "primary";
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      description={message}
      size="sm"
      closeDisabled={loading}
      icon={
        <div
          className={cn(
            "w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs",
            variant === "danger"
              ? "bg-red-500/10 text-red-600 dark:text-red-400"
              : variant === "warning"
              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
              : "bg-brand/12 dark:bg-brand/18 text-brand dark:text-brand-light"
          )}
        >
          {variant === "danger" ? <Trash2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
        </div>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelText}
          </Button>
          <Button
            variant={variant === "danger" ? "danger" : "primary"}
            onClick={onConfirm}
            loading={loading}
            className="font-bold"
          >
            {confirmText}
          </Button>
        </>
      }
    />
  );
}
