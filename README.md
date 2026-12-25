# Wochentopf

Essensplaner für die Woche: Budget und Vorlieben angeben, Rezepte und Einkaufsliste bekommen.

**App öffnen:** https://kaiwendt92.github.io/wochentopf/

## Funktionen

- Profil mit Kalorien- und Makrozielen, daraus eigene Portionsgröße je Gericht
- Budget für den Rest der Woche oder die nächste Woche
- Ernährungsform, Allergien, ungeliebte Zutaten, Küche, Kochzeit
- Vorhandene Zutaten werden bevorzugt verkocht und nicht berechnet
- Gerichte tauschen, behalten, streichen oder neu mischen
- Auswahl der Märkte, günstigster bekannter Preis je Zutat
- Einkaufsliste nach Regal oder Markt, mit Preisvergleich
- 52 Rezepte mit Nährwerten, Kochmodus und Timer

Bei Allergien immer die Packung prüfen.

## Aufbau

Reines HTML, CSS und JavaScript ohne Build-Schritt.

| Datei | Inhalt |
| --- | --- |
| `index.html` | Seite und Gestaltung |
| `data.js` | Zutaten, Preise und Rezepte |
| `plan.js` | Planungslogik |
| `app.js` | Oberfläche und Speicherung |
| `preise.json` | Echte Marktpreise, automatisch erzeugt |
| `tools/` | Abruf und Zuordnung der Preise |

Lokal starten: `python3 -m http.server`, dann http://localhost:8000 öffnen.

## Preise

Der Workflow „Preise aktualisieren“ holt montags und donnerstags deutsche Preise der letzten zwölf Monate aus [Open Prices](https://prices.openfoodfacts.org) und ordnet sie den Zutaten zu. Nutzer melden diese Preise freiwillig, deshalb fehlen manche und einzelne sind älter. Fehlende Preise schätzt die App, eigene lassen sich je Markt eintragen.

`preise.json` ist aus Open Prices abgeleitet (© Mitwirkende von Open Food Facts) und steht unter der [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Speicherung

Eingaben bleiben im Browser (`localStorage`) und werden nicht zwischen Geräten abgeglichen.

Die Schriften Figtree und Gabarito stehen unter der SIL Open Font License, siehe `fonts/`.
