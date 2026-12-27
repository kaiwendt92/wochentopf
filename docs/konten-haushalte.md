# Konten und Haushalte, Lieferung 1

**Ziel:** Man meldet sich mit E-Mail und Passwort an und sieht mit seinem Haushalt auf allen Geräten denselben Plan und dieselbe Einkaufsliste.

## Entscheidungen

- **Dienst:** Supabase Free. `supabase-js` liegt mit fester Version im Repo und wird nur geladen, wenn eine Konfiguration eingetragen ist.
- **Anmeldung:** E-Mail und Passwort, die App verschickt keine Mails. Ein Konto legt man selbst über einen Einladungslink an, ohne gültigen Link lehnt die Datenbank ab. Das Startpasswort gibt es nur noch nach „Passwort vergessen“. Nach der ersten Anmeldung bittet die App um ein eigenes Passwort (mindestens 10 Zeichen). Geändert am 26.12.2026, vorher war ein Code per E-Mail geplant. Für einen kleinen Kreis war der Mailanbieter unnötiger Aufwand.
- **Haushalt:** genau einer je Person. Beitritt mit Einmalcode, 7 Tage gültig, widerrufbar.
- **Gemeinsam:** Plan, frühere Pläne, Haken, eigene Artikel, Preise, Favoriten, Bewertungen, Märkte, Budget und übrige Planeinstellungen.
- **Privat:** Allergien, Abneigungen, Ernährungsform, „kein Schwein“, Kalorien- und Makroziele. Nur die Person selbst liest sie.
- **Kinder:** haben kein Konto. Alle Erwachsenen im Haushalt sehen und ändern Rufname, Altersgruppe, Allergien und Abneigungen, ein Geburtsdatum gibt es nicht. Im Plan steht nur die Zahl je Altersgruppe. Unter 1 Jahr keine Portion, Allergien gelten trotzdem.
- **Gemeinsame Regeln:** Eine Datenbankfunktion liefert Mitgliedern die Vereinigung ohne Namen: Allergien, Abneigungen, Ernährungsform, „kein Schwein“. Rückschlüsse auf Einzelne sind trotzdem möglich: zu zweit sofort, ab drei Personen etwa durch Vergleich vor und nach einem Beitritt, Austritt oder einer Änderung. Die App sagt das vor dem Beitritt. Ziele und Makros liefert die Funktion nicht.
- **Eigenes Profil ohne Haushalt:** Angemeldet gelten die eigenen Allergien, Abneigungen und Ernährungsform auch ohne Haushalt, zusätzlich zur Auswahl beim Planen. Sind sie nicht abrufbar, entsteht kein neuer Plan.
- **Content-Security-Policy:** als `_headers` für Cloudflare Pages, nicht als Meta-Tag. Im Claude-Artefakt setzt die Plattform eigene Regeln und Skripte, ein Meta-Tag könnte sie sperren.
- **Portionen:** Im Haushalt zählt jede Portion einfach, Kalorienziele ändern nur die eigene Anzeige. Wer im eigenen Profil „Mengen nach meinem Ziel“ einschaltet (`ziele.teilen`), geht mit den Tageskalorien in eine Summe ein, die der Haushalt mit der Anzahl bekommt (`mengen: {n, tag}`). Sie wird nie in Plänen gespeichert. Zu zweit ist daraus das Ziel ableitbar, das steht am Schalter.
- **Übernahme:** Beim Anlegen eines Haushalts fragt die App, ob lokale Daten übernommen werden. Beim Beitritt gilt der Stand des Haushalts. Der lokale Stand bleibt unverändert und liegt unter eigenem Schlüssel.
- **Gleichzeitig:** Haken sind Einzelwerte, die letzte Änderung gilt. Der Plan hat eine Versionsnummer.

