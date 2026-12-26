# Wochentopf

Essensplaner für Familie und Freunde. Nicht kommerziell, Dienste möglichst kostenlos; neue laufende Kosten vorher mit Kai klären. Oberfläche, Commits und Doku auf Deutsch.

## Regeln

- Kein Build-Schritt, keine Laufzeit-Abhängigkeiten. `plan.js` und `data.js` greifen nie auf Seite oder Speicher zu.
- Allergien haben Vorrang vor allem anderen: lieber kein Plan als ein falscher.
- robots.txt beachten, keine Sperren umgehen, keine Bilder oder Werbetexte der Märkte übernehmen.
- Die Edeka-Filiale steht nur im Secret `EDEKA_MARKT`. Weder Nummer noch Ort gehören in Code, Doku, Commits oder Logs.
- Keine Schlüssel oder Personendaten ins Repo.
- `angebote.json` und `preise.json` erzeugt der Workflow, nicht von Hand ändern.
- Gespeicherte Daten alter Versionen müssen lesbar bleiben (`fix`, `okPlan` in `app.js`).

## Tests

`npm test` nach jeder Änderung, `npm run test:e2e` bei Änderungen an der Oberfläche. Ein behobener Fehler bekommt einen Test. Tests werden nicht abgeschwächt, damit sie bestehen.

## Ablauf

Kleine Korrekturen (Text, Farbe, einzelnes Rezept): direkt ändern, testen, fertig.

Größere Änderungen:

1. `planer` schreibt Aufgabe und Abnahmekriterien. Kai bestätigt sie.
2. `entwickler` setzt sie in einem eigenen Branch um.
3. `qa` prüft gegen die Kriterien, ohne den Code zu ändern.
4. `security` prüft zusätzlich, wenn Login, Rechte, gespeicherte Daten, Workflows oder Abrufe betroffen sind.
5. Befunde gehen zurück an `entwickler`, höchstens zwei Runden, danach entscheidet Kai.
6. Kai gibt den Pull Request frei. Kein Agent führt nach `main` zusammen.
