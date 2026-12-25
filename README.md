# Wochentopf

Essensplaner für die Woche: Budget und Vorlieben angeben, Rezepte und Einkaufsliste bekommen.

**App öffnen:** https://kaiwendt92.github.io/wochentopf/

## Funktionen

- Budget für den Rest der Woche oder die nächste Woche
- Ernährungsform, Allergien, ungeliebte Zutaten, Küche, Kochzeit
- Vorhandene Zutaten werden bevorzugt verkocht und nicht berechnet
- Gerichte tauschen, behalten, streichen oder neu mischen
- Einkaufsliste nach Regalen, mit Preisen für ganze Packungen
- 52 Rezepte mit Nährwerten, Kochmodus und Timer

Preise sind Schätzungen und lassen sich in der Einkaufsliste korrigieren. Bei Allergien immer die Packung prüfen.

## Aufbau

Reines HTML, CSS und JavaScript ohne Build-Schritt.

| Datei | Inhalt |
| --- | --- |
| `index.html` | Seite und Gestaltung |
| `data.js` | Zutaten, Preise und Rezepte |
| `plan.js` | Planungslogik |
| `app.js` | Oberfläche und Speicherung |

Lokal starten: `python3 -m http.server`, dann http://localhost:8000 öffnen.

Eingaben bleiben im Browser (`localStorage`) und werden nicht zwischen Geräten abgeglichen.

Die Schriften Figtree und Gabarito stehen unter der SIL Open Font License, siehe `fonts/`.
