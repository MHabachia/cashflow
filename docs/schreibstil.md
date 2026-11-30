# Schreibstil für Texte in der App

Gilt für alle Texte, die Nutzer sehen: Überschriften, Beschriftungen, Knöpfe, Meldungen, Hinweise und leere Zustände. Hintergrund: ADR 0005.

## Grundsätze

- **Sachlich und kurz.** Die App beschreibt, was ist oder was passiert ist. Sie wirbt nicht für sich.
- **Du-Form**, wie bisher („Lege ein Budget fest“).
- **Fachbegriffe nur, wenn Nutzer sie kennen.** „Bankanbindung“ statt „PSD2“, „Rücklagen“ statt „Sinking Funds“.

## Überschriften

- Kurz, meist ein bis drei Wörter: „Konten“, „Letzte Buchungen“, „Sicherung“.
- Kein „&“, keine Klammerzusätze („(2FA / TOTP)“, „(Optional)“), keine Doppelpunkte.
- Keine Werbewörter: „nahtlos“, „smart“, „intelligent“, „modern“, „1-Klick“.
- Satzanfang groß, sonst normale Rechtschreibung (keine Großschreibung jedes Wortes).

| Statt | Besser |
|---|---|
| PayPal & Girokonto nahtlos abgleichen | PayPal abgleichen |
| Datenbank-Sicherung & Export | Sicherung |
| Zwei-Faktor-Authentifizierung (2FA / TOTP) | Zwei-Faktor-Anmeldung |
| Dubletten-Prüfer & Bereinigung | Doppelte Buchungen |

## Erklärtexte

- Kein Erklärsatz unter einer Überschrift, wenn die Seite ohne ihn verständlich ist.
- Wichtige Hinweise (Sicherheit, Datenverlust, Folgen einer Aktion) bleiben, in einem Satz.
- Längere Erklärungen gehören in die Dokumentation oder hinter ein „?“.

## Knöpfe

- Mit Verb, was passiert: „Speichern“, „Buchung erfassen“, „Konto löschen“.
- Kein „Jetzt“, kein „!“, keine Symbole ohne Grund.

## Meldungen (Toasts)

- Ein kurzer Satz mit Punkt, ohne „!“: „Gespeichert.“, „Buchung gelöscht.“
- Fehler sagen, was nicht ging und was man tun kann: „Speichern fehlgeschlagen. Bitte erneut versuchen.“
- Kein „Erfolgreich“, wenn der Satz ohne es stimmt.

## Zahlen und Daten

- Beträge `1.234,56 €`, negative mit echtem Minus `−12,50 €`.
- Daten `TT.MM.JJJJ`, in Listen `TT.MM.`, Monate ausgeschrieben („November 2026“).
