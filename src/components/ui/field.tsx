"use client";

import {
  createContext,
  useContext,
  useId,
  type AriaAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

/**
 * Formularfeld aus Label, Eingabe, Hinweis und Fehler.
 *
 * Field vergibt die ID und verknüpft Label, Hinweis und Fehler mit der
 * Eingabe (htmlFor, aria-describedby, aria-invalid). Input, Select und
 * Textarea lesen diese Werte aus dem Kontext.
 *
 *   <Field label="Name" error={nameError}>
 *     <Input value={name} onChange={…} />
 *   </Field>
 */

interface FieldContextValue {
  controlId: string;
  describedBy: string | undefined;
  invalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

export const CONTROL_CLASSES =
  "w-full px-3 py-2 text-sm rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 " +
  "focus:outline-none focus:ring-2 focus:ring-brand disabled:opacity-50 " +
  "aria-invalid:border-red-500 aria-invalid:focus:ring-red-500";

export function Field({
  label,
  hint,
  error,
  id,
  className,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** Fehlertext; solange gesetzt, gilt das Feld als ungültig */
  error?: string | null;
  /** Eigene ID der Eingabe, sonst automatisch */
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={controlId} className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400">
        {label}
      </label>
      <FieldContext.Provider value={{ controlId, describedBy, invalid: Boolean(error) }}>
        {children}
      </FieldContext.Provider>
      {hint && (
        <p id={hintId} className="text-xs text-zinc-500 dark:text-zinc-400">
          {hint}
        </p>
      )}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

/**
 * Fehlertext unter einem Feld. Für Felder mit eigenem Aufbau: ID über
 * aria-describedby mit der Eingabe verknüpfen und aria-invalid setzen.
 */
export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
      {children}
    </p>
  );
}

/** Attribute aus dem umgebenden Field; eigene Props haben Vorrang. */
function useFieldControl(props: { id?: string } & Pick<AriaAttributes, "aria-describedby" | "aria-invalid">) {
  const field = useContext(FieldContext);
  return {
    controlId: props.id ?? field?.controlId,
    describedBy: props["aria-describedby"] ?? field?.describedBy,
    invalid: props["aria-invalid"] ?? (field?.invalid || undefined),
  };
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const { controlId, describedBy, invalid } = useFieldControl(props);
  return (
    <input
      {...props}
      id={controlId}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      className={cn(CONTROL_CLASSES, className)}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  const { controlId, describedBy, invalid } = useFieldControl(props);
  return (
    <select
      {...props}
      id={controlId}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      className={cn(CONTROL_CLASSES, className)}
    />
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { controlId, describedBy, invalid } = useFieldControl(props);
  return (
    <textarea
      {...props}
      id={controlId}
      aria-describedby={describedBy}
      aria-invalid={invalid}
      className={cn(CONTROL_CLASSES, className)}
    />
  );
}
