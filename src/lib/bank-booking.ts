/**
 * Als Bankbuchung gilt, was aus dem Bank-Abruf stammt und noch an einem Konto
 * hängt. Nur dann liefert die Bank den Saldo und der nächste Abruf legte eine
 * gelöschte Buchung erneut an. Nach „Bank trennen“ bleibt die Bank-ID für das
 * Wiederverknüpfen stehen, die Buchung verhält sich aber wie eine manuelle.
 */
export function isBankBooking(tx: {
  bankTransactionId?: string | null;
  bankAccountId?: string | null;
}): boolean {
  return Boolean(tx.bankTransactionId && tx.bankAccountId);
}
