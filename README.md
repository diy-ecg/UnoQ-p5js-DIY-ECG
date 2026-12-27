# UnoQ-p5js-DIY-ECG

Vollständiges **DIY-ECG + PPG-Projekt** rund um den **Arduino Uno Q** (`3,3 V`), **KiCad-v9-Hardware** und ein browserbasiertes **p5.js-Frontend** für Echtzeit-EKG-Visualisierung, digitale Filterung, BPM-Erkennung und Elektrodenkontakt-Diagnose.

> [!CAUTION]
> **Sicherheit / Verwendungszweck:** Dieses Projekt ist **kein Medizinprodukt** und dient ausschließlich Lehr-, Forschungs- und Prototyping-Zwecken. Den Arduino Uno Q bei Messungen am Menschen **immer über eine Batterie / Powerbank** (galvanisch vom Netz getrennt) betreiben – niemals gleichzeitig ohne USB-Isolator an einen netzbetriebenen PC anschließen.

---

## Projektstruktur

| Ordner | Teilprojekt | Beschreibung |
| :--- | :--- | :--- |
| **[`Hardware/`](Hardware/)** | KiCad v9 Hardware | Verstärker-Shield v4 ([`Amplifier/`](Hardware/Amplifier/)), 3-Kanal-Einthoven-Shield ([`Amplifier/3_Channel/`](Hardware/Amplifier/3_Channel/)) und umschaltbare Aktiv/Passiv-Elektroden ([`Electrode/`](Hardware/Electrode/)) inkl. JLCPCB-Gerber-ZIPs |
| **[`UnoQ-Backend/`](UnoQ-Backend/)** | Arduino Uno Q App | MCU-Sketch ([`sketch/sketch.ino`](UnoQ-Backend/sketch/sketch.ino)) mit 1000-Hz-Basistakt, 14-Bit-ADC, pro Kanal einstellbarer Abtastrate (`fa`) & Boxcar-Averaging (`avg`) sowie Linux-Python-Relay ([`python/main.py`](UnoQ-Backend/python/main.py)) über Socket.IO (`127.0.0.1:7000`) – Details siehe [`UnoQ-Backend/README.md`](UnoQ-Backend/README.md) |
| **[`p5js-Frontend/`](p5js-Frontend/)** | p5.js-EKG-Monitor | Echtzeit-EKG-Monitor mit Biquad-Filterkette (`HP`, `TP`, `50-Hz-Notch`, `Avg`, `Adaptiv`), R-Peak/BPM-Erkennung, DC-Elektrodenkontakt-Ampel (`A2`/`A3`) und PNG/CSV-Export – Details siehe [`p5js-Frontend/README.md`](p5js-Frontend/README.md) |
| **[`Documentation/`](Documentation/)** | Lehrmaterial | Vier eigenständige Reveal.js-Vorlesungsfolien (direkt im Browser zu öffnen) |
| **[`AGENTS.md`](AGENTS.md)** | System- & Agenten-Kontext | Gebündelte technische Dokumentation (Pinbelegungen, Kontaktwiderstands-Formeln, Protokoll, Performance-Regeln & TODOs) |

---

## Signal- & Datenfluss

```text
Elektroden (PASSIV/AKTIV) → Verstärker-Shield (A0–A3)
  → Uno Q MCU (STM32U585, 1000 Hz Basistakt, 14-Bit ADC, pro Kanal fa & avg, Bridge/RPC)
  → Uno Q Linux-MPU (QRB2210, Python-Relay, Socket.IO @ 127.0.0.1:7000)
  → Browser (p5.js-Frontend: Demux, Biquad-Filter, BPM, Kontakt-Diagnose, Canvas-Plot)
```

---

## Schnellstart

1. **Backend starten:** Den Ordner [`UnoQ-Backend/`](UnoQ-Backend/) als Arduino App in **Arduino App Lab** auf dem Uno Q starten (flasht `sketch/sketch.ino` und startet das Socket.IO-Relay auf `http://127.0.0.1:7000`).
2. **Frontend öffnen:** [`p5js-Frontend/index.html`](p5js-Frontend/index.html) im Browser auf dem Uno Q öffnen (oder die Dateien in den p5.js Web Editor laden).
3. **Vorlesungsfolien ansehen:** Die HTML-Dateien in [`Documentation/`](Documentation/) direkt im Browser öffnen (`F` für Vollbild, `ESC` für Übersicht).

---

## Lizenzen

- **`UnoQ-Backend/`:** GPLv3 (siehe [`UnoQ-Backend/LICENSE`](UnoQ-Backend/LICENSE))
- **`p5js-Frontend/`:** MIT (siehe [`UnoQ-Backend/README.md`](UnoQ-Backend/README.md#license))
