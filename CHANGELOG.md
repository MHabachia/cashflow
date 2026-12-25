# Changelog

Alle wichtigen Änderungen an Cashflow. Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionen folgen [Semantic Versioning](https://semver.org/lang/de/).

## [Unreleased]

## [1.1.4] – 2026-12-25

Fehlerkorrekturen für verbundene Bankkonten. Mit Datenbank-Migration (15), sie läuft beim Start automatisch und ergänzt eine Spalte für die beständige Konto-Kennung. Vor dem Update eine Sicherung anlegen und danach jede Bank einmal abrufen, bevor du ihre Zustimmung erneuerst.

### Changed
- Neu verbundene Konten heißen wie das Produkt bei der Bank statt wie der Kontoinhaber. Vorhandene Namen bleiben.
- Konten ohne IBAN zeigen die letzten vier Stellen der Karten- oder Kontonummer, falls die Bank sie liefert.

### Fixed
- Verbundene Kreditkarten und Sparkonten erscheinen nicht mehr als Girokonto. Bei vorhandenen Konten gilt das, sobald du die Zustimmung erneuerst. Sparkonten zählen dann nicht mehr zum Startsaldo der Prognose, sie kann dadurch sinken. Das Nettovermögen bleibt gleich.
- Zwei Konten ohne IBAN bei derselben Bank, etwa Kreditkarten, teilen sich beim Verbinden nicht mehr einen Eintrag. Das gilt auch für Währungskonten mit gemeinsamer IBAN. Fehlt dir ein solches Konto, verbinde die Bank erneut.
- Hast du die Nummer eines verbundenen Kontos geändert, legt das Erneuern der Zustimmung es nicht mehr ein zweites Mal an, und deine Nummer bleibt erhalten.

## [1.1.3] – 2026-12-25

Fehlerkorrekturen für Bank-Abrufe, Duplikat-Suche und das Bearbeiten von Buchungen. Keine Datenbank-Migration. Vor dem Update eine Sicherung anlegen: Der nächste Abruf gibt vorhandenen Bankbuchungen neue Kennungen, die 1.1.2 nicht kennt.

### Fixed
- Beim Bearbeiten einer Buchung bleibt der Händler erhalten. Bisher ging er verloren, und Regeln für den Händler sowie die Abo-Erkennung stützten sich nur noch auf die Beschreibung.
- Bank-Abrufe legen Buchungen nicht mehr doppelt an, wenn Enable Banking neue Kennungen vergibt, auch nach dem Erneuern der Zustimmung. Vorhandene Buchungen bekommen beim nächsten Abruf eine beständige Kennung.
- Umsätze, für die eine Bank dieselbe Kennung mehrfach vergibt, werden nicht mehr übersprungen.
- Reservierte, geplante, abgebrochene und abgelehnte Umsätze werden nicht mehr als Buchung übernommen.
- Doppelte Bankbuchungen lassen sich in der Duplikat-Suche löschen, solange eine gleiche Buchung am Konto bleibt.

## [1.1.2] – 2026-12-25

Fehlerkorrekturen für Bankanbindung, Import, Sicherung und Hintergrundaufgaben. Keine Datenbank-Migration.

### Changed
- Abhängigkeiten aktualisiert: Next.js 16.5.2, unpdf 3.1.0 und lucide-react 1.93.0.

### Fixed
- Fixkosten: Ein Fehler bei einem Benutzer hält die automatischen Buchungen der übrigen nicht mehr auf und steht im Server-Log.
- Push-Meldungen, die kein Gerät erreichen, werden nach 15 Minuten erneut verschickt statt verworfen.
- Sicherungen über 10 MB lassen sich wieder über die App einspielen.
- Kontoauszüge zwischen 1 und 5 MB lassen sich importieren. Bei größeren Dateien nennt der Dialog die Grenze.
- Bank trennen und neu verbinden legt Buchungen nicht mehr doppelt an. Der Abruf hängt die vorhandenen Buchungen wieder an das Konto, Kategorie und Beleg bleiben erhalten.
- Buchungen einer getrennten Bank lassen sich löschen und einem anderen Konto zuordnen.

### Security
- Eine präparierte CAMT-Datei (XML) konnte die App für alle Benutzer blockieren. Dafür war eine Anmeldung nötig.

## [1.1.1] – 2026-12-15

### Changed
- Abhängigkeiten aktualisiert: Next.js 16.5.1, Better Auth 1.7.30 (mit Passkey), unpdf 3.0.0 und lucide-react 1.89.0.
- Docker-Image auf Node.js 22.24.0.

## [1.1.0] – 2026-12-06

Erste Version im neuen Repository: selbst gehostete Web-App (PWA) für Fixkosten, Einnahmen, Ausgaben und Konten, als Docker-Image für `linux/amd64` und `linux/arm64`. Bestehende Datenbanken werden beim Start ohne Zutun übernommen.

### Added

**Erfassen**
- Schnellerfassung mit Vorlagen, Datum-Schnellwahl und Kontoauswahl; Belegfotos per Kamera oder Upload.
- Split-Buchungen auf mehrere Kategorien, Haupt- und Unterkategorien.
- Offline erfassen (PWA); die Einträge werden bei der nächsten Verbindung übertragen.
- Import von CSV, CAMT.053 und PDF-Kontoauszügen.

**Konten und Banken**
- Bankanbindung über PSD2 (Enable Banking), nur lesend; Bank-Tokens verschlüsselt mit AES-256-GCM.
- Manuelle Konten, Kreditkarten und Bargeld mit Salden, Umbuchungen und Saldenabgleich.
- Erkennung von Umbuchungen zwischen eigenen Konten und Kartenausgleich für manuelle Kreditkarten.
- Prüfliste für neue Buchungen.

**Planung und Auswertung**
- Fixkosten und Einnahmen mit Intervall, Fixkosten-Kalender und Erkennung von Abos.
- Kündigungsfristen für Abos und Verträge mit Hinweis auf dem Dashboard und Push-Erinnerung.
- Monatsbudgets mit Warnung bei 80 % und 100 % und optionalem Übertrag; Sparziele mit Zeitplan.
- Umsatzliste mit Suche, Filtern und gespeicherten Ansichten.
- Dashboard mit Kennzahlen, 12-Monats-Verlauf, Prognose über 3, 6 oder 12 Monate, Jahresbericht und CSV-Export.
- Regeln, die Buchungen automatisch kategorisieren, auch rückwirkend.

**Konto und Betrieb**
- Passkeys, Zwei-Faktor-Anmeldung und Passwort-Wiederherstellung ohne E-Mail.
- Registrierung nur per Einladung; Admin-Bereich mit Benutzern, Branding, Systemzustand und Sicherheitsprotokoll.
- Automatische, optional verschlüsselte Sicherungen mit Prüffunktion und Wiederherstellung.
- Push-Benachrichtigungen, Hell- und Dunkelmodus, Suche mit Tastenkürzel (Strg/Cmd + K).
- Docker-Image mit schreibgeschütztem Anwendungscode, Healthcheck und Update-Hinweis über GitHub-Releases.

[Unreleased]: https://github.com/MHabachia/cashflow/compare/v1.1.4...HEAD
[1.1.4]: https://github.com/MHabachia/cashflow/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/MHabachia/cashflow/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/MHabachia/cashflow/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/MHabachia/cashflow/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/MHabachia/cashflow/releases/tag/v1.1.0
