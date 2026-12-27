# AGENTS.md – DIY-ECG Project (Arduino Uno Q + p5.js + KiCad Hardware)

Dieses Repository bündelt alle Teilprojekte des **DIY-ECG + PPG-Systems** rund um einen **Arduino Uno Q** (`3,3 V` Logik/ADC): KiCad-Hardware (Verstärker-Shields und Elektroden), das Arduino-Uno-Q-Backend (MCU-Sampling + Linux-MPU-Relay), das browserbasierte **p5.js**-Frontend sowie Lehrmaterial.

> [!CAUTION]
> **Sicherheit / Verwendungszweck:** Dieses System ist **kein Medizinprodukt** und dient ausschließlich Lehr-, Forschungs- und Prototyping-Zwecken. Den Arduino Uno Q bei Messungen am Menschen **immer über eine Batterie / Powerbank** (galvanisch vom Netz getrennt) versorgen – niemals gleichzeitig ohne USB-Isolator an einen netzbetriebenen PC anschließen.

---

## 1. Projektstruktur

| Ordner | Teilprojekt | Inhalt |
| :--- | :--- | :--- |
| **`Hardware/`** | KiCad v9 Hardware | Verstärker-Shield v4 (`Amplifier/`), 3-Kanal-Einthoven-Shield (`Amplifier/3_Channel/`), umschaltbare Aktiv/Passiv-Elektroden (`Electrode/`) |
| **`UnoQ-Backend/`** | Arduino App (MCU + MPU) | Zephyr/Arduino-Sketch (`sketch/sketch.ino`) für ADC/DAC-Sampling & Bridge/RPC sowie Python-Socket.IO-Relay (`python/main.py`) |
| **`p5js-Frontend/`** | Browser-Frontend (p5.js) | Echtzeit-EKG-Monitor mit digitaler Filterkette, BPM/R-Peak-Erkennung, Elektrodenkontakt-Diagnose und PNG/CSV-Export |
| **`Documentation/`** | Lehrmaterial | Vier eigenständige Reveal.js-Vorlesungsfolien (HTML) |

### Signal- & Datenfluss
```
Elektroden (PASSIV/AKTIV) → Verstärker-Shield (A0–A3)
  → Uno Q MCU (STM32U585, 1000 Hz Basistakt, 14-Bit ADC, pro Kanal fa & avg, Bridge/RPC)
  → Uno Q Linux-MPU (QRB2210, Python-Relay, Socket.IO @ 127.0.0.1:7000)
  → Browser (p5.js-Frontend: Demux, Biquad-Filter, BPM, Kontakt-Diagnose, Canvas-Plot)
```

---

## 2. Gemeinsame System-Grundlagen

- **Plattform:** Arduino Uno Q (`STM32U585` MCU mit Zephyr-Core + `QRB2210` Linux-MPU), Betriebsspannung **`V_REF = 3,3 V`**
- **Virtual Ground (`VG`):** **`1,65 V`** (`3,3 V / 2`) – Nullpunkt aller AC-gekoppelten EKG-Signale
- **Spannungsumrechnung aus ADC-Rohwert:**
  $$U = \frac{\text{adcRaw}}{\text{adcMax}} \cdot 3{,}3\,\text{V}$$
  *(aktuell im Backend fest auf 14 Bit konfiguriert: `adcMax = 16383`; bei 10 Bit `1023`, bei 12 Bit `4095`)*

---

## 3. Hardware (`Hardware/`, KiCad v9)