- **Ausnahme von „keine Laufzeit-Abhängigkeiten“:** supabase-js, mit Kai abgesprochen. `vendor/supabase-js-2.120.1.js` ist unverändert `dist/umd/supabase.js` aus dem npm-Paket `@supabase/supabase-js` 2.120.1 (MIT, Lizenz daneben). sha256 `cd6b2c20154d569a06b18f3e73493db0e2d59b2ae44dd8317a046a8613ca5246`, ein Test vergleicht sie. Geladen wird die Datei erst beim Anmelden oder mit bestehender Anmeldung.

## Abnahmekriterien

- **A1** Ohne Konfiguration: Verhalten wie heute, kein Aufruf an Supabase, bestehende Tests grün.
- **A2** Anmeldung mit Passwort klappt; falsche Eingaben zeigen eine verständliche Meldung. Anmeldung übersteht Neuladen. Wer noch das Startpasswort nutzt, wird um ein eigenes gebeten.
- **A3** Unbekannte Adresse: kein Konto, neutrale Meldung.
- **A4** Einladungscode gilt einmal und 7 Tage. Beitritt erst nach Hinweis und Angabe zu Allergien („keine“ ist erlaubt).
- **A5** Fremde und anonyme Zugriffe lesen und schreiben nichts; nach Verlassen oder Entfernen sofort ebenso.
- **A6** Kein Mitglied kann fremde Profile lesen, die Funktion nennt keine Namen.
- **A7** Gemeinsame Daten, auch Plan und frühere Pläne, enthalten keine Allergien, Abneigungen, Ernährungsform oder Ziele. Dafür sorgt die App: Sie sendet nur Felder aus einer festen Liste. Die Datenbank lehnt als Sicherheitsnetz die genauen Feldnamen in jeder Tiefe ab, erkennt aber keine Angaben unter anderem Namen oder in Freitext.
- **A8** Allergie von B schließt Gerichte aus, wenn A plant, mischt, tauscht oder einen alten Plan übernimmt, auch bei festgehaltenen Gerichten.
- **A9** Sind die Regeln nicht abrufbar, entsteht kein neuer Plan; der bestehende bleibt lesbar.
- **A10** Ändert B Allergien, markiert die App unpassende Gerichte im laufenden Plan.
- **A11** Haken erscheinen beim anderen Mitglied binnen 3 Sekunden ohne Neuladen.
- **A12** Offline gesetzte Haken überstehen Neuladen und werden danach gesendet.
- **A13** Bei gleichzeitiger Planänderung geht keine still verloren; der Zweite sieht den neuen Stand und einen Hinweis.
- **A14** Übernahme nur nach Zustimmung, ohne Duplikate bei Wiederholung.
- **A15** Abmelden entfernt Haushalts- und Profildaten vom Gerät.
- **A16** Mengen und Summen sind für alle Mitglieder gleich.
- **A17** Alle Tests laufen ohne Supabase: Regeln gegen Postgres 16, Oberfläche gegen nachgebauten Dienst.

## Später

2. Sicherung der Datenbank (siehe „Vor echter Nutzung“)
3. Start ohne Netz, Portionen und Makros mehrerer Profile
4. Angebote in die Datenbank

Der Umzug zu Cloudflare Pages stand hier als letzter Punkt. Er ist jetzt Schritt 1 von „Einrichten“ und muss vor dem ersten Konto erledigt sein.

## Am echten Projekt zu prüfen

- Registrierung über einen Link; danach prüfen, dass in `auth.identities` kein Feld `einladung` steht
- Fehlermeldungen der Anmeldung bei unbekannter Adresse und falschem Passwort, der Nachbau folgt dort nur der Doku
- Live-Abgleich und Entzug des Zugriffs

## Einrichten

Reihenfolge einhalten. Menünamen laut Supabase-Doku vom Dezember 2026, mit (?) markierte waren dort nicht zu finden und können anders heißen.

