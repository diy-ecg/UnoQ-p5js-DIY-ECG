# p5js-ECG – Real-Time ECG Monitor for the Arduino Uno Q

Browser-based real-time ECG monitor written in **p5.js** as the frontend for the **[`UnoQ-Backend`](../UnoQ-Backend/)** Arduino App on the **Arduino Uno Q** (paired with the **DIY-ECG Amplifier Shield v4**).

> [!CAUTION]
> **Safety Notice:** This project is intended strictly for educational, research, and experimental purposes. It is **not a certified medical device** and must not be used for clinical or diagnostic purposes. Always power the Arduino Uno Q from a battery / power bank during measurements on a human subject.

---

## Features

- **Real-Time ECG Plotting (`200 Hz` effective, 14-bit ADC with 5× MCU oversampling):** Smooth, low-overhead plotting via the native HTML5 Canvas 2D API (`drawingContext`), a pre-rendered ECG millimeter grid (`createGraphics`), and 20 FPS dirty-flag rendering optimized for the Arduino Uno Q's QRB2210 Linux MPU.
- **Modular Digital Filter Chain (live toggle buttons):**
  - High-pass Biquad filter (default `1.0 Hz`) for baseline-wander removal
  - Low-pass Biquad filter (default `30 Hz`) for muscle/HF noise suppression
  - `50 Hz` Notch Biquad filter (`Q = 3.0`) for power-line interference
  - Moving-average filter (`Avg (4)`, configurable window size)
  - Adaptive R-peak smoothing filter (preserves steep QRS complexes)
- **Heart-Rate Detection (BPM), Polarity & Threshold:**
  - Automatic R-peak detection (2-second sliding window using monotonic deques, `250 ms` refractory period) active in **every** filter mode
  - Toggleable checkbox displaying the dashed detection threshold directly on the ECG trace
- **Calibrated Body Voltage in mV (`min`, `max`, `dif`):**
  - Automatic conversion from 14-bit ADC counts ($V_{\text{REF}} = 3.3\,\text{V}$) accounting for the analog amplifier gain (`ECG_GAIN = 210`).
- **Switchable Electrode-Contact Diagnostics (`RE` & `LE` on `A2`/`A3` + `D2`/`D3`):**
  - MCU boxcar averaging (`200 ms` = 10 full 50 Hz cycles @ `200 Hz` → `5 Hz` stream) plus 2-sample browser smoothing (`400 ms`) for exact 50 Hz rejection and −65% Bridge traffic
  - 4-level traffic-light status (no cable, no contact, poor, medium, good / `< 250 kΩ`) with DC voltage readout in `mV`
  - **Clickable HUD Toggle:** Clicking the contact box toggles `D2`/`D3` between **`OUTPUT LOW` (`GND`)** (active measurement) and **`INPUT` (Hi-Z)** (measurement off, box greyed out, pull-downs disconnected).
- **Lead Selection & Export:**
  - Lead selector buttons (`Lead I`, `Lead II`, `Lead III`)
  - **PNG Screenshot** and **CSV Export** (`index,time_sec,value_raw,value_mv`)
  - Automatic filenames including lead, active filters, and timestamp, e.g. `Lead_I_HP_TP_Notch_20261227_125000.png`

---

## Hardware Pinout & Sampling Configuration (Shield v4)

| Uno Q Pin | Signal | MCU Configuration (`fa` / `avg`) | Usage in Sketch |
| :---: | :--- | :---: | :--- |
| **`A0`** | ECG (`Out`) | `1000 Hz / 5` → **`200 Hz`** | Filtered ECG trace, BPM detection, `min`/`max`/`dif` in mV |
| **`A2`** | Contact Right (`RE`) | `200 Hz / 40` → **`5 Hz`** | `200 ms` MCU average + `2`-sample smoothing (`400 ms`) → resistance (`kΩ`) & status |
| **`A3`** | Contact Left (`LE`) | `200 Hz / 40` → **`5 Hz`** | `200 ms` MCU average + `2`-sample smoothing (`400 ms`) → resistance (`kΩ`) & status |
| **`D2` / `D3`** | Contact Pull-Down Enable | Digital I/O (`OUTPUT LOW` / `INPUT`) | Pulled to `GND` when contact check is active; switched to high-Z `INPUT` when disabled |

All circuit details, contact-resistance equations, and thresholds are documented in [`AGENTS.md`](../AGENTS.md).

---