### 3.1 ECG Amplifier Shield v4 (`Hardware/Amplifier/` – `diy-ecg-pcb-gnd-plane`)
- **Formfaktor:** Arduino Uno / Uno Q Shield (`53,3 × 68,6 mm`), durchgehende Bottom-GND-Plane
- **Verstärker:** Quad-Op-Amp **MCP6004** (Single-Supply `3,3 V`, `VG = 1,65 V`), Gesamtverstärkung **`ECG_GAIN = 210`**
- **Elektrodenanschlüsse:** 2× **Same Sky RCJ-012** RCA-Buchsen (`J_RE1` rechter Arm, `J_LE1` linker Arm); die äußeren RCA-Schirme führen **`REF`** (`VG` über `R_VG1 = 100 kΩ`), **nicht** `GND`
- **Eingangs-Hochpass:** `C1 = C2 = 33 nF`, `R_EL1 = R_EL2 = 10 MΩ` nach `VG` ($f_g \approx 0{,}48\,\text{Hz}$)
- **DC-Elektrodenkontakt-Abgriff (vor `C1`/`C2`):** `R_EL3 = R_EL4 = 10 MΩ` Pull-Downs über **`D2`/`D3`** (im Messmodus auf `OUTPUT LOW` / `GND` gezogen; im inaktiven Modus auf `INPUT` / Hi-Z geschaltet, um die Pull-Downs hochohmig abzukoppeln), gefolgt von RC-Tiefpässen (`R_EL5 = R_EL6 = 3,3 MΩ`, `C3 = C4 = 100 nF`, $f_g \approx 0{,}48\,\text{Hz}$) an `A2` und `A3`
- **PPG-Anschluss (`J10`):** 3-Pin gewinkelte Stiftleiste (`A1`, `+3V3`, `GND`) für externen optischen Pulssensor

#### ADC-Pinbelegung Shield v4 (`J4`)
| Pin | Signal | Beschreibung |
| :---: | :--- | :--- |
| **`A0`** | **EKG (`Out`)** | Analog verstärkte Einthoven-Ableitung I (`LA − RA`), zentriert um `VG = 1,65 V` |
| **`A1`** | **PPG (`J10`)** | Optischer Pulssensor (PPG) |
| **`A2`** | **Kontakt Rechts (`RE`)** | Gefilterte DC-Spannung vor `C1` (rechter Arm) |
| **`A3`** | **Kontakt Links (`LE`)** | Gefilterte DC-Spannung vor `C2` (linker Arm) |

#### Berechnung der Elektroden-Übergangswiderstände (`A2` & `A3`)
> [!IMPORTANT]
> Die DC-Kontaktwiderstandsmessung über `A2`/`A3` ist **nur im `PASSIV`-Modus** der Elektroden gültig. Im `AKTIV`-Modus entkoppelt der `MCP6041`-Impedanzwandler den Hautwiderstand vom Kabel und treibt die Leitung auf seine eigene virtuelle Masse. Empfohlener Ablauf: Hautkontakt zuerst in **`PASSIV`** prüfen, danach bei 50-Hz-Kabelstörungen auf **`AKTIV`** umschalten.

**Schaltungsparameter:** `VG = 1,65 V`, `R_VG1 = 100 kΩ`, `R_EL3 = R_EL4 = 10 MΩ`, Brückenwiderstand im Band `R_BR = 10 MΩ`.

1. **Tatsächliche Spannung am `REF`-Knoten:**
   $$U_{\text{REF}} = V_G - 0{,}01 \cdot (U_{\text{A2}} + U_{\text{A3}})$$
   *(typisch `1,62 – 1,63 V`)*

2. **Haut-Übergangswiderstand pro Arm** (paralleler `10 MΩ`-Brückenwiderstand bereits herausgerechnet):
   $$R_{\text{Elektrode,R}} = 10\,\text{M}\Omega \cdot \frac{U_{\text{REF}} - U_{\text{A2}}}{2\,U_{\text{A2}} - U_{\text{REF}}}, \qquad R_{\text{Elektrode,L}} = 10\,\text{M}\Omega \cdot \frac{U_{\text{REF}} - U_{\text{A3}}}{2\,U_{\text{A3}} - U_{\text{REF}}}$$

