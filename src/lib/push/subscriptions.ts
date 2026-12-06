import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import crypto from "node:crypto";

/** Höchstzahl der Geräte mit Push-Benachrichtigungen je Benutzer. */
export const MAX_PUSH_DEVICES = 10;

/**
 * Speichert ein Push-Abonnement (oder aktualisiert es) und hält die Zahl der
 * Geräte je Benutzer bei MAX_PUSH_DEVICES: Beim elften Gerät weicht das älteste.
 * Die `userId` muss aus einer geprüften Sitzung stammen.
 */
export function storePushSubscription(
  userId: string,
  subscription: { endpoint: string; p256dh: string; auth: string },
  userAgent: string | null,
  now: Date = new Date()
): void {
  const { endpoint, p256dh, auth } = subscription;
  db.transaction((tx) => {
    tx.insert(pushSubscriptions)
      .values({
        id: crypto.randomUUID(),
        userId,
        endpoint,
        p256dh,
        auth,
        userAgent,
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { userId, p256dh, auth, userAgent },
      })
      .run();

    const others = tx
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, userId), ne(pushSubscriptions.endpoint, endpoint)))
      .orderBy(desc(pushSubscriptions.createdAt), desc(pushSubscriptions.id))
      .all();
    const surplus = others.slice(MAX_PUSH_DEVICES - 1).map((row) => row.id);
    if (surplus.length > 0) {
      tx.delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.userId, userId), inArray(pushSubscriptions.id, surplus)))
        .run();
    }
  });
}
