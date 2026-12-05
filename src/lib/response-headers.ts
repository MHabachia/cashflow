/**
 * Content-Security-Policy für Antworten, die Dateien ausliefern (Belege,
 * Profilbilder, CSV-Exporte). Öffnet jemand eine solche Antwort direkt im
 * Browser, darf sie weder Skripte ausführen noch Inhalte nachladen.
 */
export const FILE_RESPONSE_CSP = "default-src 'none'; sandbox";