#### 4-Stufen-Statusdiagnose (UI-Ampel)
| Spannung `U_A2` / `U_A3` | Berechneter Widerstand | Status | Bedeutung / UI-Anzeige |
| :--- | :---: | :--- | :--- |
| `< 0,20 V` (`~0,0 V`) | `null` | `NO_CABLE` | Kein Kabel angeschlossen oder Kabelbruch (keine `10 MΩ`-Brücke) |
| `0,60 – 0,95 V` (`~0,82 V`) | `∞` | `NO_CONTACT` | Band angesteckt, kein Hautkontakt (nur `10 MΩ`-Brücke) |
| `0,95 – 1,45 V` | `~1 – 10 MΩ` | `POOR` / `MEDIUM` | Schlechter / trockener Hautkontakt (gelb/orange) |
| `> 1,45 V` (ideal `1,55 – 1,62 V`) | `< 1 MΩ` (`< 300 kΩ`) | `GOOD` | Guter Hautkontakt (grün) |
| `~1,62 – 1,63 V` | `≈ 0 Ω` | `SHORT` | Kurzschluss zwischen beiden Nieten (nützlich als Hardware-Selbsttest) |

#### Referenz-Implementierung (JavaScript / p5.js)
```javascript
/**
 * Berechnet Elektroden-Übergangswiderstand und Status aus gemittelten DC-Spannungen (in Volt).
 * Empfehlung: uA2 und uA3 vorher über 0,5 - 1,0 s mitteln (Vielfaches von 20 ms gegen 50-Hz-Restbrummen).
 */
function evaluateElectrodeContact(uA2, uA3, vg = 1.65) {
  const uRef = vg - 0.01 * (uA2 + uA3);

  function evalSide(u) {
    if (u < 0.20) {
      return { rOhm: null, status: "NO_CABLE", label: "Kein Kabel" };
    }
    const denom = 2.0 * u - uRef;
    if (denom <= 0.02) {
      return { rOhm: Infinity, status: "NO_CONTACT", label: "Kein Hautkontakt" };
    }
    const rOhm = 10e6 * Math.max(0, uRef - u) / denom;
    if (rOhm < 500e3) {
      return { rOhm, status: "GOOD", label: "Gut" };
    } else if (rOhm < 2e6) {
      return { rOhm, status: "MEDIUM", label: "Mittel" };
    } else {
      return { rOhm, status: "POOR", label: "Schlecht" };
    }
  }

  return {
    uRef,
    right: evalSide(uA2), // A2 = Rechter Arm (RE)
    left:  evalSide(uA3), // A3 = Linker Arm (LE)
  };
}
```

> **Hinweis zur Anzeige:** Bei sehr gutem Kontakt (`U > 1,58 V`, also `< 250 kΩ`) wird der Zähler `uRef - u` sehr klein gegenüber dem ADC-Rauschen. Dort **`< 250 kΩ`** oder die Ampelstufe anzeigen statt stark schwankender kΩ-Zahlen.

---

### 3.2 3-Kanal-Einthoven-Shield (`Hardware/Amplifier/3_Channel/` – `diy-ecg-einthoven-3ch` v1.0)
Direct-to-Digital-Variante ohne analoge Differenzstufe; Ableitungen werden in Software gebildet.

#### ADC-Pinbelegung (`J4`)
| Pin | Signal | Hardware-Stufe |
| :---: | :--- | :--- |
| **`A0`** | **`RA`** (Rechter Arm) | Hochpass `0,48 Hz` (`33 nF / 10 MΩ`), Gain `101` (`100 kΩ / 1 kΩ`), Tiefpass `48 Hz` (`33 nF`) + `1,6 kHz` (`1 kΩ / 100 nF`) |
| **`A1`** | **`LA`** (Linker Arm) | identisch zu `RA` |
| **`A2`** | **`LL`** (Linkes Bein) | identisch zu `RA` |
| **`A3`** | **`PPG`** (`J10`) | Optischer Pulssensor (PPG) |
| **`A4`** | **`VG`** | Virtual Ground (`1,65 V`, Kontroll-/Referenzkanal) |

