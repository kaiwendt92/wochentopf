# Wochentopf

Essensplaner für die Woche: Budget und Vorlieben angeben, Rezepte und Einkaufsliste bekommen.

**App öffnen:** https://kaiwendt92.github.io/wochentopf/

## Funktionen

- Profil mit Kalorien- und Makrozielen, die sich gegenseitig umrechnen (ausgewogen, eiweißreich oder eigene Verteilung), daraus eigene Portionsgröße je Gericht
- Gerichte im Plan verschieben: per Knopf oder am Rechner durch Ziehen, Reste ziehen mit
- Eigene Rezepte und Zutaten je Haushalt, auch als Abwandlung eines vorhandenen Rezepts
- Öffentliche Rezepte: einzeln veröffentlichen, bei anderen stöbern und eine Kopie samt fehlender Zutaten übernehmen
- Vorkochen: abends kochen und am nächsten Mittag Reste essen, oder die gleiche Mahlzeit am Folgetag, oder immer frisch
- Kinder essen mit: Portion nach Alter, im Haushalt mit eigenen Allergien
- Gerichte bewerten, der Planer richtet sich danach
- Budget für den Rest der Woche oder die nächste Woche
- Ernährungsform, Allergien, ungeliebte Zutaten, Küche, Kochzeit
- Plant auf Wunsch nach Prospektangeboten und vermeidet Reste
- Vorhandene Zutaten werden bevorzugt verkocht und nicht berechnet
- Gerichte tauschen, behalten, streichen oder neu mischen
- Frühere Pläne ansehen, gegen aktuelle Angebote prüfen und wiederholen
- Angebotssuche: welcher Markt hat ein Produkt diese oder nächste Woche am günstigsten im Prospekt
- App-Preise von Lidl Plus, Kaufland Card XTRA, Penny, Norma und Edeka, je App wählbar
- Einkaufsliste nach Regal oder Markt, mit Prospektangeboten
- 104 Rezepte (72 warme, 16 fürs Frühstück, 16 kalte) mit Nährwerten, Kochmodus und Timer
- Zubereitung wahlweise mit Airfryer (zwei Fächer, 9,5 l) oder Thermomix TM5, wo es passt
- Eigene Filiale je Markt mit Link zum richtigen Prospekt
- Datenschutzhinweis, Datenexport und Kontolöschung in der App
- Frühstück, Mittag- und Abendessen einzeln planbar, warm oder kalt, mit eigenen Mitessern je Mahlzeit

Bei Allergien immer die Packung prüfen.

## Aufbau

Reines HTML, CSS und JavaScript ohne Build-Schritt.

| Datei | Inhalt |
| --- | --- |
| `index.html` | Seite und Gestaltung |
| `data.js` | Zutaten, Preise und Rezepte |
| `plan.js` | Planungslogik |
| `app.js` | Oberfläche und Speicherung |
| `konto.js`, `konfig.js` | Konto, Haushalt und Abgleich, nur mit eingetragener Verbindung aktiv |
| `vendor/` | supabase-js, unverändert und nur bei Konfiguration geladen |
| `supabase/` | Datenbank für Haushalte |
| `_headers` | Schutzregeln für Cloudflare Pages |
| `preise.json` | Echte Marktpreise, automatisch erzeugt |
| `tools/` | Abruf und Zuordnung der Preise |

Lokal starten: `python3 -m http.server`, dann http://localhost:8000 öffnen.

## Tests

`npm ci`, dann `npm test` für Planung, Rezepte und Angebotsdaten oder `npm run test:e2e` für die Bedienung auf Handy- und Rechnergröße (einmalig vorher `npx playwright install chromium`, dazu Postgres 16 wie unten). `npm run test:db` prüft Rechte und Regeln der Datenbank gegen ein lokales Postgres 16, das der Test selbst startet und beendet. GitHub führt alles bei jeder Änderung aus. Neue Angebote werden nur übernommen, wenn die Datenprüfung besteht.

Ablauf und Rollen für die Arbeit mit Claude Code stehen in `CLAUDE.md` und `.claude/agents/`.

## Angebote

Der Workflow liest montags, mittwochs und von Donnerstag bis Sonntag die öffentlichen Angebotsseiten von Aldi Süd, Kaufland, Penny, Norma und einer Edeka-Filiale und schreibt `angebote.json`: Name, Menge, Preis, Grundpreis, Gültigkeit. Er beachtet robots.txt, umgeht keine Sperren und übernimmt weder Bilder noch Werbetexte. Angebote aus Prospektbildern (Lidl) stehen in `angebote-hand.json` und laufen automatisch ab.

Die Edeka-Filiale steht als Nummer im Repository-Secret `EDEKA_MARKT` (letzte Zahl in der Adresse `edeka.de/maerkte/<Nummer>/`). Rewe lehnt automatische Abrufe ab, Netto zeigt Angebote nur je Filiale.

## Richtpreise

Für Zutaten ohne Angebot holt der Workflow deutsche Preise der letzten zwölf Monate aus [Open Prices](https://prices.openfoodfacts.org) und ordnet sie den Zutaten zu. Nutzer melden diese Preise freiwillig, deshalb fehlen manche und einzelne sind älter. Fehlende Preise schätzt die App, eigene lassen sich je Markt eintragen.

`preise.json` ist aus Open Prices abgeleitet (© Mitwirkende von Open Food Facts) und steht unter der [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Speicherung

Eingaben bleiben im Browser (`localStorage`). Mit eingetragener Verbindung in `konfig.js` können sich eingeladene Personen anmelden und Plan und Einkaufsliste im Haushalt teilen, siehe `docs/konten-haushalte.md`.

Die Schriften Figtree und Gabarito stehen unter der SIL Open Font License, siehe `fonts/`.

## Nährwerte

Max Rubner-Institut (2025), Bundeslebensmittelschlüssel (BLS), Version 4.0, DOI [10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Die Zuordnung je Zutat und die wenigen Ausnahmen stehen in `tools/naehrwerte.json`. Werte auf eine Nachkommastelle gerundet, Brennwert aus Eiweiß, Kohlenhydraten, Fett und Ballaststoffen berechnet.
