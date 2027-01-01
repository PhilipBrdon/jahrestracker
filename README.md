# Jahrestracker

Web-App für gesehene Filme und Serien, gespielte Spiele und gelesene Bücher, mit Top 10 und Flop 10 pro Jahr. Reines HTML, CSS und JavaScript, ohne Build-Schritt und ohne Server.

**Veröffentlichen:** Alle Dateien ins Hauptverzeichnis eines öffentlichen GitHub-Repositorys legen, dann unter Settings > Pages den Branch `main` und den Ordner `/ (root)` wählen.

**Installieren (iPhone):** Adresse in Safari öffnen, Teilen, „Zum Home-Bildschirm“. Danach nur noch über das Symbol öffnen, denn Safari und das Symbol speichern getrennt.

**Daten:** Einträge liegen ausschließlich im Speicher des Geräts, nie in diesem Repository. Unter „Backup“ lassen sie sich als JSON-Datei sichern und wieder laden.

**Cover und Vorschläge:** Die App sucht Cover und Titelvorschläge bei Wikipedia, TVmaze und Open Library, ohne Schlüssel und direkt vom Gerät aus. Dafür werden nur die Titel übertragen. Abschalten geht unter „Backup“.

**Ändern:** Nach Änderungen die Versionsnummer in `sw.js` und `VERSION` in `js/app.js` gemeinsam erhöhen, damit alle Geräte die neue Fassung holen.

Schrift: Barlow Condensed, SIL Open Font License (`schrift-lizenz.txt`).
