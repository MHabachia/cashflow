"use server";

import crypto from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { savedFilters } from "@/lib/db/schema";
import { publicErrorMessage } from "@/lib/errors";
import { todayISO } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { parseListFilter } from "@/lib/transactions-list";
import { serializeListFilter } from "@/lib/transactions-filter-query";
import { firstIssueMessage, idSchema } from "@/lib/validation";

/** Höchstzahl gespeicherter Ansichten je Benutzer */
const MAX_SAVED_FILTERS = 20;

function safeRevalidate() {
  try {
    revalidatePath("/transactions");
  } catch {
    // außerhalb des Next.js-Kontexts (Unit-Tests)
  }
}

const saveSchema = z.object({
  name: z.string().trim().min(1, "Bitte einen Namen angeben.").max(40, "Der Name darf höchstens 40 Zeichen lang sein."),
  // Abfrage aus der Adresse; wird unten auf bekannte Filter reduziert
  query: z.string().max(1000),
});

/** Speichert die aktuellen Filter unter einem Namen; ein vorhandener Name wird überschrieben. */
export async function saveFilterAction(input: { name: string; query: string }) {
  try {
    const user = await requireUser();
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) return { success: false as const, error: firstIssueMessage(parsed.error) };

    const currentMonth = todayISO().slice(0, 7);
    const raw = Object.fromEntries(new URLSearchParams(parsed.data.query.replace(/^\?/, "")));
    const query = serializeListFilter(parseListFilter(raw, currentMonth), currentMonth);
    if (!query) return { success: false as const, error: "Ohne aktive Filter gibt es nichts zu speichern." };

    const name = parsed.data.name;
    const existing = db
      .select({ id: savedFilters.id })
      .from(savedFilters)
      .where(and(eq(savedFilters.userId, user.id), eq(savedFilters.name, name)))
      .get();
    if (existing) {
      db.update(savedFilters).set({ query }).where(eq(savedFilters.id, existing.id)).run();
    } else {
      const total = db.select({ value: count() }).from(savedFilters).where(eq(savedFilters.userId, user.id)).get()?.value ?? 0;
      if (total >= MAX_SAVED_FILTERS) {
        return { success: false as const, error: `Es lassen sich höchstens ${MAX_SAVED_FILTERS} Ansichten speichern.` };
      }
      db.insert(savedFilters).values({ id: crypto.randomUUID(), userId: user.id, name, query, createdAt: new Date() }).run();
    }
    safeRevalidate();
    return { success: true as const, query, replaced: Boolean(existing) };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: publicErrorMessage(err, "Die Ansicht konnte nicht gespeichert werden.", "saved-filter-actions"),
    };
  }
}

export async function deleteSavedFilterAction(id: string) {
  try {
    const user = await requireUser();
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) return { success: false as const, error: firstIssueMessage(parsed.error) };
    db.delete(savedFilters)
      .where(and(eq(savedFilters.id, parsed.data), eq(savedFilters.userId, user.id)))
      .run();
    safeRevalidate();
    return { success: true as const };
  } catch (err: unknown) {
    return {
      success: false as const,
      error: publicErrorMessage(err, "Die Ansicht konnte nicht gelöscht werden.", "saved-filter-actions"),
    };
  }
}