1. **Eigene Adresse, vor dem ersten Konto (erledigt):** Unter `name.github.io` teilen sich alle Projekte desselben Kontos einen Browserspeicher, jede andere Seite dort könnte Anmeldung und Allergien lesen. Deshalb schaltet die App Konten auf `*.github.io` nicht ein.
   - Die App läuft bei Cloudflare als Worker, der nur Dateien ausliefert. `main` geht bei jedem Push online, andere Branches bekommen eine Vorschau. Einstellungen stehen in `wrangler.jsonc`, ausgeliefert wird nur, was `.assetsignore` erlaubt.
   - `_headers` setzt die Schutzregeln (Content-Security-Policy).
   - Der lokale Stand zieht nicht mit um, er bleibt unter der alten Adresse.
2. **Projekt (erledigt):** „Wochentopf Frankfurt“ im Free-Tarif, Region `eu-central-1`.
3. **Datenbank (erledigt):** `supabase/migrations/0001_haushalte.sql` , `0002_startpasswort.sql`, `0003_kinder.sql`, `0004_mengen.sql`, `0005_mahlzeiten.sql` `0006_konto_loeschen.sql`, `0007_registrierung.sql`, `0008_eigene_rezepte.sql` und `0009_oeffentliche_rezepte.sql` sind eingespielt und am echten Projekt geprüft. Künftige Änderungen als neue Migration.
4. **Data API:** Unter „Integrations > Data API“ prüfen, dass `public` freigegeben ist und `intern` nicht. Die nötigen Rechte vergibt das SQL selbst.
5. **Anmeldung einstellen:** Unter „Authentication > Sign In / Providers“ (Wortlaut kann abweichen):
   - „Allow new users to sign up“ **einschalten**. Ohne gültigen Einladungslink legt die Datenbank trotzdem kein Konto an (Trigger `nur_mit_einladung`).
   - „Confirm email“ beim E-Mail-Anbieter **ausschalten**, die App verschickt keine Mails.
   - „Allow anonymous sign-ins“ bleibt aus.
   - „Require current password when changing password“ einschalten und die Mindestlänge auf 10 setzen: Die Prüfungen in der App allein lassen sich umgehen. „Require reauthentication“ aus lassen, das bräuchte Mails.
6. **Personen einladen:** In der App unter „Konto“. Der Link in den Haushalt kommt von dessen Verwaltung, der Link für ein eigenes Konto nur vom Betreiber (Tabelle `intern.betreiber`, Eintrag von Hand). „Add user“ im Dashboard geht nicht mehr, weil dort kein Code dabei ist. Höchstens 100 Konten.
7. **Passwort vergessen:** Im „SQL Editor“ `select intern.passwort_zuruecksetzen('name@example.org');` ausführen. Das zeigt einmal ein neues Startpasswort, meldet die Person überall ab und die App bittet sie danach um ein eigenes. Bereits offene Sitzungen können noch bis zu eine Stunde lesen und schreiben. Vorher sicherstellen, dass die Bitte wirklich von ihr kommt.
8. **App verbinden (erledigt):** Project URL und „publishable key“ stehen in `konfig.js`. Beide sind öffentlich. Den „secret key“ nie eintragen: Die App und die Tests lehnen ihn ab. War er schon veröffentlicht, sofort in Supabase ersetzen.
9. **Ausprobieren:** Mit zwei Adressen anmelden, Haushalt anlegen, einladen, Haken setzen. Danach die Liste „Am echten Projekt zu prüfen“ durchgehen.

Zurück zur App ohne Konten: beide Werte in `konfig.js` leeren.

## Vor echter Nutzung

Allergien sind Gesundheitsangaben. Bevor andere Personen Konten bekommen, ist noch offen:

