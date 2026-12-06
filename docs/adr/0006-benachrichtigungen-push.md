# ADR 0006: Gemergte Pull Requests über den Push auf `main` melden

- Status: angenommen
- Datum: 2026-12-05
- Löst ab: [ADR 0002](0002-benachrichtigungen-pull-request-target.md)

## Kontext

`.github/workflows/notify.yml` meldete gemergte Pull Requests über `pull_request_target` (ADR 0002). Inzwischen sperrt GitHub diesen Auslöser in öffentlichen Repositories standardmäßig. Die Läufe enden mit „Startup failure“, bis eine Actions-Policy ihn erlaubt. Die übrigen Nachrichten (CI, Releases, Issues, Probenachricht) nutzen andere Auslöser und sind nicht betroffen.

## Alternativen

1. **Actions-Policy freigeben und `pull_request_target` behalten:** keine Änderung am Workflow, aber eine bewusste Ausnahme von der neuen Voreinstellung. Der Workflow liefe weiterhin für fremde Pull Requests mit Secrets.
2. **`pull_request` (closed):** keine Secrets bei Pull Requests aus Forks, deren Merge bliebe ungemeldet.
3. **`push` auf `main` und die PR-Daten über die GitHub-API:** jeder Merge ist ein Push. Der Commit führt über `GET /repos/{repo}/commits/{sha}/pulls` zum Pull Request, `GET /repos/{repo}/pulls/{nummer}` liefert Titel, Autor und „gemerged von“.

## Entscheidung

Variante 3. Damit entfällt der Nachteil aus ADR 0002, dass ein Push nur die Commit-Nachricht kennt.

- Der Push auf `main` stammt immer von jemandem mit Schreibrechten; Secrets stehen nur in diesem Fall zur Verfügung.
- Gemeldet wird der gemergte Pull Request nach `main`, dessen Merge-Commit dem Push entspricht. Ohne zugehörigen Pull Request (direkter Push) bleibt der Lauf stumm.
- Die Auflagen aus ADR 0002 gelten weiter: kein `actions/checkout`, keine `${{ github.event.* }}`-Ausdrücke in `run:`, Werte aus Event und API liest nur `jq`, `permissions: {}` auf Workflow-Ebene. Der Job hat `actions: read` und zusätzlich `pull-requests: read`.

## Folgen

- Auch Pull Requests aus Forks werden nach dem Merge gemeldet.
- Ein Push mit mehreren Commits (z. B. Rebase-Merge) meldet den Pull Request zum letzten Commit.
- Der Workflow braucht keine Ausnahme in den Actions-Einstellungen.
