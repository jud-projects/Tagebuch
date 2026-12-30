# Tagebuch

Eine private Tagebuch-App für Android-Handy und Computer. Sie läuft im Browser, braucht keinen eigenen Server und
funktioniert auch ohne Internet.

**Adresse der App:** https://jud-projects.github.io/Tagebuch/

> Fertig sind Tagesansicht, Leseansicht, Bilder, Diktat, Suche, Sprachkommandos, Sicherung, Abgleich über Google Drive und
> App-Sperre.
>
> Google Drive erscheint in der App erst, wenn die [Google-Kennung](#google-drive-einrichten) eingetragen ist. Bis dahin
> liegen Einträge **nur auf dem jeweiligen Gerät**.

## Auf dem Handy installieren

1. Die Adresse oben in **Chrome** öffnen.
2. Oben rechts auf die drei Punkte tippen.
3. **Zum Startbildschirm hinzufügen** und dann **Installieren** wählen.

Das Tagebuch erscheint danach wie eine normale App.

## Google Drive verbinden, auch auf einem neuen Handy

1. Das Tagebuch öffnen. Beim ersten Start **In deinem Google Drive** wählen, später unter **Einstellungen → Speicherort**.
2. **Mit Google anmelden** antippen, das eigene Konto wählen und den Zugriff erlauben.

Auf jedem weiteren Gerät dasselbe Google-Konto wählen. Das vorhandene Tagebuch wird gefunden und zusammengeführt, nichts
wird überschrieben. Danach läuft der Abgleich von selbst: beim Öffnen, nach jeder Änderung und bei der Rückkehr zur App.

Google lässt den Zugang nach etwa einer Stunde ablaufen. Die App erneuert ihn beim nächsten Antippen von selbst, dabei kann
kurz ein Fenster von Google aufblitzen. Steht oben **Anmeldung nötig**, einmal auf **Anmelden** tippen. Geschriebenes ist
in der Zwischenzeit auf dem Gerät gespeichert.

In Google Drive liegt der Ordner `Tagebuch` mit den Einträgen, den Bildern und der Datei `Tagebuch zum Lesen.txt`. Bitte dort
nichts von Hand ändern.

## Alles am Stück lesen

Das **Buch-Symbol** oben links zeigt alle Einträge fortlaufend, die ältesten oben. Ein Tipp auf das Datum springt zu einem anderen
Tag, ein Tipp auf einen Eintrag öffnet ihn zum Bearbeiten. **Weiterlesen** führt danach an dieselbe Stelle zurück.

## Farbe und Diktatsprache wählen

Unter **Einstellungen → Farbe** stehen Beere, Blau, Türkis und Grün zur Auswahl. Die Wahl gilt sofort und nur für dieses
Gerät. Ob die App hell oder dunkel erscheint, richtet sich weiterhin nach dem Gerät.

Unter **Einstellungen → Diktat** lässt sich zwischen Deutsch und Englisch wechseln. Das gilt für das Diktat und die
gesprochene Suche. Die App selbst und die Sprachkommandos bleiben deutsch.

## Sichern und wiederherstellen

- **Sichern:** Oben rechts die Einstellungen öffnen und **Sicherung erstellen** antippen. Die ZIP-Datei landet bei den
  Downloads. Am besten eine Kopie auf einem anderen Gerät aufbewahren.
- **Wiederherstellen:** In den Einstellungen **Sicherung einlesen** antippen und die ZIP-Datei wählen. Vorhandene Einträge
  bleiben erhalten, die Sicherung wird nur ergänzt.
- **Ohne App lesen:** In der ZIP-Datei liegt `Tagebuch zum Lesen.txt` mit allen Einträgen und daneben der Ordner `bilder`.

Die Sicherung ist nicht verschlüsselt. Wer die Datei hat, kann alles lesen.

## Die App veröffentlichen

Bei jeder Änderung auf dem Zweig `main` prüft und veröffentlicht GitHub die App automatisch. Unter **Actions** steht,
ob es geklappt hat. Wer das Repository kopiert, stellt einmalig unter **Settings → Pages → Source** den Wert
**GitHub Actions** ein.

## App-Sperre und vergessene PIN

Unter **Einstellungen → App-Sperre** lässt sich eine PIN einrichten, auf Wunsch zusätzlich der Fingerabdruck. Die Sperre gilt
nur für das jeweilige Gerät.

**PIN vergessen?** Das Tagebuch ist nicht verloren. Auf dem Sperrbild **PIN vergessen?** antippen und dann:

1. den **Wiederherstellungscode** eingeben, der beim Einrichten angezeigt wurde, oder
2. **mit Google anmelden** (nur mit Google Drive) und eine Stunde warten, oder
3. **24 Stunden warten**.

Danach lässt sich die Sperre aufheben und eine neue PIN festlegen. Entsperrt in der Wartezeit jemand normal, wird das Aufheben
abgebrochen und ein Hinweis angezeigt.

Die Sperre schützt vor neugierigen Blicken auf ein entsperrtes Handy. Sie **verschlüsselt nichts**: Wer Zugang zum
Google-Konto hat oder sich technisch auskennt, kann das Tagebuch trotzdem lesen.

## Google Drive einrichten

Das ist **einmalig** nötig, dauert etwa 15 Minuten und kostet nichts. Eine Kreditkarte ist nicht erforderlich. Google ändert
seine Menüs gelegentlich, einzelne Bezeichnungen können deshalb leicht abweichen.

Das Google-Konto für die Einrichtung muss nicht das Konto sein, in dem später das Tagebuch liegt. Es sollte aber eines sein,
dessen E-Mails gelesen werden.

**1. Projekt anlegen**

1. Am Computer https://console.cloud.google.com/projectcreate öffnen und anmelden. Beim ersten Mal die Bedingungen annehmen.
2. Als Projektnamen `Tagebuch` eintragen und auf **Erstellen** klicken.
3. Oben in der Leiste prüfen, dass das Projekt `Tagebuch` ausgewählt ist. Das gilt für alle weiteren Schritte.

**2. Google Drive einschalten**

1. https://console.cloud.google.com/apis/library/drive.googleapis.com öffnen.
2. Auf **Aktivieren** klicken.

**3. Anmeldefenster einrichten**

1. https://console.cloud.google.com/auth/overview öffnen und auf **Jetzt starten** (Get started) klicken.
2. App-Name: `Mein Tagebuch`. Nutzersupport-E-Mail: die eigene Adresse wählen.
3. Zielgruppe: **Extern**.
4. Kontaktdaten: die eigene E-Mail-Adresse.
5. Den Richtlinien zustimmen und auf **Erstellen** klicken.
6. Links **Branding** öffnen und eintragen:
   - Startseite: `https://jud-projects.github.io/Tagebuch/`
   - Datenschutzerklärung: `https://jud-projects.github.io/Tagebuch/datenschutz.html`
   - Autorisierte Domain: `jud-projects.github.io`
   - **Kein Logo** hochladen, sonst verlangt Google eine Prüfung.
7. Speichern.

**4. App freigeben**

1. Links **Zielgruppe** (Audience) öffnen.
2. Auf **App veröffentlichen** klicken und bestätigen. Der Status muss **In Produktion** lauten.

Dieser Schritt ist wichtig: Im Teststatus verfällt die Anmeldung alle sieben Tage. Veröffentlicht wird dabei nur das
Anmeldefenster, kein Tagebuch. Eine Prüfung durch Google ist nicht nötig, weil die App nur ihre eigenen Dateien sieht.

**5. Kennung erstellen**

1. Links **Clients** öffnen und auf **Client erstellen** klicken.
2. Anwendungstyp: **Webanwendung**. Name: `Tagebuch`.
3. Unter **Autorisierte JavaScript-Quellen** auf **URI hinzufügen** klicken und genau dies eintragen, ohne `/Tagebuch/` und
   ohne Schrägstrich am Ende: `https://jud-projects.github.io`
4. **Autorisierte Weiterleitungs-URIs** leer lassen und auf **Erstellen** klicken.
5. Die **Client-ID** kopieren. Sie endet auf `.apps.googleusercontent.com`. Sie ist nicht geheim. Wird zusätzlich ein
   „Clientschlüssel“ angezeigt: Den braucht die App nicht, bitte nirgends eintragen.

**6. Kennung in GitHub eintragen**

1. Im Repository **Settings → Secrets and variables → Actions → Variables** öffnen.
2. **New repository variable** wählen. Name: `GOOGLE_CLIENT_ID`, Wert: die Client-ID.
3. Unter **Actions** den Ablauf **Prüfen und veröffentlichen** mit **Run workflow** neu starten.

Nach einigen Minuten bietet die App Google Drive an. Neue Kennungen brauchen bei Google manchmal bis zu ein paar Stunden.

**Danach beachten**

- Die Kennung **nicht löschen und nicht durch eine neue ersetzen**. Eine neue Kennung sieht die bisherigen Dateien
  möglicherweise nicht mehr.
- Google löscht Kennungen, die **sechs Monate lang niemand benutzt**, und warnt 30 Tage vorher per E-Mail. Bis 30 Tage nach
  dem Löschen lassen sie sich unter https://console.cloud.google.com/apis/credentials/deleted wiederherstellen.

## Datenschutz

- Aufnahmeort und Aufnahmezeit eines Fotos stehen als Bildunterschrift im Tagebuch. Den Ortsnamen sucht die App auf
  dem Gerät, die Position wird an keinen Dienst geschickt.
- Die Kamera in der App notiert den Standort nur, wenn man das dort einschaltet.
- Das Diktat nutzt die Spracherkennung des Browsers. Chrome kann Gesprochenes dafür an Google-Server übertragen. Die App
  speichert keinen Ton.
- Mit Google Drive sieht die App nur Dateien, die sie selbst angelegt hat. Gelöschtes kann dort noch etwa 30 Tage im
  Papierkorb und in alten Dateiversionen stehen. Das Tagebuch ist in Google Drive nicht zusätzlich verschlüsselt.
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