- **Datenschutzhinweis (erledigt):** Text in `konto.js` (`datenschutz`), Betreiber und Kontakt in `konfig.js`. Offen für Kai: Kontakt eintragen, wenn er öffentlich stehen darf, den Text lesen und klären, ob Verträge zur Auftragsverarbeitung mit Supabase und Cloudflare nötig sind. Ändern sich Daten oder Dienstleister, Text und Stand mit ändern.
- **Export und Kontolöschung (erledigt):** Unter „Konto und Haushalt“. Der Export liest nur, was die Zeilenrechte der Person ohnehin zeigen. `konto_loeschen` verlangt eine Passwortanmeldung in den letzten 5 Minuten und die Bestätigung, wenn dabei der Haushalt verschwindet. Bereits offene Sitzungen anderer Geräte lesen danach nichts mehr.
- **Fassung der Einwilligung:** Gespeichert ist nur der Zeitpunkt. Den Wortlaut dazu zeigt der Verlauf dieses Repositorys. Ändert sich der Zweck, muss neu gefragt werden, dafür braucht es dann eine Spalte.
- **Widerruf ohne Haushaltsverlust:** Das Profil lässt sich erst nach dem Austritt löschen. Wer allein ist, verliert dabei den Haushalt samt Plänen. Nötig ist ein Weg, der nur die privaten Angaben löscht. Solange Angaben fehlen, darf der Haushalt dann nicht neu planen.

## Schnittstelle der Datenbank

Quelle: `supabase/migrations/0001_haushalte.sql`. Tests: `npm run test:db`. In Supabase darf nur das Schema `public` in der Data API freigegeben sein, nicht `intern`.

### Regeln, die bewusst so sind

- **Verwaltung:** Wer den Haushalt anlegt, verwaltet ihn. Nur die Verwaltung lädt ein, widerruft und entfernt. Sonst könnte jemand mit einem verirrten Code alle anderen hinauswerfen. Geht sie, übernimmt das dienstälteste Mitglied.
- **Letztes Mitglied geht:** Der Haushalt wird mit allen Daten endgültig gelöscht, weil niemand mehr herankäme. Das verlangt `p_loeschen_bestaetigt`. Wird ein Konto im Dashboard gelöscht, passiert dasselbe ohne Rückfrage.
- **Austritt oder Entfernen** widerruft alle offenen Einladungen. Das eigene Profil bleibt bei der Person.
- **Einwilligung:** wird beim ersten Profil und bei jedem Beitritt mit Zeitpunkt festgehalten. Widerruf: austreten, dann `profil_loeschen`.
- **Grenzen:** 10 Mitglieder, 5 offene Einladungen, 20 neue Einladungen je Stunde (auch widerrufene zählen), 5 Beitrittsversuche je Konto und Stunde, 500 frühere Pläne, 3000 Einzelwerte, 4 KB je Einzelwert, 32 KB je übrigem Dokument, 1 KB Ziele (gemessen in der Datenbank, etwas mehr als der JSON-Text). Höchstens 10 Ebenen tief, Zahlen bis 1e15 und 40 Nachkommastellen.
- **Löschmarkierungen** zählen nicht zur Menge. Sie verschwinden nach 30 Tagen, und je Haushalt bleiben nur die 1000 neuesten.
- **Registrierung, bewusst hingenommen:** Weil es keine Mails gibt, ist eine Adresse nicht bestätigt, und wer eine Adresse kennt, kann über die Schnittstelle erfahren, ob sie ein Konto hat. Vor dem Zurücksetzen eines Passworts deshalb immer persönlich nachfragen.
- **Bewusst hingenommen:** Ein Zweitkonto hat eigene Beitrittsversuche. Je einladender Person entstehen aber höchstens 10 Konten in 30 Tagen, und gegen 60 Bit Zufall hilft das nicht. Wird ein Konto im Dashboard gelöscht, während es gerade speichert, kann Postgres sehr selten eine Seite mit `40P01` (Deadlock) abbrechen. Die Daten bleiben stimmig, Wiederholen genügt.

### Funktionen (`supabase.rpc`)

Nur angemeldet aufrufbar. Alle Parameter außer den mit `?` markierten müssen mitgeschickt werden, auch wenn sie `null` sind.

