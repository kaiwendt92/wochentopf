# Konten und Haushalte, Lieferung 1

**Ziel:** Man meldet sich per E-Mail-Code an und sieht mit seinem Haushalt auf allen Geräten denselben Plan und dieselbe Einkaufsliste.

## Entscheidungen

- **Dienst:** Supabase Free. `supabase-js` liegt mit fester Version im Repo und wird nur geladen, wenn eine Konfiguration eingetragen ist.
- **Anmeldung:** Code per E-Mail statt Link, `shouldCreateUser: false`. Registrierung ist in Supabase abgeschaltet, Personen werden im Dashboard angelegt. Mailversand über eigenen SMTP-Anbieter.
- **Haushalt:** genau einer je Person. Beitritt mit Einmalcode, 7 Tage gültig, widerrufbar.
- **Gemeinsam:** Plan, frühere Pläne, Haken, eigene Artikel, Preise, Favoriten, Märkte, Budget und übrige Planeinstellungen.
- **Privat:** Allergien, Abneigungen, Ernährungsform, „kein Schwein“, Kalorien- und Makroziele. Nur die Person selbst liest sie.
- **Gemeinsame Regeln:** Eine Datenbankfunktion liefert Mitgliedern die Vereinigung ohne Namen: Allergien, Abneigungen, Ernährungsform, „kein Schwein“. Rückschlüsse auf Einzelne sind trotzdem möglich: zu zweit sofort, ab drei Personen etwa durch Vergleich vor und nach einem Beitritt, Austritt oder einer Änderung. Die App sagt das vor dem Beitritt. Ziele und Makros liefert die Funktion nicht.
- **Portionen:** Im Haushalt zählt jede Portion einfach. Kalorienziele ändern nur die eigene Anzeige.
- **Übernahme:** Beim Anlegen eines Haushalts fragt die App, ob lokale Daten übernommen werden. Beim Beitritt gilt der Stand des Haushalts. Der lokale Stand bleibt unverändert und liegt unter eigenem Schlüssel.
- **Gleichzeitig:** Haken sind Einzelwerte, die letzte Änderung gilt. Der Plan hat eine Versionsnummer.

- **Ausnahme von „keine Laufzeit-Abhängigkeiten“:** supabase-js, mit Kai abgesprochen. `vendor/supabase-js-2.120.1.js` ist unverändert `dist/umd/supabase.js` aus dem npm-Paket `@supabase/supabase-js` 2.120.1 (MIT, Lizenz daneben). sha256 `cd6b2c20154d569a06b18f3e73493db0e2d59b2ae44dd8317a046a8613ca5246`, ein Test vergleicht sie. Geladen wird die Datei erst beim Anmelden oder mit bestehender Anmeldung.

## Abnahmekriterien

- **A1** Ohne Konfiguration: Verhalten wie heute, kein Aufruf an Supabase, bestehende Tests grün.
- **A2** Anmeldung mit Code klappt; falscher oder abgelaufener Code zeigt eine verständliche Meldung. Anmeldung übersteht Neuladen.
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

2. Start ohne Netz, Portionen und Makros mehrerer Profile
3. Sicherung, Export und Kontolöschung in der App
4. Umzug zu Cloudflare Pages, Angebote in die Datenbank

## Am echten Projekt zu prüfen

- Anlegen von Personen im Dashboard bei abgeschalteter Registrierung
- Zustellung der Mails (Spam)
- Fehlermeldungen der Anmeldung bei unbekannter Adresse und falschem Code, der Nachbau folgt dort nur der Doku
- Live-Abgleich und Entzug des Zugriffs

## Einrichten

Reihenfolge einhalten. Menünamen laut Supabase-Doku vom Dezember 2026, mit (?) markierte waren dort nicht zu finden und können anders heißen.

