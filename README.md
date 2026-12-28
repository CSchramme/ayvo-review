# AYVO Jahresrückblick

Der Jahresrückblick als Website: Nach einem Tipp auf „Starten“ (den verlangen Browser für den Ton) läuft alles von selbst, immer im Originaltempo und synchron zum Ton. Scrollen ist nicht nötig und ändert nichts. Anhalten geht über den Pause-Knopf oder die Leertaste. Der Ton ist standardmäßig an und lässt sich oben rechts ausschalten.

## Texte und Zahlen ändern

Alles steht in [`daten.json`](daten.json). Die Zahlen steuern auch die Animation:

| Feld | Wirkung |
|---|---|
| `andereTage`, `wirTage` | so viele Würfel klappen um bzw. werden blau |
| `kapitel[].tag` | Position im Kalender und Titel („TAG 11“) |
| `leute` | so viele Würfel mit Augen, bis zu 3000 |
| `jahr` | neues Jahr am Ende, bestimmt auch die Wochentage im Kalender |

Wer lieber ein Formular nutzt, hängt `#daten` an die Adresse, füllt es aus und kopiert das JSON in `daten.json`.

Nicht änderbar über `daten.json` sind die Bilder: die TikTok-Karten und der Hausbau (`f/`) stammen aus dem Video, die Bildschirminhalte liegen in `bilder/`.

## Ansehen

Kein Build nötig, aber ein Webserver:

```sh
python3 -m http.server
```

Danach http://localhost:8000 öffnen. Für GitHub Pages reicht „Deploy from a branch“, `main`, `/ (root)`.

## Aufbau

- `buehne.js`: Regie, alle Szenen, Texte, Bedienung
- `wuerfel.js`: Kalender, Leute-Feld und Display in 3D (three.js)
- `ton.js`: Ton, gleichzeitig die Uhr des Films
- `f/`: Bildfolgen für TikToks (`r…`) und Hausbau (`h…`), je vier Bilder pro Datei, 20 Bilder pro Sekunde

Verwendet: three.js (MIT), Inter (SIL OFL), Lucide-Icons (ISC).
