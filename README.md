# UnoQ-p5js-DIY-ECG

A complete **DIY ECG + PPG system** built around the **Arduino Uno Q** (`3.3 V`), **KiCad v9 hardware**, and a browser-based **p5.js frontend** for real-time ECG visualization, digital filtering, heart-rate (BPM) detection, and switchable electrode-contact diagnostics.

> [!CAUTION]
> **Safety / Intended Use:** This project is **not a medical device** and is intended strictly for educational, research, and prototyping purposes. When taking measurements on a human subject, **always power the Arduino Uno Q from a battery / power bank** (galvanically isolated from mains)—never connect it simultaneously to a mains-powered PC without a USB isolator.

---

## Repository Structure

| Folder | Subproject | Description |
| :--- | :--- | :--- |
| **[`Hardware/`](Hardware/)** | KiCad v9 Hardware | ECG Amplifier Shield v4 ([`Amplifier/`](Hardware/Amplifier/)), 3-Channel Einthoven Shield ([`Amplifier/3_Channel/`](Hardware/Amplifier/3_Channel/)), and switchable Active/Passive Electrodes ([`Electrode/`](Hardware/Electrode/)) including JLCPCB Gerber ZIPs |
| **[`UnoQ-Backend/`](UnoQ-Backend/)** | Arduino Uno Q App | MCU sketch ([`sketch/sketch.ino`](UnoQ-Backend/sketch/sketch.ino)) with a `1000 Hz` master tick, 14-bit ADC, per-channel sample rate (`fa`) & boxcar averaging (`avg`), digital I/O (`digital_write` / `pin_mode` Hi-Z), plus the Linux Python Socket.IO relay ([`python/main.py`](UnoQ-Backend/python/main.py)) at `127.0.0.1:7000` — see [`UnoQ-Backend/README.md`](UnoQ-Backend/README.md) |
| **[`p5js-Frontend/`](p5js-Frontend/)** | p5.js ECG Monitor | Real-time browser ECG monitor with Biquad filter chain (`HP`, `LP`, `50 Hz Notch`, `Avg`, `Adaptive`), R-peak/BPM detection, clickable DC electrode-contact toggle (`A2`/`A3` + `D2`/`D3`), and PNG/CSV export — see [`p5js-Frontend/README.md`](p5js-Frontend/README.md) |
| **[`Documentation/`](Documentation/)** | Lecture Material | Four standalone Reveal.js slide decks (German, open directly in any browser) |
| **[`AGENTS.md`](AGENTS.md)** | System Reference | Technical reference covering pinouts, contact-resistance equations, RPC/frame protocol, QRB2210 performance guidelines, and open TODOs |

---

## Signal & Data Flow

```text
Electrodes (PASSIVE/ACTIVE) → Amplifier Shield (A0–A3, D2/D3)
  → Uno Q MCU (STM32U585, 1000 Hz master tick, 14-bit ADC, per-channel fa & avg, Bridge/RPC)
  → Uno Q Linux MPU (QRB2210, Python relay, Socket.IO @ 127.0.0.1:7000)
  → Browser (p5.js frontend: demux, Biquad filters, BPM, contact diagnostics, Canvas plot)
```

---

## Quick Start

1. **Start the backend:** Copy or symlink [`UnoQ-Backend/`](UnoQ-Backend/) into your Arduino App Lab apps folder on the Uno Q and start it from **Arduino App Lab**. This compiles and flashes `sketch/sketch.ino` and starts the local Socket.IO relay at `http://127.0.0.1:7000`.
2. **Open the frontend:** Open [`p5js-Frontend/index.html`](p5js-Frontend/index.html) in the browser on the Uno Q, or upload the scripts in `p5js-Frontend/` to the [p5.js Web Editor](https://editor.p5js.org/).
3. **View the lecture slides:** Open the HTML files in [`Documentation/`](Documentation/) directly in a browser (`F` for fullscreen, `ESC` for overview).

---

## Licenses

- **`UnoQ-Backend/`:** GPLv3 (see [`UnoQ-Backend/LICENSE`](UnoQ-Backend/LICENSE))
- **`p5js-Frontend/`:** MIT (see [`UnoQ-Backend/README.md`](UnoQ-Backend/README.md#license))