1. **Projekt:** Im Supabase-Dashboard ein Projekt im Free-Tarif anlegen, Region in der EU. Das Datenbankpasswort nur im Passwortmanager ablegen.
2. **Datenbank:** Im „SQL Editor“ (?) den ganzen Inhalt von `supabase/migrations/0001_haushalte.sql` einfügen und einmal ausführen. Bei einem Fehler wird nichts übernommen.
3. **Data API:** Unter „Integrations > Data API“ prüfen, dass `public` freigegeben ist und `intern` nicht. Die nötigen Rechte vergibt das SQL selbst.
4. **Registrierung abschalten:** Unter „Authentication > Sign In / Providers“ die Einstellung „Allow new users to sign up“ ausschalten. „Allow anonymous sign-ins“ bleibt aus.
5. **SMTP:** Auf der SMTP-Seite unter „Authentication“ einen eigenen Mailanbieter eintragen ([Doku](https://supabase.com/docs/guides/auth/auth-smtp)). Der eingebaute Versand schickt nur an Mitglieder der eigenen Organisation und höchstens 2 Mails je Stunde. Mit eigenem SMTP sind es zunächst 30.
6. **Mailvorlage:** Erst nach Schritt 5, weil neue Projekte im Free-Tarif Vorlagen sonst nicht ändern dürfen ([Doku](https://supabase.com/docs/guides/auth/auth-email-templates)). Unter „Authentication > Email Templates“ (?) in „Magic link or OTP“ den Link durch den Code ersetzen, etwa `Dein Code für Wochentopf: {{ .Token }}`. Dasselbe in „Confirm sign up“, das bekommen noch nicht bestätigte Adressen. Kein Link in der Mail, sonst meldet sich jemand außerhalb der App an.
7. **Personen anlegen:** Unter „Authentication > Users“ mit „Add user“. Am besten „Create new user“ mit „Auto Confirm User“ (?) und einem langen Zufallspasswort, das niemand braucht. Dokumentiert ist nur „Send invitation“, das verschickt aber einen Link.
8. **App verbinden:** Im Dialog „Connect“ die Project URL und den „publishable key“ (`sb_publishable_…`) kopieren und in `konfig.js` eintragen. Beide sind öffentlich. Den „secret key“ nie eintragen.
9. **Ausprobieren:** Mit zwei Adressen anmelden, Haushalt anlegen, einladen, Haken setzen. Danach die Liste „Am echten Projekt zu prüfen“ durchgehen.

Zurück zur App ohne Konten: beide Werte in `konfig.js` leeren.

## Schnittstelle der Datenbank

Quelle: `supabase/migrations/0001_haushalte.sql`. Tests: `npm run test:db`. In Supabase darf nur das Schema `public` in der Data API freigegeben sein, nicht `intern`.

### Regeln, die bewusst so sind

- **Verwaltung:** Wer den Haushalt anlegt, verwaltet ihn. Nur die Verwaltung lädt ein, widerruft und entfernt. Sonst könnte jemand mit einem verirrten Code alle anderen hinauswerfen. Geht sie, übernimmt das dienstälteste Mitglied.
- **Letztes Mitglied geht:** Der Haushalt wird mit allen Daten endgültig gelöscht, weil niemand mehr herankäme. Das verlangt `p_loeschen_bestaetigt`. Wird ein Konto im Dashboard gelöscht, passiert dasselbe ohne Rückfrage.
- **Austritt oder Entfernen** widerruft alle offenen Einladungen. Das eigene Profil bleibt bei der Person.
- **Einwilligung:** wird beim ersten Profil und bei jedem Beitritt mit Zeitpunkt festgehalten. Widerruf: austreten, dann `profil_loeschen`.
- **Grenzen:** 10 Mitglieder, 5 offene Einladungen, 20 neue Einladungen je Stunde (auch widerrufene zählen), 5 Beitrittsversuche je Konto und Stunde, 500 frühere Pläne, 3000 Einzelwerte, 4 KB je Einzelwert, 32 KB je übrigem Dokument, 1 KB Ziele (gemessen in der Datenbank, etwas mehr als der JSON-Text). Höchstens 10 Ebenen tief, Zahlen bis 1e15 und 40 Nachkommastellen.
- **Löschmarkierungen** zählen nicht zur Menge. Sie verschwinden nach 30 Tagen, und je Haushalt bleiben nur die 1000 neuesten.
- **Bewusst hingenommen:** Ein Zweitkonto hat eigene Beitrittsversuche. Konten legt aber nur der Betreiber an, und gegen 60 Bit Zufall hilft das nicht. Wird ein Konto im Dashboard gelöscht, während es gerade speichert, kann Postgres sehr selten eine Seite mit `40P01` (Deadlock) abbrechen. Die Daten bleiben stimmig, Wiederholen genügt.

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
| `haushalt_regeln` | `p_haushalt` | `{version, allergies, dislikes, diet, noPork}`, Feldnamen wie in `plan.js` |
| `dokument_speichern` | `p_haushalt`, `p_pfad`, `p_inhalt` (`null` löscht), `p_version?` | `{status:'gespeichert', version}` oder `{status:'konflikt', version, inhalt}` |

**Profil:** `p_version` ist die `version` aus `profile`, auf der die Änderung beruht, `0` wenn es noch kein Profil gibt. Die Zahl nur weitergeben, nicht selbst berechnen: Sie beginnt nicht bei 1. Bei `konflikt` ist nichts gespeichert. `profil` enthält den aktuellen eigenen Stand (`allergien, abneigungen, ernaehrungsform, kein_schwein, ziele`) oder ist `null` mit `version` 0, wenn das Profil gelöscht wurde. Den aktuellen Stand zeigen und bestätigen lassen, nicht still mit der neuen Version wiederholen: sonst geht eine Allergie verloren.

**Achtung:** `code_ungueltig`, `zu_viele_versuche` und `konflikt` sind keine Fehler, `error` ist dann `null`. Immer `data.status` prüfen. Falsche, abgelaufene, verbrauchte und widerrufene Codes sind absichtlich nicht unterscheidbar.

### Fehlercodes

Stehen in `error.message` (`error.code` ist `P0001`):

`nicht_angemeldet`, `nicht_mitglied`, `nur_verwaltung`, `einwilligung_fehlt`, `angaben_fehlen`, `angaben_ungueltig`, `profil_fehlt`, `name_ungueltig`, `bereits_im_haushalt`, `haushalt_voll`, `letztes_mitglied`, `eigene_mitgliedschaft`, `mitglied_unbekannt`, `einladung_unbekannt`, `zu_viele_einladungen`, `pfad_ungueltig`, `inhalt_ungueltig`, `private_felder`, `zu_gross`, `version_fehlt`, `zu_viele_dokumente`

`error.code` `42501` heißt: keine Berechtigung, etwa ohne Anmeldung.

### Dokumente speichern

- Pfade wie in `app.js`: `app/settings`, `app/plan`, `items/<id>`, `plans/<id>`. Nur Felder aus einer festen Liste senden, auch in `s` der Pläne. Die Liste steht in `sauber` in `konto.js`, neue gemeinsame Felder dort ergänzen. `allergies`, `dislikes`, `diet`, `noPork` und `prof` lehnt die Datenbank mit `private_felder` ab. Ebenfalls gesperrt sind die Spaltennamen aus `profile` und `kcal`. `goals` (etwa „Schnell gekocht“) ist erlaubt.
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
| `dokumente` | eigener Haushalt | `haushalt_id, pfad, inhalt` (`null` = gelöscht), `version, geaendert_von, geaendert_am` |

Supabase liefert je Abfrage in der Voreinstellung höchstens 1000 Zeilen. `dokumente` deshalb mit `order('pfad')` und `range()` seitenweise laden.

### Realtime

`postgres_changes` für `INSERT` und `UPDATE` auf `dokumente` (Filter `haushalt_id=eq.<id>`) und `UPDATE` auf `haushalte` (Filter `id=eq.<id>`). `DELETE` wird nicht gesendet, weil Zeilenrechte dort nicht greifen.

- Erst abonnieren, dann laden. Ereignisse mit kleinerer oder gleicher `version` als der bekannten ignorieren.
- Steigt `regeln_version`, hat sich irgendein Profil oder die Mitgliederliste geändert: `haushalt_regeln` und `mitglieder` neu laden, dann den laufenden Plan prüfen (A10).
- Wer entfernt wurde, bekommt kein Ereignis mehr. Beim Zurückkehren in die App und nach jedem Verbindungsaufbau die eigene Mitgliedschaft prüfen.
- Scheitert `haushalt_regeln` oder enthält es eine Allergie, die `ALLERG` in `data.js` nicht kennt (ältere App-Version), keinen neuen Plan erstellen (A9).