#### Ableitungen & Kalibrierung in Software
```javascript
// Einthoven-Ableitungen (in Volt oder ADC-Counts; VG kürzt sich automatisch heraus):
const leadI   = la - ra; // A1 - A0
const leadII  = ll - ra; // A2 - A0
const leadIII = ll - la; // A2 - A1  (Prüfsumme: leadII === leadI + leadIII)

// Goldberger-Ableitungen (augmented limb leads):
const aVR = ra - 0.5 * (la + ll);
const aVL = la - 0.5 * (ra + ll);
const aVF = ll - 0.5 * (ra + la);

// Kalibrierung auf Körperspannung in mV (Gain = 101 → 1 mV Körper = 101 mV am ADC):
// mV_body = (u_diff_V / 101.0) * 1000.0
```

- **Kontaktprüfung beim 3-Kanal-Shield:** Kein DC-Kontaktcheck über Mittelwert möglich, da `A0`–`A2` hinter den Koppelkondensatoren `C_HP1..3` (`33 nF`) liegen (DC-Mittelwert immer `≈ VG`). Stattdessen pro Kanal:
  1. **50-Hz-Amplitude** (z. B. Goertzel-Filter bei `50 Hz`, besonders empfindlich im `PASSIV`-Modus)
  2. **Clipping-/Rail-Detektion** (dauerhaft nahe `0 V` oder `3,3 V` bei abgefallener Elektrode)

---

### 3.3 Aktive/Passive Elektrode (`Hardware/Electrode/` – `diy-ecg-active-electrode-tht` v2.0)
- **Formfaktor:** Inverted-T-PCB (`35,6 × 40,0 mm`), direkt am Handgelenksband getragen
- **Impedanzwandler:** **MCP6041** (DIP-8) als Unity-Gain-Buffer, versorgt über **CR1220** `3 V`-Knopfzelle (`R_OUT = 100 Ω`)
- **Hautkontakt:** 2× Ag/AgCl-Druckknöpfe pro Band (`SIG` + `REF`) über `3,5 mm`-Schraubklemme (`OSTTE020161`) mit festem **`10 MΩ`-Brückenwiderstand (`R_BR`)** zwischen `SIG` und `REF`
- **Ausgang:** **Same Sky RCJ-012** RCA-Buchse
- **Betriebsart-Schalter:** Vertikaler SPDT-Schiebeschalter (`SS12D00G3`, `2,54 mm`-Raster) zwischen **`PASSIV`** (Direkt-Bypass) und **`AKTIV`** (gepuffert über `MCP6041`)

---

## 4. Backend (`UnoQ-Backend/` – Arduino Uno Q)

Architekturprinzip: Das Backend ist eine kleine, stabile Arduino App, die **keine Signalverarbeitung** durchführt, sondern Rohsamples per Bridge/RPC von der MCU abholt und unverändert über Socket.IO an den Browser weiterreicht.

### 4.1 MCU-Sketch (`UnoQ-Backend/sketch/sketch.ino`)
- **Basistakt & Pro-Kanal-Sampling:** Zephyr `k_timer` + Semaphore (`k_sem`) mit festem **`BASE_TICK_HZ = 1000`** (`SAMPLE_INTERVAL_US = 1000` µs → `1000 Hz` maximale interne Abtastrate), max. `4` gleichzeitig aktive Kanäle (`MAX_CHANNELS = 4`), **14-Bit ADC** (`0..16383`), MCU-Ringpuffer `RING_SIZE = 800`, max. `80` Samples/Frame (`MAX_FRAME_SAMPLES`, passt in das 256-Byte-Bridge-Limit: `1 + 4 + 80×3 = 245 Bytes`).
- **Individuelle Abtastrate (`fa`) & MCU-Averaging (`avg`) pro Kanal (`A0..A5`):**
  - Jeder Pin `0..5` besitzt eine eigene interne Abtastrate **`fa`** (`1..1000 Hz`, gerundet auf ganzzahligen Teiler `sample_div = round(1000 / fa)`) und einen Boxcar-Mittelungsfaktor **`avg`** (`1..10000`, *Integrate & Dump* mit Rundung).
  - Effektive Übertragungsrate auf der Bridge: **`outputRateHz = fa / avg`**.
  - **Standardwerte (rückwärtskompatibel):** `fa = 200 Hz`, `avg = 1` (wenn ein Sketch nur `channels: [0, 2, 3]` übergibt).
  - **Signaltheoretische Praxiswerte (Shield v4):**
    - **`A0` (EKG):** `fa = 1000 Hz`, `avg = 5` → **`200 Hz`** Ausgabe (+7 dB Oversampling-SNR, Anti-Aliasing bis 500 Hz, nur −0,55 dB Dämpfung bei 40 Hz).
    - **`A2`/`A3` (DC-Kontakt):** `fa = 200 Hz`, `avg = 40` → **`5 Hz`** Ausgabe (`200 ms` = exakt `10` volle 50-Hz-Perioden → exakte 50-Hz-Nullstelle; niedrige `fa` begrenzt zudem den ADC-Sample-&-Hold-Laststrom an `R_EL5/6 = 3,3 MΩ`).
    - **Bridge-Entlastung:** Reduziert die Gesamtrate von `600 Samples/s` auf **`210 Samples/s`** (**−65 %**).