## Quick Start

1. **Start the backend:** Start the [`UnoQ-Backend`](../UnoQ-Backend/) Arduino App on the Arduino Uno Q so the local Socket.IO relay listens on `http://127.0.0.1:7000`.
2. **Open the frontend:** Open `index.html` in the browser on the Uno Q, or upload the project files to the [p5.js Web Editor](https://editor.p5js.org/).
3. **Adjust parameters:** All key parameters are grouped at the top of [`adc0_scope_demo.js`](adc0_scope_demo.js):

```javascript
const ECG_FA_HZ = 1000;        // Internal MCU sample rate for A0 (1000 Hz master tick)
const ECG_AVG = 5;             // 5x oversampling -> 200 Hz output rate
const ADC_RATE_HZ = ECG_FA_HZ / ECG_AVG;
const CONTACT_FA_HZ = 200;     // Internal MCU sample rate for A2/A3
const CONTACT_AVG = 40;        // 40 samples @ 200 Hz = 200 ms (10x 50 Hz) -> 5 Hz output
const CONTACT_AVG_SAMPLES = 2; // Additional browser smoothing (400 ms)
const CONTACT_PIN_RE = 2;      // D2 pull-down pin for RE (A2)
const CONTACT_PIN_LE = 3;      // D3 pull-down pin for LE (A3)
const ECG_GAIN = 210;          // Analog ECG amplifier gain
const HP_FREQ_HZ = 1.0;        // High-pass cutoff frequency (Hz)
const LP_FREQ_HZ = 30;         // Low-pass cutoff frequency (Hz)
const NOTCH_FREQ_HZ = 50;      // Mains notch frequency (50 Hz Europe / 60 Hz US)
const NOTCH_Q = 3.0;           // Notch filter Q factor
const AVG_WINDOW = 4;          // Moving-average window length
const STROKE_WEIGHT = 2;       // ECG trace line width (1, 2, or 3)
```

---

## File Overview

| File | Responsibility |
| :--- | :--- |
| [`index.html`](index.html) | Entry point loading `p5.js`, `socket.io`, and all project scripts (no `?v=...` query strings for p5.js Web Editor compatibility) |
| [`adc0_scope_demo.js`](adc0_scope_demo.js) | Main sketch: configuration, `setup()`, `draw()`, D2/D3 contact toggle, DC averaging & electrode-contact evaluation |
| [`ui.js`](ui.js) | DOM buttons, HUD boxes (including clickable contact toggle), pre-rendered ECG grid (`createEcgGrid`), threshold line & CSV/PNG export |
| [`filters.js`](filters.js) | `FilterChain`, Biquad filters (HP/LP/Notch), moving average & adaptive R-peak/BPM detector |
| [`plotting.js`](plotting.js) | High-performance 2-pass auto-scaling plot via the native HTML5 Canvas context (`drawingContext`) |
| [`ring_buffer.js`](ring_buffer.js) | Fixed-size $\mathcal{O}(1)$ ring buffer with zero-allocation `forEach()` |
| [`adc_channel.js`](adc_channel.js) | `AdcChannel` (per-channel pub/sub), `setupADC()` (supporting per-channel `{ pin, fa, avg }`), `digitalWrite()` & `setPinMode()` |
| [`transport.js`](transport.js) | Socket.IO WebSocket client (`127.0.0.1:7000`), 16-bit self-tagged sample decoder & relative time-axis reconstruction |

---

## Lecture Slides (Reveal.js)

Four standalone HTML slide decks (in German) are located in [`Documentation/`](../Documentation/) (navigate with arrow keys, `F` for fullscreen, `ESC` for overview):

- [`vorlesung_folien.html`](../Documentation/vorlesung_folien.html) – Introduction: Arduino Uno Q, `UnoQ-Backend`, and p5.js ECG monitor
- [`vorlesung_folien_fortgeschrittene.html`](../Documentation/vorlesung_folien_fortgeschrittene.html) – Deep Dive: AMP architecture, bit-framing, Biquad DSP & monotonic deques
- [`vorlesung_folien_performance.html`](../Documentation/vorlesung_folien_performance.html) – Performance: 20 Hz batching vs. 60 FPS, dirty-flag rendering & Canvas 2D vs. WebGL/WebGPU
- [`vorlesung_folien_plotting.html`](../Documentation/vorlesung_folien_plotting.html) – Data Handling: `RingBuffer` internals & 2-pass graph plotting
