# Changelog

Alle wichtigen Änderungen an Cashflow. Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionen folgen [Semantic Versioning](https://semver.org/lang/de/).

Die Versionen 0.0.1 bis 1.0.0 fassen die Entwicklung bis zum ersten veröffentlichten Stand in Stufen zusammen und haben deshalb kein Datum. Ab 1.1.0 wird je Release geführt.

## [Unreleased]

## [1.9.1] – 2026-12-05

Wartungsversion: Gotify-Benachrichtigungen für gemergte Pull Requests funktionieren wieder, Recharts ist entfernt und minimatch aktualisiert. Keine Datenbank-Migration.

### Security
- Abhängigkeiten: `minimatch` auf 11.0.10 aktualisiert (Lücke mit niedriger Stufe im gemeinsamen Matcher-Cache). Das Paket wird nur beim Build genutzt.

### Removed
- Abhängigkeit `recharts` entfernt. Seit dem neuen Dashboard (1.8.0) nutzt keine Ansicht mehr die Bibliothek, und Version 2 wird nicht mehr gepflegt. Dependabot schließt Recharts nicht mehr aus.

### Fixed
- Benachrichtigungen: Gemergte Pull Requests werden über den Push auf `main` gemeldet statt über `pull_request_target`, das GitHub in öffentlichen Repositories inzwischen standardmäßig sperrt (ADR 0006).

## [1.9.0] – 2026-12-05

Sicherheits- und Fehlerkorrekturen aus einem Audit: strengere Prüfung von Eingaben, Importen und API-Anfragen, Docker-Image mit schreibgeschütztem Anwendungscode, korrekte Summen in Umsatzliste und CSV-Export, Service Worker ohne Seiten-Cache und Kontowechsel beim Bearbeiten von Buchungen. Keine Datenbank-Migration.

### Security
- Docker: Der Anwendungscode unter `/app` gehört `root` und ist für den Laufzeit-Benutzer `nextjs` nur lesbar; beschreibbar sind nur `/data` und der Next.js-Cache. Der Start setzt die Rechte für Daten- und Upload-Verzeichnis aus `DATABASE_PATH` und `UPLOADS_DIR`, ohne symbolischen Links zu folgen.
- API: Zustandsändernde Routen (Sicherung, Logo, Profilbild, Belege) prüfen die Herkunft der Anfrage und weisen fremde Seiten derselben Site (Subdomain, anderer Port) mit 403 ab.
- Logo-Upload nimmt nur noch Rasterbilder an (kein SVG), alte Logos werden gelöscht und Upload sowie Zurücksetzen im Audit-Log vermerkt.
- Belege, Profilbilder und CSV-Exporte werden mit `Content-Security-Policy: default-src 'none'; sandbox` ausgeliefert; ein ungültiges `?year=` beim CSV-Export ergibt 400.
- Anmeldung: Gesperrte Konten werden erst nach geprüftem Passwort abgewiesen, damit ein falsches Passwort nicht verrät, ob ein Konto existiert. Aktiv gesperrte Konten lassen sich nicht mehr durch viele Fehlversuche auf andere Adressen aus der Sperrliste verdrängen.
- Audit-Log: Die IP-Adresse folgt denselben Regeln wie das Rate-Limit (`IP_ADDRESS_HEADERS`, `TRUSTED_PROXIES`).
- Wiederherstellungscodes werden asynchron geprüft; bei unbekannter E-Mail läuft eine Prüfung zum Schein.
- Verschlüsselung: Bank-Tokens und Sicherungen verlangen vollständige GCM-Tags (16 Byte) und 12-Byte-IVs. Das State-Token der Bankanbindung wird zuerst auf seine Signatur geprüft.
- Sicherungen: Prüfung mit `trusted_schema = OFF`, Entpacken automatischer Sicherungen ist auf 512 MB begrenzt.
- Service Worker: Seiten und RSC-Daten angemeldeter Bereiche werden nicht mehr im Cache des Browsers abgelegt. Gecacht bleiben nur statische Dateien, Schriften, Icons und die Offline-Seite; Caches älterer Versionen mit Seiten und API-Antworten werden beim Update gelöscht. Offline gibt es die Offline-Seite und die Offline-Erfassung.
- HSTS gilt über HTTPS jetzt auch für Antworten unter `/api/*`.
- Server Actions: Buchungen, Fixkosten, Budgets und Vorlagen prüfen Beträge (ganze Cent, Obergrenze) und echte Kalenderdaten über die gemeinsamen Schemas. Belegpfade werden nur im Muster `<eigene Benutzer-ID>/<Name>.webp` angenommen.
- Import: CSV-, CAMT- und PDF-Dateien sind auf 5 MB und 10.000 Zeilen begrenzt. Beim Import angelegte Kategorien haben höchstens 50 Zeichen, je Import entstehen höchstens 50 neue. Ungültige numerische Entitäten in CAMT-Dateien werden verworfen statt den Import abzubrechen.
- Push-Benachrichtigungen: höchstens 10 Geräte je Benutzer, beim elften wird das älteste ersetzt.

### Changed
- Buchungen bearbeiten: Das Konto einer manuellen Buchung lässt sich ändern; der Saldo wird beim alten Konto zurückgenommen und beim neuen gebucht. Buchungen aus dem Bank-Abruf bleiben an ihr Konto gebunden.
- Import: Datumsangaben im Format `JJJJ/MM/TT` werden erkannt. Zeilen mit ungültigem Datum werden übersprungen und in der Meldung gezählt, statt das heutige Datum zu erhalten. Die Duplikatprüfung lädt vorhandene Buchungen einmal je Import statt einer Abfrage je Zeile.
- Automatische Sicherung: komprimiert und verschlüsselt per Stream, ohne die ganze Datenbank in den Speicher zu laden. Das Dateiformat bleibt gleich, ältere Sicherungen bleiben lesbar.
- Sammel-Löschen von Buchungen läuft in einer Datenbank-Transaktion mit einer Saldo-Korrektur je Konto.
- `requireUser` prüft die Standardkategorien je Benutzer nur noch einmal pro Prozess.
- Docker: Der Start setzt die Rechte von Daten- und Upload-Verzeichnis nur noch rekursiv, wenn sie nicht schon `1001:1001` gehören.
- CI: Docker-Smoke-Test läuft parallel zu den Tests und nutzt den Build-Cache des Releases (in Pull Requests nur lesend). Playwright-Browser werden je Version zwischengespeichert.

### Fixed
- Umsatzliste: Summen rechnen wie Dashboard und Jahresbericht. Umbuchungen zählen nicht mehr als Einnahme oder variable Ausgabe, Erstattungen mindern die Ausgaben, und der Kategorie-Filter berücksichtigt Teilposten aufgeteilter Buchungen.
- CSV-Export: Aufgeteilte Buchungen erscheinen mit ihren Teilposten, Umbuchungen mit der Kostenart „Umbuchung“. Die Kategorie-Auswertung enthält Teilposten und Erstattungen.
- Kategorien, die nur in Fixkosten oder Teilposten verwendet werden, werden beim Löschen archiviert statt mit einem Fehler abzubrechen.
- Bankanbindung: Lässt sich ein Konto bei mehreren Konten einer Verbindung nicht eindeutig zuordnen, bricht der Abruf mit einem Hinweis ab, statt die Umsätze dem ersten Konto zuzuordnen. Fehler der Bank-API erscheinen nicht mehr im Rohtext.
- Release: `:latest` wird nur noch für Versions-Tags ohne Vorabversion gesetzt; laufende Releases werden nicht mehr abgebrochen.
- Release: `:latest` erhält nur die höchste Version. Ein Patch für eine ältere Reihe überschreibt es nicht mehr.
- Anmeldung: Nach einer Sperre zeigt die Anmeldeseite „Dieses Konto ist gesperrt.“
- Admin: Beim Löschen eines Benutzers wird auch sein Profilbild gelöscht. Das Zurücksetzen der App-Einstellungen steht im Audit-Log.
- Systemstatus: Standardpfad der Datenbank ist `./data/app.db` wie im Rest der App.
- `scripts/backup.sh` funktioniert mit Pfaden mit Leer- und Sonderzeichen (Sicherung per `VACUUM INTO`).
- Bankanbindung: `lastSyncError` enthält die bereinigte Meldung statt des Rohtexts der Bank-API; Sync-Fehler werden nur noch einmal protokolliert.

## [1.8.0] – 2026-11-30

Neue, ruhigere Optik „Kompakt“ (ADR 0005) mit einheitlichen Panels, gestraffter Navigation, festem Dashboard, neuer Aufteilung von Sparzielen und Berichten sowie kürzeren Texten. Keine Datenbank-Migration.

### Changed
- Navigation (ADR 0005): Auf dem Handy enthält die untere Leiste Übersicht, Umsätze (mit Zahl der offenen Prüfungen), „+“ („Buchung erfassen“), Konten und „Mehr“. Kategorien, Fixkosten, Berichte, Werkzeuge und Einstellungen liegen unter „Mehr“. Der schwebende „+“-Knopf entfällt. Am Desktop steht die Navigation in einer Seitenleiste mit „Buchung erfassen“ oben.
- Dashboard (ADR 0005): feste Anordnung mit Kennzahlen (Verfügbar bis Monatsende, Einnahmen, Fixkosten, Ausgaben), „Zu erledigen“ (offene Prüfungen, bald kündbare Verträge), Budgets, letzten Buchungen und Konten. Es lässt sich nicht mehr anpassen. Der 12-Monats-Verlauf, die Ausgaben nach Kategorie und die Prognose stehen unter Berichte, die Sparziele unter Konten.
- Übrige Seiten (ADR 0005): Umsätze (Tabelle am Desktop), Konten (mit Sparzielen), Kategorien und Fixkosten, Berichte (4er-KPI-Leiste und Prognose), Werkzeuge, Einstellungen und Admin nutzen einheitliche Panels ohne Deko-Symbole vor Überschriften.
- Texte (`docs/schreibstil.md`): Überschriften ohne „&“, Klammerzusätze oder Doppelpunkte; Meldungen enden einheitlich mit Punkt statt Ausrufezeichen.
- Barrierefreiheit: Einladungs-E-Mail-Feld im Admin-Bereich hat ein `aria-label` für Screenreader.

## [1.7.0] – 2026-11-30

Einheitliche Oberfläche aus eigenen Bausteinen (Knöpfe, Felder, Dialoge, Tabs, Menüs), die Akzentfarbe aus dem Admin-Bereich gilt jetzt überall, klarere Begriffe und eine Sicherheitskorrektur im Admin-Bereich. Keine Datenbank-Migration.

### Security
- Admin-Bereich: Nach „Benutzer anlegen“ war der Admin als der neu angelegte Benutzer angemeldet und verlor seine eigene Sitzung (#125). Wer früher auf diesem Weg Benutzer angelegt hat, sollte nach dem Update prüfen, unter welchem Konto er angemeldet ist, und sich gegebenenfalls ab- und wieder anmelden. Die Passwortlänge wird beim Anlegen jetzt auch nach oben begrenzt.

### Added
- Menü „⋯“ für seltene Aktionen, zuerst in den Kontozeilen der Banking-Seite: Bearbeiten, Kassensturz bzw. automatischer Abruf an/aus und Löschen; sichtbar bleiben nur Saldo, „Ausgleichen“ bzw. „Abrufen“ (#95).
- Duplikat-Prüfung: Jede manuell erfasste Buchung einer Gruppe lässt sich nach Rückfrage einzeln löschen; Bankumsätze sind als nicht löschbar markiert (#99).
- Links mit `?tab=` öffnen den richtigen Tab der Kategorien-Seite, `?import=1` öffnet den Import in den Umsätzen (#97).

### Changed
- Oberfläche (ADR 0004): Alle Dialoge, Aktionsknöpfe und Formularfelder nutzen gemeinsame Bausteine. Dialoge haben feste Kopf- und Fußzeilen mit scrollbarem Inhalt, Enter sendet Formulare ab, während des Speicherns lassen sie sich nicht schließen. Die Schnellerfassung öffnet sich auf dem Handy von unten. Tabs lassen sich mit den Pfeiltasten bedienen.
- Akzentfarbe: Knöpfe, Links, Schalter, Hinweisleisten, Fokusrahmen und die Textmarkierung folgen überall der im Admin-Bereich gewählten Akzentfarbe. Bisher waren einige Stellen fest blau (z. B. Hinweistexte, Textmarkierung) und „Speichern“ beim Budget einer Kategorie schwarz. Mit der Standardfarbe Blau ändert sich kaum etwas.
- Import von Kontoauszügen und Auto-Regeln gibt es nur noch an einer Stelle: unter Umsätze bzw. im Tab „Auto-Regeln“ der Kategorien. Die Werkzeuge verlinken dorthin (#101).
- Begriffe: einheitliche Namen für Seiten und Widgets („Konten“, „Übersicht“, „Letzte Buchungen“ …), Fachbegriffe wie „PSD2“ oder „Sinking Funds“ durch „Bankanbindung“ bzw. „Rücklagen“ ersetzt, Banknamen aus allgemeinen Beispielen entfernt (#84, #85).
- Fehlermeldungen bei Anmeldung, Zwei-Faktor-Authentifizierung und Passkeys erscheinen auf Deutsch (#93).
- Barrierefreiheit: Felder ohne sichtbare Beschriftung (Zwei-Faktor-Code, Passkey-Name, Passwortabfragen) haben jetzt eine Beschriftung für Screenreader.

### Fixed
- Der „+“-Button verdeckte auf dem Handy die untere Leiste, der Umschalter Umsätze/Fixkosten sprang zwischen den Seiten (#83).
- Anmeldung und Registrierung: Absenden vor dem vollständigen Laden der Seite ging ohne Meldung verloren; die Knöpfe sind jetzt bis dahin gesperrt (#91).
- Duplikat-Prüfung: Gefundene Duplikate wurden gemeldet, aber nicht angezeigt (#99); im Text stand ein LaTeX-Rest (#102).
- Schnellerfassung: Escape schloss den Dialog, ohne ein frisch hochgeladenes Belegfoto zu löschen.

## [1.6.0] – 2026-11-29

Budget-Übertrag in den Folgemonat, Prognose über mehrere Monate, Umstieg auf Next.js 16 und Fehlerbehebungen rund um Suche und PWA-Update. Enthält die Datenbank-Migration 14: vor dem Update eine Sicherung anlegen.

### Added
- Prognose über mehrere Monate unter Berichte: Kontostand der nächsten 3, 6 oder 12 Monate aus den Terminen der Fixkosten und Fixeinnahmen und den üblichen Ausgaben (Durchschnitt der letzten 90 Tage), mit Hinweis auf den ersten Monat im Minus. Der erste Monat entspricht der Prognose bis Monatsende im Dashboard, das dorthin verlinkt.
- Budget-Übertrag: Je Monatsbudget lässt sich einschalten, dass der Rest des Vormonats dazukommt bzw. eine Überziehung abgezogen wird (nur aus dem Vormonat, nie unter 0). Dashboard, Tagesbudget und die Hinweise bei 80 %/100 % rechnen mit dem verfügbaren Budget; das Dashboard zeigt den Übertrag an. Enthält Migration 14 (neue Spalte).

### Changed
- Next.js 16 statt 15.5 (siehe `docs/adr/0003-next-16.md`). Der Produktionsbuild läuft weiter mit Webpack (`next build --webpack`), weil Serwist den Service Worker über ein Webpack-Plugin erzeugt; `next dev` nutzt Turbopack. Die Middleware für die Content-Security-Policy heißt nach der neuen Konvention `src/proxy.ts` und läuft in der Node-Runtime.
- Abhängigkeiten: Der Override für PostCSS in Next.js entfällt; Next.js 16 bringt selbst PostCSS 8.5.23 ohne bekannte Schwachstellen mit.

### Fixed
- Umsatzliste: Die Suche wurde etwa jedes dritte Mal nicht übernommen, die Liste blieb ungefiltert (#76). Ursache war ein Fehler im Router von Next.js 15.5 (vercel/next.js#98305), der mit Next.js 16 entfällt.
- Erster Besuch: Die App lädt die Seite nicht mehr neu, sobald sich der Service Worker einrichtet; bis dahin gemachte Eingaben bleiben erhalten (#75). Nach „Aktualisieren“ auf eine neue Version wird weiterhin neu geladen.
- Update-Hinweis der App: Beim Entfernen des Hinweises bleiben keine Listener mehr zurück. Vorher sammelten sie sich bei erneutem Einbinden an und lösten bei der Rückkehr in die App doppelte Update-Prüfungen aus (#79). Fehlgeschlagene Update-Prüfungen erscheinen jetzt als Warnung in der Browser-Konsole.
- Umsatzliste: Eine Suche, die getippt wird, bevor die Seite vollständig geladen ist, wird jetzt ausgeführt. Vorher blieb der Text im Feld stehen oder wurde geleert, ohne dass gesucht wurde.

## [1.5.0] – 2026-11-29

Kündigungsfristen für Abos und Verträge mit Erinnerung, gespeicherte Ansichten in der Umsatzliste, Gotify-Benachrichtigungen für das Repository. Enthält die Datenbank-Migrationen 12 und 13: vor dem Update eine Sicherung anlegen.

### Added
- Gespeicherte Ansichten in der Umsatzliste: Filter (Monat, Suche, Kategorie, Kostenart, Konto) lassen sich unter einem Namen speichern und mit einem Klick öffnen, höchstens 20 je Benutzer. Ist der aktuelle Monat gewählt, zeigt die Ansicht auch später den jeweils aktuellen Monat. Enthält Migration 13 (neue Tabelle).
- Kündigungsfristen für Fixkosten: optional Laufzeitende, Kündigungsfrist (Tage, Wochen, Monate) und automatische Verlängerung. Die App zeigt „kündbar bis … zum …“ an den Fixkosten, einen Kasten „Bald kündbar“ auf dem Dashboard und schickt 30 Tage vor dem letzten Kündigungstag eine Push-Erinnerung. Enthält Migration 12 (neue, leere Spalten): vor dem Update eine Sicherung anlegen.
- Gotify-Benachrichtigungen für Releases, CI, Dependabot, gemergte Pull Requests und Issues von Mitwirkenden (`.github/workflows/notify.yml`, Einrichtung in `docs/deployment.md`).

## [1.4.0] – 2026-11-28

Umsatzliste mit Suche, Filtern und Summen auf dem Server und seitenweisem Nachladen, Filter in der Adresse; Rückfragen im App-Dialog statt Browser-Fenster; durchgängige Barrierefreiheit für Dialoge, Formulare und Buttons. Keine neue Datenbank-Migration.

### Changed
- E2E-Tests melden sich einmal an und nutzen die gespeicherte Sitzung (Playwright `storageState`), statt sich je Test neu anzumelden. Vorher griff ab dem sechsten Login pro Minute das Rate-Limit, und Wiederholungen scheiterten an der Anmeldung.
- Umsatzliste: Suche, Filter, Summen und Anzahl berechnet der Server; die Liste lädt 100 Buchungen und weitere mit „Weitere Buchungen laden“, auch bei „Alle Monate“. Die Filter stehen in der Adresse (`?q=`, `category`, `costType`, `bankAccountId`) und lassen sich so teilen und mit Zurück wiederherstellen. „Alle auswählen“ erfasst alle Treffer (höchstens 5.000). Die Suche unterscheidet auch bei Umlauten nicht zwischen Groß- und Kleinschreibung. „Alle anzeigen“ entfällt.

### Fixed
- Barrierefreiheit: Alle Schließen-Buttons (X) haben einen Namen für Screenreader und eine Trefferfläche von 44 × 44 px, ohne dass sich das Layout verschiebt. Bearbeiten, Löschen und die Symbolauswahl bei Kategorien und Vorlagen sind benannt; Anmelde- und Registrierungsbutton nennen beim Laden, was passiert. Ein Test prüft Buttons nur mit Symbol in allen Komponenten.
- Barrierefreiheit: Alle Formular-Labels sind mit ihrem Feld verknüpft (ein Klick auf das Label wählt das Feld, Screenreader lesen den Namen vor). Auswahlgruppen wie Farbe, Symbol, Kontotyp oder Kategorie-Kacheln sind als Gruppe mit Überschrift ausgezeichnet. Ein Test prüft das für alle Komponenten.
- Rückfragen vor dem Löschen oder Zurücksetzen (Passkey, Profilbild, Sicherung wiederherstellen, Sparziel, Abmelden mit offenen Offline-Buchungen, Admin-Bereich, Belegfoto) erscheinen im App-Dialog statt im Browser-Fenster `confirm()`: einheitlich gestaltet, mit Fokus und Escape, gefährliche Aktionen rot markiert.
- Barrierefreiheit: Alle Dialoge (u. a. Sparziele, Bank verbinden, Regeln, Dashboard-Anpassung, Befehlsleiste) sind für Screenreader als Dialog ausgezeichnet, halten den Fokus, schließen mit Escape und geben den Fokus beim Schließen an das auslösende Element zurück.

## [1.3.1] – 2026-11-28

Fehlerbehebungen für Offline-Erfassung und Umsatzliste, Widerruf der Bank-Zustimmung beim Trennen und schnellere Abfragen. Keine neue Datenbank-Migration.

### Changed
- CI: Fehlerprotokolle der E2E-Tests (`test-results/`) werden 7 Tage als Artefakt aufbewahrt, auch wenn ein Test erst bei der Wiederholung bestanden hat.
- Die Umsatzliste lädt nur noch die Buchungen des gewählten Monats statt der ganzen Historie; der Monat steht in der Adresse (`?month=2026-11`, `?month=all` für alle Monate). Die Offline-Ansicht speichert weiterhin die neuesten Buchungen.
- Monats- und Jahresabfragen (Monatsabschluss, Budget-Hinweise, Jahresbericht, CSV-Export nach Jahr) filtern über einen Datumsbereich statt über `substr(date, …)` und können dadurch den Index auf Benutzer und Datum nutzen.
- Die Duplikatsuche vergleicht nur noch Buchungen mit gleichem Betrag und Typ innerhalb des 3-Tage-Fensters statt jede mit jeder. Bei 50.000 Buchungen sinkt die Laufzeit von rund 8,8 s auf rund 0,1 s, das Ergebnis bleibt gleich.
- Ungenutzten Code entfernt: die Komponenten `InviteManager` und `CsvManager`, das Tortendiagramm `CategoryDonutChart`, die Funktion `parsePdfStatement`, ungenutzte Berechnungen im Dashboard und den veralteten Ordner `drizzle/` (Stand 1.1.0; das Schema wird über `src/lib/db/migrations.ts` gepflegt).

### Security
- Beim Trennen einer Bank beendet die App die Session bei Enable Banking und damit, soweit die Bank das unterstützt, auch die Zustimmung zum Kontozugriff. Vorher lief sie bis zu 90 Tage weiter. Ist Enable Banking nicht erreichbar, wird trotzdem getrennt und auf das Ablaufdatum der Freigabe hingewiesen.

### Fixed
- Bank trennen: Entkoppeln der Buchungen, Löschen der Konten und der Bankverbindung laufen in einer Datenbanktransaktion. Scheitert ein Schritt, bleibt alles unverändert, statt halb gelöschte Konten zu hinterlassen.
- Umsatzliste: Eine gelöschte Buchung verschwindet sofort und kommt bei „Rückgängig“ sofort zurück. Vorher blieb die Zeile stehen, bis sich ein Filter änderte oder die Seite neu lud.
- `npm run db:push` entfernt: Es hätte die Datenbank am Migrationsprotokoll vorbei an `schema.ts` angeglichen und dabei die Tabelle `schema_migrations` sowie zwei Indizes gelöscht. Schemaänderungen laufen nur über `src/lib/db/migrations.ts`. Das Schema deklariert jetzt alle Indizes, ein Test prüft Schema und Migrationen auf Übereinstimmung.
- Offline-Erfassung: Jede neue Buchung bekommt ihre Kennung vor dem ersten Senden. Ging die Antwort des Servers verloren, landete die schon gespeicherte Buchung vorher mit neuer Kennung in der Offline-Warteschlange und wurde beim Übertragen doppelt angelegt.
- Vom Server abgelehnte Offline-Buchungen (z. B. weil die Kategorie gelöscht wurde) werden nicht mehr gelöscht. Sie bleiben auf dem Gerät, die Statusleiste zeigt sie mit Grund und bietet „Erneut senden“ und „Verwerfen“.
- Das Design (Hell/Dunkel) aus der Befehlsleiste bleibt nach dem Neuladen erhalten; vorher wurde es unter einem falschen Schlüssel gespeichert. Der Theme-Knopf zeigt danach das passende Symbol.
- Die installierte App ist nicht mehr auf Hochformat festgelegt und lässt sich auf Tablets auch quer nutzen.
- Seiten im angemeldeten Bereich zeigen beim Laden eine Ladeanzeige und bei einem Serverfehler eine eigene Fehlerseite mit „Erneut versuchen“ statt der Standardseite von Next.js; interne Fehlerdetails werden dabei nicht angezeigt.

## [1.3.0] – 2026-11-28

Kartenausgleich für manuelle Kreditkarten, Sicherheits-Härtung und Rechenfehler behoben. Enthält die Datenbank-Migrationen 10 und 11: vor dem Update eine Sicherung anlegen.

### Added
- Kartenausgleich: Eine manuelle Kreditkarte lässt sich mit dem Konto verknüpfen, von dem ihr Ausgleich abgebucht wird. Abbuchungen mit dem Erkennungsbegriff werden als Umbuchung markiert, und der Kartensaldo steigt automatisch. Die spätere Zahlung im Kartenauszug wird nicht doppelt gebucht (siehe `docs/banking.md`).

### Changed
- Hinweise (Toasts) bleiben 6 statt 4 Sekunden sichtbar.
- `lucide-react` auf 1.x aktualisiert.
- GitHub Actions aktualisiert (checkout 7, setup-node 7, Docker-Actions für Buildx, Login, Metadaten und Build).
- Dependabot fasst Action-Updates in einer PR zusammen und schlägt keine Hauptversionen mehr vor, die eine eigene Migration brauchen (Node.js, Next.js, TypeScript, Recharts).

### Security
- Gesperrte Benutzer erhalten über keinen Anmeldeweg mehr eine Sitzung, auch nicht per Passkey; sie sehen dabei den Hinweis auf die Sperre, der Versuch landet im Sicherheitsprotokoll. API-Routen (Belege, Profilbild, CSV-Export, Bank-Sync) behandeln gesperrte Benutzer als nicht angemeldet.
- Der Import (CSV, CAMT, PDF) bucht nur noch auf eigene Konten; eine fremde Konto-ID wird abgelehnt.
- Die Anlage von Import-Konten ist keine Server Action mehr und wertet `%` und `_` im Banknamen nicht als Platzhalter. Ein TF-Bank-Import ordnet sich nur noch Konten mit „TF Bank“ im Namen zu, nicht jedem Konto mit „tf“.
- Kategorien aus dem Client werden auf Eigentum geprüft: Massen-Update, Split-Buchungen, Regeln, Vorlagen, Fixkosten, Budgets und Elternkategorien nehmen keine fremden Kategorien mehr an. Split- und Regel-Listen zeigen keine fremden Kategorienamen.
- Eine Elternkategorie, die einen Kreis in der Hierarchie erzeugen würde (A → B → A), wird abgelehnt.
- Server Actions für Konten, Umbuchungen, Saldo-Abgleich, Sparziele, Massenaktionen und Fixkosten prüfen ihre Eingaben mit zod: Beträge nur als ganze Cent mit Obergrenze, nur echte Kalenderdaten, bekannte Kontoarten und Intervalle, begrenzte Textlängen. Vorher ließ sich z. B. ein String als Betrag übergeben, der per String-Verkettung im Saldo landete.
- Regeln für Server Actions festgehalten in `docs/adr/0001-server-action-vertrag.md`.
- `IP_ADDRESS_HEADERS=` (gesetzt, aber leer) vertraut wie dokumentiert keinem Header mehr. Vorher galt dann still der Standard `x-forwarded-for`, und über einen gefälschten Header ließ sich das Rate-Limit umgehen.
- Das Rate-Limit für Passwort-Reset und Wiederherstellungscodes ermittelt die Client-IP nach denselben Regeln wie die Anmeldung (`IP_ADDRESS_HEADERS`, `TRUSTED_PROXIES`) statt jedem `X-Forwarded-For`-Header zu glauben.
- Zwischengespeicherte Finanzdaten (Seiten-Cache des Service Workers, letzte Buchungen) werden auch auf der Anmeldeseite entfernt, also nach Ablauf der Sitzung. Meldet sich ein anderer Benutzer am selben Gerät an, werden alle lokalen Daten einschließlich der Offline-Queue verworfen, bevor etwas übertragen wird.
- Uploads (Belege, Profilbild, Logo) werden anhand der angekündigten Größe abgelehnt, bevor sie in den Speicher gelesen werden. Belegfotos haben ein Kontingent je Benutzer (`RECEIPTS_QUOTA_MB`, Standard 500 MB).
- Fehlermeldungen an die Oberfläche enthalten keine internen Details mehr (SQLite, Bildverarbeitung, Antworten der Bank-API). Durchgereicht werden nur bewusst für Nutzer formulierte Meldungen; alles andere landet im Server-Log. Weiterleitungen auf die Anmeldeseite gehen in Actions nicht mehr als Fehlermeldung „NEXT_REDIRECT“ verloren.
- `?bank_error=` enthält nur noch feste Codes. Vorher stand dort der Fehlertext der Bank-API, und über einen präparierten Link ließ sich ein beliebiger Text als Meldung der App anzeigen.
- CSV-Export: Formeln werden auch nach führenden Leerzeichen entschärft, Zeilenumbrüche vereinheitlicht und Steuerzeichen entfernt.
- Umbuchungen buchen bei wiederholter Anfrage nicht doppelt; „Buchen“/„Einbuchen“ bei Fixkosten ist gegen Doppelklick geschützt.
- Neue Wiederherstellungscodes erfordern bei Konten ohne Passwort (nur Passkey) eine frische Anmeldung (höchstens 10 Minuten alt).
- Profilbilder werden nur dem eigenen Benutzer und Admins ausgeliefert.
- Der Download einer Sicherung legt die Kopie in einem nur für den Prozess lesbaren Verzeichnis an, entfernt sie in jedem Fall und wird nicht zwischengespeichert (`Cache-Control: no-store`).
- Das öffentliche App-Icon wird zwischengespeichert statt bei jedem Abruf neu gerendert.

### Fixed
- „1.500“ wird als 1.500 € gelesen statt als 1,50 € (Tausenderpunkt ohne Komma). Auch „1,234.56“ (englisches Format) wird erkannt.
- CSV-Import ohne Typ-Spalte: Nutzt die Datei Vorzeichen, sind Beträge ohne Minus Einnahmen. Vorher wurde z. B. ein Gehalt „+2.500,00“ als Ausgabe gebucht und der Kontostand falsch verändert.
- Fixkosten am 29., 30. oder 31. überspringen keine kurzen Monate mehr (31.01. → 28.02. → 31.03. statt 31.01. → 31.03.). Betroffen waren automatisches Buchen, Prognose und Fixkosten-Kalender.
- „Jetzt buchen“ verknüpft die Buchung mit den Fixkosten und schiebt die nächste Fälligkeit weiter; vorher buchte das automatische Buchen am Fälligkeitstag ein zweites Mal. Ein zweiter Klick am selben Tag wird abgelehnt.
- Fixkosten aus einer bestehenden Buchung starten mit dem nächsten Termin nach dieser Buchung statt heute (vorher doppelte Buchung bei automatischem Buchen).
- Tagesbudget und Prognose zählen Fixkosten, die die Bank schon vor dem Fälligkeitstag abgebucht hat, nicht mehr zusätzlich als anstehend.
- Wöchentliche Fixkosten: Die Zahlung der Vorwoche gilt nicht mehr als Zahlung der aktuellen Woche (Abgleichfenster ±3 statt ±10 Tage).
- Manuell geführte Fixkosten mit altem Fälligkeitsdatum verschwinden nicht mehr nach 60 Terminen aus Prognose und Kalender; der Kalender beachtet das Enddatum.
- Datumsangaben richten sich nach der lokalen Zeitzone statt nach UTC. Vorher bekamen z. B. Umbuchungen und Saldo-Abgleiche kurz nach Mitternacht das Datum des Vortags, „Heute/Gestern“ in der Umsatzliste stimmte bis 1 bzw. 2 Uhr nicht, und der Budget-Hinweis am Monatsersten prüfte noch den Vormonat.
- Das Docker-Image setzt `TZ=Europe/Berlin`; über `.env` änderbar.
- Von der Bank übernommene Buchungen lassen sich nicht mehr löschen. Vorher änderte das Löschen den Kontostand, und der nächste Abruf importierte die Buchung erneut. Massenlöschen überspringt sie und meldet die Anzahl.
- Der Betrag einer aufgeteilten Buchung lässt sich nicht mehr ändern, ohne die Aufteilung aufzuheben; vorher passten die Teilbeträge nicht mehr zur Summe.
- Von Hand geänderte Kategorien und Kostenarten bleiben erhalten. Vorher setzte die Umbuchungs-Erkennung nach jedem Bank-Abruf und Import gepaarte Buchungen wieder auf „Umbuchung“ und löste dabei die Verknüpfung mit Fixkosten; „Regeln anwenden“ mit Überschreiben ersetzte ebenfalls manuelle Kategorien und meldet jetzt, wie viele Buchungen es übersprungen hat. Buchungen mit Fixkosten-Verknüpfung werden nicht mehr als Umbuchung gepaart. Gilt für Änderungen ab diesem Update; frühere Korrekturen sind nicht erkennbar (Migration 11).
- Bank-Sync: Ohne passende Kategorie scheitert der Abruf nicht mehr an einer erfundenen Kategorie-ID. Kurze Suchwörter für die Kategorie-Vorschläge treffen nur ganze Wörter („Gastro“ landet nicht mehr unter Wohnen).

## [1.2.1] – 2026-11-26

Bank nach einem Schlüsselwechsel wieder verbinden.

### Fixed
- Scheitert der Abruf einer Bank (z. B. weil das Token nach einem Schlüsselwechsel nicht mehr lesbar ist), zeigt die Bankkarte jetzt „Neu verbinden“. Vorher gab es dafür nur „Zustimmung erneuern“ kurz vor Ablauf, und „Trennen“ hätte die Konten gelöscht.
- Beim erneuten Verbinden bleiben selbst vergebene Kontonamen erhalten; alte Abruffehler und die Abruf-Pause werden zurückgesetzt.
- Die Fehlermeldung bei unbekanntem Token-Schlüssel nennt jetzt „Neu verbinden“ als Lösung.

## [1.2.0] – 2026-11-26

Sicherheit und Betrieb gehärtet, Dokumentation aufgeteilt.

### Security
- Beispiel- und Platzhalter-Secrets (z. B. mit `changeme`, `eintragen`, `example`) werden in Produktion abgewiesen. Das Beispiel in der Dokumentation enthielt vorher ein Secret, das die Prüfung bestand.
- Docker-Images werden nur noch für Versions-Tags gebaut und erst, nachdem die komplette CI grün ist. Vorher wurde jeder Push auf `main` ungeprüft als `latest` veröffentlicht.
- `/api/health` gibt im Fehlerfall keine internen Fehlermeldungen mehr aus.
- `localhost` ist in Produktion kein vertrauenswürdiger Ursprung mehr für die Auth-API; zusätzliche Hosts kommen aus `TRUSTED_HOSTS`.
- Neue Passwörter müssen mindestens 12 statt 8 Zeichen lang sein.
- Das Demo-Seed mit bekanntem Passwort verweigert den Start in Produktion.
- Abhängigkeiten: PostCSS in Next.js über einen Override auf 8.5 angehoben (bekannte Schwachstellen); `npm audit --omit=dev` läuft in der CI.
- GitHub Actions auf Commit-SHAs festgelegt, Docker-Basis-Image auf Version und Digest.

### Changed
- `docker-compose.yml`: Port standardmäßig nur an `127.0.0.1` gebunden (`BIND_ADDRESS`), alle Variablen aus `.env` werden durchgereicht, Image-Version über `CASHFLOW_VERSION`, Härtung mit `no-new-privileges` und reduzierten Linux-Fähigkeiten.
- Ohne `AUTH_SECRET` erzeugt der Container beim ersten Start ein Secret und speichert es in `/data/.auth-secret`.
- Dockerfile nutzt `npm ci`; neue `.dockerignore` hält `.env`, `data/` und `.git` aus dem Build-Kontext.
- `scripts/backup.sh` sichert auch das automatisch erzeugte Secret und weist darauf hin, dass die Sicherung unverschlüsselt ist.
- Unit-Tests laufen plattformunabhängig (`scripts/run-unit-tests.mjs`), `engines` und `.nvmrc` legen Node.js 22 fest.
- `better-auth` als `^1.7.27` passend zu `@better-auth/passkey`; `@types/qrcode` unter `devDependencies`.
- Das nicht funktionierende Skript `npm run lint` entfernt, dafür `npm run typecheck`.
- Dokumentation aufgeteilt in `docs/` (Installation, Konfiguration, Bankanbindung, Sicherung, Sicherheit) mit Hinweisen zum Aktualisieren; doppelte Abschnitte in der README entfernt.

### Added
- `SECURITY.md` mit Meldeweg für Schwachstellen.
- Dependabot für npm, GitHub Actions und Docker.

## [1.1.0] – 2026-11-25

Einfachere Bedienung, neue Auswertungen, Werkzeuge für Admins.

### Changed
- Löschen einer Buchung mit „Rückgängig“ (6 Sekunden) statt Bestätigungsdialog.
- Prüfliste: Wischen nach rechts bestätigt, nach links öffnet die Kategorie.
- Umsatz-Filter bleiben in der Sitzung erhalten, dazu „Filter zurücksetzen“.
- Erste-Schritte-Liste (Konto, erste Buchung, erstes Budget) auf dem Dashboard.
- Das Dashboard startet mit Verfügbar-Betrag, Konten, Budgets und letzten Buchungen; Weiteres über „Anpassen“.
- Leere Zustände mit direktem Button, Mindestschrift 12 px, größere Tippflächen im Kopfbereich.

### Added
- Fixkosten-Kalender mit Warnung, wenn der Kontostand für die anstehenden Fixkosten nicht reicht.
- Monatsabschluss: Rückblick auf den Vormonat in den ersten zehn Tagen des Monats.
- Sparziele zeigen „Im Plan“ oder „hinter dem Plan“.
- Export: zusätzlich Summen je Kategorie als CSV.
- Admin: Systemzustand: Version, Alter der letzten Sicherung, freier Speicher, Bankverbindungen mit letztem Abruf und Restlaufzeit der Zustimmung.
- Admin: Sicherungen lassen sich prüfen (Integritätsprüfung in einer temporären Datenbank, Eintrag im Sicherheitsprotokoll).
- Admin: Update-Hinweis auf neue Releases. Es werden keine Nutzerdaten gesendet; abschaltbar mit `UPDATE_CHECK=false`.
- Admin: Branding: Vorschau, freie Hex-Eingabe und Kontrastwarnung für die Akzentfarbe.
- Admin: Einladungen mit wählbarer Gültigkeit (1, 7 oder 30 Tage).
- Admin: Sicherheitsprotokoll mit Filter und Suche; Hinweis bei vielen Fehlversuchen innerhalb von 24 Stunden.

## 1.0.0 – Ruhigere Oberfläche

- Einheitlicher, zurückhaltender Stil: eine Akzentfarbe, Farbe nur mit Bedeutung (Grün für Einnahmen, Rot für Negatives), Beträge in Tabellenziffern, Listen mit Trennlinien statt Kachelstapeln.
- Dashboard mit der Kennzahl „Verfügbar bis Monatsende“; Konten, Budgets und Kategorien als Listen.
- Kopfbereich mit Textnavigation; Umsätze, Schnellerfassung, Prüfliste, Fixkosten, Banking, Kategorien, Einstellungen, Admin und Anmeldung im gleichen Stil.
- Die vom Admin gewählte Akzentfarbe gilt für Buttons, Fortschrittsbalken und Diagramme.
- Standard-Zahlungsart „Karte“ (Migration 9).

## 0.9.0 – Auswertung und Komfort

- Umsätze prüfen: neue Bank- und Importbuchungen landen in einer Prüfliste.
- Abo-Erkennung und Hinweis auf Preiserhöhungen bei Fixkosten.
- Prognose zum Monatsende und täglich gespeicherter Nettovermögensverlauf.
- Automatische Erkennung von Umbuchungen zwischen eigenen Konten.
- Import von CAMT.053-Kontoauszügen.
- Push-Benachrichtigungen (Budgets, ablaufender Bankzugriff, hohe Abbuchungen, offene Umsätze).
- Passwort vergessen ohne E-Mail: Wiederherstellungscodes, Einmal-Link vom Admin, Notfall-Befehl auf dem Server.
- Korrekturen an der Berechnungslogik: Umbuchungen neutral, Splits aufgelöst, Erstattungen mindern Ausgaben.

## 0.8.0 – Härtung

- Registrierung nur per Einladung; Einladungen werden atomar eingelöst.
- Content-Security-Policy mit Nonce, HSTS, Schutz vor Host-Header-Injection.
- Eigener Schlüssel für Bank-Tokens (HKDF, Schlüssel-ID, Rotation).
- Sicherheitsprotokoll mit 12 Monaten Aufbewahrung.
- Sichere Wiederherstellung: Prüfung der Datei, Einspielen beim nächsten Start.
- Sitzungen ohne Cookie-Cache, damit gesperrte Konten sofort abgewiesen werden.
- Automatische, optional verschlüsselte Sicherungen.

## 0.7.0 – Betrieb

- Docker-Image für amd64 und arm64 über GitHub Container Registry, Healthcheck `/api/health`.
- Versionierte Datenbankmigrationen mit Protokoll in `schema_migrations`.
- CI: Typprüfung, Unit-Tests, Playwright-Tests, Build und Container-Test.
- Sicherungsskript für Datenbank und Uploads.

## 0.6.0 – Konten und Sicherheit

- Passkeys (WebAuthn) und Zwei-Faktor-Anmeldung (TOTP) mit Wiederherstellungscodes.
- Admin-Bereich: Benutzer anlegen, Rollen, Sperren, Einladungslinks, Branding (Name, Akzentfarbe, Logo).
- Rate-Limit und Kontosperre gegen Brute-Force.
- Mehrere Geräte-Sitzungen einsehen und beenden.

## 0.5.0 – Auswertung und Kategorien

- Jahresbericht mit 12-Monats-Vergleich und CSV-Export.
- Split-Buchungen auf mehrere Kategorien.
- Haupt- und Unterkategorien.
- Regeln zur automatischen Kategorisierung, auch rückwirkend.
- Import von PDF-Kontoauszügen.

## 0.4.0 – Bankanbindung

- Abruf von Umsätzen über PSD2 (Enable Banking), nur lesend.
- Bank-Tokens verschlüsselt mit AES-256-GCM.
- Hintergrund-Sync mit Begrenzung auf 4 Abrufe pro Konto und Tag, Erkennung abgelaufener Zustimmungen.
- Sandbox-Modus mit Testkonten.

## 0.3.0 – Konten

- Manuelle Konten, Kreditkarten und Bargeld mit Salden.
- Umbuchungen zwischen Konten.
- CSV-Import und -Export.
- Sparziele.

## 0.2.0 – App-Funktionen

- Installierbare PWA mit Offline-Erfassung und Synchronisation im Hintergrund.
- Hell- und Dunkelmodus.
- Suche und Schnellaktionen mit Tastenkürzel (Strg/Cmd + K).
- Belegfotos mit Prüfung und Neukodierung beim Upload.

## 0.1.0 – Erfassung und Planung

- Schnellerfassung mit Vorlagen.
- Fixkosten und Einnahmen mit Intervall und automatischer Buchung.
- Monatsbudgets mit Warnung bei 80 % und 100 %.
- Dashboard mit Monatsbilanz und Diagrammen.

## 0.0.1 – Grundgerüst

- Next.js, TypeScript, SQLite mit Drizzle, Anmeldung mit Better Auth.
- Kategorien und manuell erfasste Buchungen.

[Unreleased]: https://github.com/MHabachia/cashflow/compare/v1.9.1...HEAD
[1.9.1]: https://github.com/MHabachia/cashflow/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/MHabachia/cashflow/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/MHabachia/cashflow/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/MHabachia/cashflow/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/MHabachia/cashflow/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/MHabachia/cashflow/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/MHabachia/cashflow/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/MHabachia/cashflow/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/MHabachia/cashflow/compare/v1.2.1...v1.3.0
[1.2.1]: https://github.com/MHabachia/cashflow/compare/v1.2.0...v1.2.1
[1.2.0]: https://github.com/MHabachia/cashflow/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/MHabachia/cashflow/releases/tag/v1.1.0