- **DAC (optionales Testsignal):** `A0`/`A1` (`DAC0`/`DAC1`, 12-Bit) können Sinus, Rechteck oder Dreieck im 1000-Hz-Basistakt ausgeben; jeder Pin ist entweder ADC-Eingang oder DAC-Ausgang (nie beides gleichzeitig).
- **RPC-Schnittstelle (`Bridge.provide`, ausschließlich `int`/`float`/`bool`-Parameter wegen Bridge-Marshaling):**
  - `adc_set_channel_config(pin, fa_hz, avg)` → setzt `fa` und `avg` für Pin `0..5` und liefert das tatsächlich eingestellte `applied_fa_hz` zurück (`-1` bei ungültigem Pin)
  - `adc_set_channels(pin_mask)` → wählt aktive Pins `A0..A5` (max. 4 Bits; Tag `0..3` in aufsteigender Pin-Reihenfolge) und setzt Ringpuffer sowie Kanal-Akkumulatoren zurück
  - `adc_set_reference(volts)` → interne Referenz (`2,5 / 2,05 / 1,8 / 1,5 V`)
  - `adc_get_frame()` → liefert MsgPack-Binary-Frame
  - `dac_set_waveform(channel, waveform_type, freq_hz, amplitude)` / `dac_off(channel)`
  - `digital_write(pin, value)` / `digital_read(pin)` / `pin_mode(pin, mode)` (`0 = INPUT` / Hi-Z, `1 = OUTPUT`, `2 = INPUT_PULLUP`) – u. a. zum Schalten von `D2`/`D3` zwischen `GND` und `Hi-Z` für die Elektrodenkontaktmessung
- **Binäres Frame-Format (Little-Endian, unverändert):**
  `[uint8 count][uint32 t0_ms][count × (uint16 tagged_value + uint8 dt_ms)]`
  mit `tagged_value = (channel_index << 14) | (adc_value & 0x3FFF)` (Bits 15–14 = Kanal-Tag `0..3`, Bits 13–0 = 14-Bit-ADC-Wert).

### 4.2 Linux-MPU-Relay (`UnoQ-Backend/python/main.py`)
- Pollt `adc_get_frame()` alle **`50 ms`** (`POLL_INTERVAL_S = 0.05` → 20 Hz Batching) über `arduino_q_bridge_rpc.py` und sendet `adc_frame` / `adc_delta` per Socket.IO auf **`http://127.0.0.1:7000`**.
- `configure_adc` akzeptiert rückwärtskompatibel sowohl reine Pin-Listen (`{"channels": [0, 2, 3]}`) als auch Pro-Kanal-Objekte (`{"channels": [{"pin": 0, "fa": 1000, "avg": 5}, ...]}`) und liefert neben `channels` auch `config` (`[{pin, fa, avg, outputRateHz}, ...]`) zurück.
- **Wichtige CORS-Regel:** `WebUI(cors_origins="")` wird **bewusst** ohne `assets_dir_path` und mit leerem `cors_origins` instanziiert. Dadurch wird die äußere FastAPI-`CORSMiddleware` deaktiviert, sodass nur `fastapi_socketio` CORS-Header setzt (sonst entstehen doppelte `Access-Control-Allow-Origin`-Header, die der Browser im p5.js Web Editor ablehnt).

