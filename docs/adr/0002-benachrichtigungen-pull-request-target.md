# ADR 0002: Benachrichtigungen über `pull_request_target`

- Status: abgelöst durch [ADR 0006](0006-benachrichtigungen-push.md) (2026-12-05)
- Datum: 2026-11-28

## Kontext

`.github/workflows/notify.yml` meldet CI, Releases, Issues und gemergte Pull Requests an einen Gotify-Server (übernommen aus mhabachia/moodle-scraper). Dafür braucht der Workflow die Secrets `GOTIFY_URL` und `GOTIFY_TOKEN`. Bei `pull_request` aus Forks stehen Secrets nicht zur Verfügung. `pull_request_target` läuft dagegen immer mit der Workflow-Datei von `main` und mit Secrets, auch wenn der Pull Request aus einem Fork kommt. Titel, Texte und Zweignamen eines Pull Requests oder Issues kann jede Person mit GitHub-Konto frei wählen. Das Repository ist öffentlich.

## Alternativen

1. **`pull_request` (closed):** bekommt keine Secrets bei Forks; wird ein Pull Request aus einem Fork gemergt, bleibt die Nachricht aus.
2. **`push` auf `main`:** jeder Merge ist ein Push, die Nachricht hätte aber nur die Commit-Nachricht, keine PR-Daten wie Nummer, Autor und „gemerged von“.
3. **`pull_request_target` (closed) mit Auflagen:** vollständige PR-Daten und Secrets in jedem Fall, aber gefährlich, wenn der Workflow fremden Code auscheckt oder Event-Werte in Skripte einsetzt.

## Entscheidung

Variante 3 mit diesen Auflagen:

- Kein `actions/checkout`. Der Workflow führt nur Befehle aus seiner eigenen Datei auf `main` aus.
- Keine `${{ github.event.* }}`-Ausdrücke in `run:`. Werte aus dem Event liest nur `jq` aus `$GITHUB_EVENT_PATH`; sie landen nur in JSON-Strings und werden nicht ausgeführt.
- Auf Workflow-Ebene `permissions: {}`, der Job hat nur `actions: read` (für die Fehlerursache bei `workflow_run`).
- Gemeldet wird nur, wenn `merged == true`. Ein geschlossener, nicht gemergter Pull Request beendet den Job, bevor Secrets gelesen werden.
- Issues lösen nur dann eine Nachricht aus, wenn sie von Mitwirkenden stammen (`author_association` OWNER, MEMBER, COLLABORATOR oder CONTRIBUTOR). Da das Repository öffentlich ist, könnten sonst fremde Konten beliebig viele Nachrichten auslösen.
- Der Token wird nur an `https://`-Adressen gesendet.

## Folgen

- Werkzeuge wie zizmor oder actionlint markieren `pull_request_target` grundsätzlich. Bei Änderungen an `notify.yml` müssen die Auflagen oben erneut geprüft werden.
- Änderungen an den Auslösern `issues`, `pull_request_target` und `workflow_run` wirken erst nach dem Merge auf `main`. Vorher lässt sich nur die Probenachricht testen.
- Issues von Personen ohne frühere Beiträge erzeugen keine Nachricht; sie fallen erst beim Blick in die Issue-Liste auf.