| Funktion | Parameter | Rückgabe |
| --- | --- | --- |
| `profil_speichern` | `p_allergien`, `p_abneigungen` (Listen, „keine“ = `[]`), `p_ernaehrungsform` (`alles`, `fisch`, `veggie`, `vegan`), `p_kein_schwein`, `p_ziele` (Objekt wie `prof` oder `null`), `p_einwilligung`, `p_version` | `{status:'gespeichert', version}` oder `{status:'konflikt', version, profil}` |
| `profil_loeschen` | | `{status:'geloescht'}` |
| `haushalt_anlegen` | `p_name` (bis 60 Zeichen), `p_anzeigename` (bis 40) | `{status:'angelegt', haushalt_id}` |
| `einladung_erstellen` | `p_haushalt` | `{status:'erstellt', id, code, gueltig_bis}`, Code nur dieses eine Mal |
| `einladung_widerrufen` | `p_haushalt`, `p_id` | `{status:'widerrufen'}` |
| `haushalt_beitreten` | `p_code`, `p_anzeigename`, `p_einwilligung` | `{status:'beigetreten', haushalt_id}`, `{status:'code_ungueltig'}` oder `{status:'zu_viele_versuche'}` |
| `haushalt_verlassen` | `p_haushalt`, `p_loeschen_bestaetigt?` | `{status:'verlassen', haushalt_geloescht}` |
| `mitglied_entfernen` | `p_haushalt`, `p_user` | `{status:'entfernt'}` |
| `kind_speichern` | `p_haushalt`, `p_id` (vergibt die App), `p_name` (bis 40), `p_gruppe` (`baby`, `klein`, `vorschule`, `schule`, `gross`, `jugend`), `p_allergien`, `p_abneigungen`, `p_einwilligung`, `p_version` (0 = neu) | `{status:'gespeichert', version}` oder `{status:'konflikt', version, kind}` |
| `kind_loeschen` | `p_haushalt`, `p_id` | `{status:'geloescht'}` |
| `haushalt_regeln` | `p_haushalt` | `{version, allergies, dislikes, diet, noPork, mengen: {n, tag}}`, Feldnamen wie in `plan.js` |
| `dokument_speichern` | `p_haushalt`, `p_pfad`, `p_inhalt` (`null` löscht), `p_version?` | `{status:'gespeichert', version}` oder `{status:'konflikt', version, inhalt}` |

**Profil:** `p_version` ist die `version` aus `profile`, auf der die Änderung beruht, `0` wenn es noch kein Profil gibt. Die Zahl nur weitergeben, nicht selbst berechnen: Sie beginnt nicht bei 1. Bei `konflikt` ist nichts gespeichert. `profil` enthält den aktuellen eigenen Stand (`allergien, abneigungen, ernaehrungsform, kein_schwein, ziele`) oder ist `null` mit `version` 0, wenn das Profil gelöscht wurde. Den aktuellen Stand zeigen und bestätigen lassen, nicht still mit der neuen Version wiederholen: sonst geht eine Allergie verloren.

**Achtung:** `code_ungueltig`, `zu_viele_versuche` und `konflikt` sind keine Fehler, `error` ist dann `null`. Immer `data.status` prüfen. Falsche, abgelaufene, verbrauchte und widerrufene Codes sind absichtlich nicht unterscheidbar.

### Fehlercodes

Stehen in `error.message` (`error.code` ist `P0001`):

`nicht_angemeldet`, `nicht_mitglied`, `nur_verwaltung`, `einwilligung_fehlt`, `angaben_fehlen`, `angaben_ungueltig`, `profil_fehlt`, `name_ungueltig`, `bereits_im_haushalt`, `haushalt_voll`, `letztes_mitglied`, `eigene_mitgliedschaft`, `mitglied_unbekannt`, `einladung_unbekannt`, `zu_viele_einladungen`, `pfad_ungueltig`, `inhalt_ungueltig`, `private_felder`, `zu_gross`, `version_fehlt`, `zu_viele_dokumente`, `kind_unbekannt`, `zu_viele_kinder`