---

## 5. Frontend (`p5js-Frontend/`)

### 5.1 Architektur & Dateien
Klassische (nicht-modulare) p5.js-Skripte mit gemeinsamem Top-Level-Scope, geladen über `index.html`:

| Datei | Aufgabe |
| :--- | :--- |
| `index.html` | Einstiegspunkt, lädt `p5.js`, `socket.io` und alle Projekt-Skripte |
| `transport.js` | Socket.IO-WebSocket (`http://127.0.0.1:7000`, `transports: ["websocket"]`), 16-Bit Self-Tagged-Decoder & Zeitachsen-Rekonstruktion (`adc_frame` / `adc_delta`) |
| `adc_channel.js` | `AdcChannel` (Pub/Sub pro Kanal) und `setupADC({ channels, bufferSize })` |
| `ring_buffer.js` | $\mathcal{O}(1)$-Ringpuffer mit Zero-Allocation-`forEach()` für das Plotting |
| `filters.js` | `FilterChain`, Biquad-Filter (Direct Form I, RBJ-Formeln: HP, TP, Notch mit `stage.f0`), `makeMovingAverage(windowSize)` und `makeAdaptive(fs)` (2s-Fenster mit monotonen Deques, 250 ms Refraktärzeit; `stage.smoothingEnabled` trennt Glättung von BPM/Polarität/Threshold) |
| `plotting.js` | 2-Pass Auto-Scale-Plotting über den nativen HTML5-Canvas-Kontext (`drawingContext`, `ctx.lineWidth = STROKE_WEIGHT`, optionale `strokeColor`) |
| `adc0_scope_demo.js` | Haupt-Sketch: Konfigurations-Konstanten, `setup()`, `draw()`, `ecgRawToMv()`, `makeDcAverager()` und `evaluateElectrodeContact()` |
| `ui.js` | DOM-Buttons (`Lead I/II/III`, `BPM & Threshold`-Checkbox, `Pause`, `CSV`, `Screenshot`, 5 Filter-Buttons), HUD-Boxen, vorgerendertes EKG-Raster (`createEcgGrid`) und Export-Dateinamen (`Lead_<I|II|III>_<Filter>_<YYYYMMDD_HHMMSS>.png/.csv`) |

### 5.2 Aktuelle Konfiguration (Shield v4)
- **Aktive Kanäle (über `setupADC` mit Pro-Kanal-`fa` & `avg`):**
  - `A0` (EKG): `fa = 1000 Hz`, `avg = 5` → **`200 Hz`** Ausgabe, `BUFFER_SIZE = 800` (4 s).
  - `A2` (Kontakt Rechts `RE`): `fa = 200 Hz`, `avg = 40` → **`5 Hz`** Ausgabe (`200 ms` MCU-Boxcar = 10 volle 50-Hz-Perioden).
  - `A3` (Kontakt Links `LE`): `fa = 200 Hz`, `avg = 40` → **`5 Hz`** Ausgabe.
- **Kalibrierung:** `ADC_MAX = 16383`, `V_REF_V = 3.3`, `VG_V = 1.65`, `ECG_GAIN = 210` → `min`/`max`/`dif` und CSV `value_mv` zeigen Körperspannung in `mV`.
- **Standard-Filter beim Start:** `HP 1.0 Hz`, `TP 30 Hz`, `Notch 50 Hz (Q = 3.0)` aktiv; `Avg (4)` und `Adaptiv`-Glättung standardmäßig aus (BPM/Polarität/Threshold laufen trotzdem immer mit).
- **Elektrodenkontakt (`A2`/`A3` + `D2`/`D3`):** `200 ms` MCU-Mittelung (`avg = 40` @ `200 Hz`) + `2`-Sample-Glättung im Browser (`400 ms` = 20 volle 50-Hz-Perioden) → Widerstand in `kΩ` (`< 250 kΩ` bei sehr gutem Kontakt) + 4-Stufen-Ampel + DC-Spannung in `mV`. Die Kontakt-HUD-Box ist als **Toggle-Button** klickbar: aktiv zieht `D2`/`D3` auf `GND` (`OUTPUT LOW`), inaktiv schaltet `D2`/`D3` hochohmig (`INPUT` / Hi-Z) und graut die Anzeige aus.

