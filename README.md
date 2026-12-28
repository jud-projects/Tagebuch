# Tagebuch

Eine private Tagebuch-App für Android-Handy und Computer. Sie läuft im Browser, braucht keinen eigenen Server und
funktioniert auch ohne Internet.

**Adresse der App:** https://jud-projects.github.io/Tagebuch/

> Die App entsteht in Etappen. Fertig sind bisher **Tagesansicht, Texteinträge, Bilder, Diktat, Suche, Sprachkommandos und die Veröffentlichung**.
> Einträge liegen im Moment **nur auf dem jeweiligen Gerät**. Werden die Browserdaten gelöscht oder geht das Handy
> verloren, sind sie weg. Bitte vorerst nur zum Ausprobieren verwenden.

## Auf dem Handy installieren

1. Die Adresse oben in **Chrome** öffnen.
2. Oben rechts auf die drei Punkte tippen.
3. **Zum Startbildschirm hinzufügen** und dann **Installieren** wählen.

Das Tagebuch erscheint danach wie eine normale App.

## Die App veröffentlichen

Bei jeder Änderung auf dem Zweig `main` prüft und veröffentlicht GitHub die App automatisch. Unter **Actions** steht,
ob es geklappt hat. Wer das Repository kopiert, stellt einmalig unter **Settings → Pages → Source** den Wert
**GitHub Actions** ein.

## Datenschutz

- Aufnahmeort und Aufnahmezeit eines Fotos stehen als Bildunterschrift im Tagebuch. Den Ortsnamen sucht die App auf
  dem Gerät, die Position wird an keinen Dienst geschickt.
- Die Kamera in der App notiert den Standort nur, wenn man das dort einschaltet.
- Das Diktat nutzt die Spracherkennung des Browsers. Chrome kann Gesprochenes dafür an Google-Server übertragen. Die App
  speichert keinen Ton.
- Keine Werbung, keine Analyse-Dienste, kein Tracking.
- Dieses Repository ist öffentlich. **Niemals** echte Einträge, Exporte oder persönliche Angaben hochladen.
- Unter demselben GitHub-Konto keine fremden Web-Apps veröffentlichen: Alle Seiten eines Kontos teilen sich den
  Browser-Speicher.

## Für die Entwicklung

Benötigt wird Node.js 26.

```bash
npm install
npm run dev     # App lokal starten
npm test        # Tests für Daten und Speichern
npx playwright install chromium
npm run e2e     # Tests im Browser mit Handygröße
```

Die Ortsliste `public/orte.txt` entsteht mit `python3 skripte/orte.py <Download-Ordner>`.

## Quellen

Ortsnamen: [GeoNames](https://www.geonames.org), Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
gekürzt und umgeformt.