`error.code` `42501` heißt: keine Berechtigung, etwa ohne Anmeldung.

### Eigene Rezepte und Zutaten

- Kennungen beginnen mit `e-`, damit sie nie etwas aus der App überdecken. Migration: `0008_eigene_rezepte.sql`. Höchstens 300 Rezepte und 500 Zutaten je Haushalt.
- **Prüfung in der App:** `eigenZutat` und `eigenRezept` in `data.js` laufen über `sauber` bei jedem Senden und Lesen und noch einmal beim Einsetzen. `klar` entfernt Zeichen, die im HTML etwas bedeuten, denn die Oberfläche setzt Namen und Schritte direkt ein. Die Datenbank prüft nur Pfad, Größe und Form.
- **Allergien:** Allergene, Art und enthaltene Zutaten müssen beantwortet sein. Es gilt immer die strengere Angabe, auch die der enthaltenen Zutaten. Bei Allergien gegen einzelne Zutaten zählen zusätzlich der Name und gemeinsame Allergene. Fehlt eine Zutat oder kennt die App-Version ein Allergen nicht, ist das Rezept unvollständig und wird nie eingeplant.
- **Gleichzeitige Änderungen:** Beide Arten werden mit `p_version` gesendet. Bei Zutaten gewinnt der Stand der anderen, sonst könnte ein nachgetragenes Allergen verschwinden. Bei Rezepten bleibt die eigene Fassung als weiteres Rezept erhalten. Vor jedem neuen Plan lädt `regelnFrisch` Regeln, Rezepte und Zutaten frisch.
- **Löschen** setzt nur `weg`, damit alte Pläne lesbar bleiben. Gelöschte zählen nicht zur Höchstzahl.
- `bls.json` ist ein Auszug aus dem Bundeslebensmittelschlüssel 4.0 (CC BY 4.0) für die Nährwertsuche, ohne fertige Gerichte und gegarte Varianten.

### Öffentliche Rezepte

- Migration `0009_oeffentliche_rezepte.sql`. Die Tabelle `intern.rezepte` ist für niemanden direkt lesbar. Funktionen: `rezept_veroeffentlichen`, `rezept_zurueckziehen`, `rezepte_stoebern` (20 je Abruf), `rezept_holen`, `rezept_stand`, `rezept_ausblenden` (nur Betreiber). Höchstens 100 je Person, 64 KB je Rezept.
- **Momentaufnahme:** Veröffentlicht wird das Rezept samt der eigenen Zutaten, die es braucht. Spätere Änderungen im Haushalt wirken erst nach erneutem Veröffentlichen. Übernommenes ist eine unabhängige Kopie mit dem Verweis `aus`, ohne Namen, und lässt sich in der App nicht erneut veröffentlichen.
- **Anzeigen:** `fremdEinsetzen` setzt fremde Rezepte unter Kennungen mit `f-` ein. Sie stehen nie in `REC`, werden also nie geplant. Alles läuft durch dieselbe Bereinigung wie eigene Rezepte.
- **Übernehmen:** `kopieBauen` verwendet eine eigene Zutat gleichen Namens nur, wenn sie bei Allergenen, Herkunft und Bestandteilen mindestens so streng ist. Sonst entsteht eine neue mit Nummer im Namen.
- **Ausgeblendetes** sieht nur noch die Person selbst und der Betreiber. Dieselbe Quelle lässt sich dann von niemandem neu veröffentlichen. Unter einer neuen Quelle ginge das, dagegen kann der Betreiber die Person sperren (`intern.rezeptsperren`). Zurückziehen löscht den Inhalt, übrig bleibt eine leere Marke.
- **Allergien:** Klingt der Name einer fremden Zutat nach einem nicht angegebenen Allergen (`verdacht`), zählt es beim Ansehen und Übernehmen vorsorglich mit. Übernommen wird immer der frisch geladene Stand, veröffentlicht nur genau das, was im Dialog zu sehen war.
- Beim Löschen des Kontos verschwinden die Veröffentlichungen, Kopien in anderen Haushalten bleiben.

