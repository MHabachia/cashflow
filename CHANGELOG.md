# Changelog

Alle wichtigen Änderungen an Cashflow. Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionen folgen [Semantic Versioning](https://semver.org/lang/de/).

## [Unreleased]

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

[Unreleased]: https://github.com/MHabachia/cashflow/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/MHabachia/cashflow/releases/tag/v1.1.0