### 5.3 Signalverarbeitungs-Richtlinien
- **DC-Kontaktmittelung (`A2`/`A3`):** Immer über ein ganzzahliges Vielfaches von **`20 ms`** mitteln (z. B. `500 ms` oder `1000 ms`), damit sich 50-Hz-Restbrummen vollständig herausmittelt.
- **EKG-Filterung (`A0`):** `50 Hz`-Notch-Filter (IIR-Biquad) gegen Netzbrummen, Hochpass (`0,5–1,0 Hz`) gegen Baseline-Drift und Tiefpass (`30–40 Hz`) gegen Muskelrauschen (EMG).

### 5.4 Wichtige Performance- & Browser-Regeln (Arduino Uno Q / QRB2210)
- **Kein direktes `redraw()` im WebSocket-Handler (`attachFilter`):** Führt in p5.js 2.x zu TCP/WebSocket-Backlog (Sekunden-Lag). Stattdessen `frameRate(20)` + Dirty-Flag `needsRedraw = true` verwenden (senkt CPU-Last auf dem QRB2210 von ~100 % auf ~50 % ohne Lag).
- **Keine DOM-Aufrufe in `draw()`:** Kein `position()` (nur in `setup()` + `windowResized()`), kein `checkbox.checked()` (gecacht in `bpmEnabled`).
- **Keine doppelte Deque-Berechnung:** BPM/Threshold/Polarität laufen in derselben `makeAdaptive`-Instanz über `smoothingEnabled`.
- **Canvas-Performance:** `ctx.lineWidth` statt `strokeWeight()` in `plotting.js`; EKG-Raster einmalig in `createGraphics()` (`gridGfx`) vorrendern.
- **Netzwerk & Web Editor:** Immer `127.0.0.1` statt `localhost` verwenden (Firefox Mixed-Content-Ausnahme) und **keine** `?v=...`-Query-Strings an `<script>`-Tags in `index.html` (Kompatibilität mit dem p5.js Web Editor).

---

## 6. Lehrmaterial (`Documentation/`)

Vier eigenständige Reveal.js-Präsentationen (direkt im Browser zu öffnen):
- `Documentation/vorlesung_folien.html` – Einführung (Arduino Uno Q, `UnoQ_Scope_for_p5js` & p5.js-EKG-Monitor)
- `Documentation/vorlesung_folien_fortgeschrittene.html` – Deep-Dive DSP/Code (AMP-Architektur, Bit-Framing, Biquad-DSP & monotone Deques)
- `Documentation/vorlesung_folien_performance.html` – Performance (Batching, 20 Hz vs. 60 FPS, Dirty-Flag, Canvas 2D vs. WebGL/WebGPU)
- `Documentation/vorlesung_folien_plotting.html` – Daten-Handling (`RingBuffer` & 2-Pass-Plotting)

---

## 7. Offene TODOs (Schicht-übergreifend)

- [x] Individuelle Sampling-Raten (`fa`) & MCU-Averaging (`avg`) pro ADC-Kanal in `UnoQ-Backend/sketch/sketch.ino`, `UnoQ-Backend/python/main.py` und `p5js-Frontend/adc_channel.js` (Basistakt `1000 Hz`: `A0` @ `1000 Hz / 5 = 200 Hz`, `A2`/`A3` Kontakt @ `200 Hz / 40 = 5 Hz` → −65 % Bridge-Last).
- [ ] Optional: PPG-Kanal (`A1`) als zweiten Plot im Frontend ergänzen.
- [ ] Optional: Software-Modus für das 3-Kanal-Einthoven-Shield (`A0=RA`, `A1=LA`, `A2=LL`, Berechnung Lead I/II/III + Goldberger).