### Dokumente speichern

- Pfade wie in `app.js`: `app/settings`, `app/plan`, `items/<id>`, `plans/<id>`, dazu `rezepte/<id>` und `zutaten/<id>`. Nur Felder aus einer festen Liste senden, auch in `s` der Pläne. Die Liste steht in `sauber` in `konto.js`, neue gemeinsame Felder dort ergänzen. `allergies`, `dislikes`, `diet`, `noPork` und `prof` lehnt die Datenbank mit `private_felder` ab. Ebenfalls gesperrt sind die Spaltennamen aus `profile` und `kcal`. `goals` (etwa „Schnell gekocht“) ist erlaubt.
- `app/plan` braucht `p_version`: die Version, auf der die Änderung beruht, `0` wenn es noch keinen Plan gab. Bei `konflikt` ist nichts gespeichert, `inhalt` ist der aktuelle Plan. Denselben Inhalt noch einmal zu senden ist kein Konflikt.
- Bei allen anderen Pfaden `p_version` weglassen, dann gilt die letzte Änderung.
- In der Warteschlange die `haushalt_id` mitspeichern. Kommt `nicht_mitglied`, verwerfen und nicht an einen neuen Haushalt senden.

### Tabellen (nur lesen)

| Tabelle | Sichtbar | Spalten |
| --- | --- | --- |
| `profile` | nur das eigene | `user_id, allergien, abneigungen, ernaehrungsform, kein_schwein, ziele, einwilligung_am, version, geaendert_am` |
| `haushalte` | der eigene | `id, name, regeln_version, erstellt_am` |
| `mitglieder` | eigener Haushalt | `user_id, haushalt_id, anzeigename, rolle` (`verwaltung`, `mitglied`), `beigetreten_am` |
| `einladungen` | nur für die Verwaltung | `id, haushalt_id, erstellt_am, gueltig_bis, eingeloest_am, widerrufen_am`; Spalten einzeln nennen, `*` wird abgelehnt |
| `kinder` | eigener Haushalt | `id, haushalt_id, name, gruppe, allergien, abneigungen, einwilligung_am, version, erstellt_am, geaendert_am` |
| `dokumente` | eigener Haushalt | `haushalt_id, pfad, inhalt` (`null` = gelöscht), `version, geaendert_von, geaendert_am` |

Supabase liefert je Abfrage in der Voreinstellung höchstens 1000 Zeilen. `dokumente` deshalb mit `order('pfad')` und `range()` seitenweise laden.

### Realtime

`postgres_changes` für `INSERT` und `UPDATE` auf `dokumente` (Filter `haushalt_id=eq.<id>`) und `UPDATE` auf `haushalte` (Filter `id=eq.<id>`). `DELETE` wird nicht gesendet, weil Zeilenrechte dort nicht greifen.

- Erst abonnieren, dann laden. Ereignisse mit kleinerer oder gleicher `version` als der bekannten ignorieren.
- Steigt `regeln_version`, hat sich irgendein Profil oder die Mitgliederliste geändert: `haushalt_regeln` und `mitglieder` neu laden, dann den laufenden Plan prüfen (A10).
- Wer entfernt wurde, bekommt kein Ereignis mehr. Beim Zurückkehren in die App und nach jedem Verbindungsaufbau die eigene Mitgliedschaft prüfen.
- Scheitert `haushalt_regeln` oder enthält es eine Allergie, die `ALLERG` in `data.js` nicht kennt (ältere App-Version), keinen neuen Plan erstellen (A9).
