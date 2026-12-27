"use strict";

// ---------------------------------------------------------------------
// Konfiguration (alle Parameter zentral an einer Stelle änderbar)
// ---------------------------------------------------------------------
const ECG_FA_HZ = 1000; // Interne MCU-Abtastrate für A0 (EKG), Basistakt = 1000 Hz
const ECG_AVG = 5; // 5-fach Oversampling -> 1000 / 5 = 200 Hz Übertragungsrate
const ADC_RATE_HZ = ECG_FA_HZ / ECG_AVG; // Effektive EKG-Rate im Browser (200 Hz)

const CONTACT_FA_HZ = 200; // Interne MCU-Abtastrate für A2/A3 (niedriger S&H-Strom bei 3,3 MΩ)
const CONTACT_AVG = 40; // 40 Samples @ 200 Hz = 200 ms (10 volle 50-Hz-Perioden) -> 5 Hz Übertragungsrate
const CONTACT_AVG_SAMPLES = 2; // Zusätzliche Glättung im Browser: 2 × 200 ms = 400 ms (20 volle 50-Hz-Perioden)
const CONTACT_PIN_RE = 2; // Digital-Pin D2: Pull-Down nach GND für Kontaktmessung RE (A2)
const CONTACT_PIN_LE = 3; // Digital-Pin D3: Pull-Down nach GND für Kontaktmessung LE (A3)

const ADC_MAX = 16383; // 14-Bit ADC (0..16383)
const V_REF_V = 3.3; // Betriebsspannung Arduino Uno Q in Volt
const V_REF_MV = V_REF_V * 1000; // 3300 mV
const VG_V = V_REF_V / 2; // Virtual Ground = 1.65 V
const ECG_GAIN = 210; // Verstärkungsfaktor des analogen EKG-Verstärkers (für mV am Körper)
const BUFFER_SIZE = 800; // 4 Sekunden Sichtfenster bei 200 Hz

const HP_FREQ_HZ = 1.0; // Grenzfrequenz des Hochpassfilters in Hz (z.B. 0.5–1.0 für EKG, 2.0 gegen Drift)
const LP_FREQ_HZ = 30; // Grenzfrequenz des Tiefpassfilters in Hz
const NOTCH_FREQ_HZ = 50; // Sperrfrequenz des Notch-Filters in Hz (50 Hz Europa, 60 Hz USA)
const NOTCH_Q = 3.0; // Güte des 50-Hz-Notch-Filters (3.0 = wenig Nachschwingen, 10.0 = sehr schmal)
const AVG_WINDOW = 4; // Fensterbreite (Samples) für den gleitenden Mittelwertfilter
const STROKE_WEIGHT = 2; // Strichstärke der EKG-Linie (1, 2 oder 3)

// ---------------------------------------------------------------------
// Gemeinsamer Programmzustand (auch genutzt von ui.js & filters.js)
// ---------------------------------------------------------------------
let adc;
let paused = false; // attachFilter() (filters.js) prüft dieses Flag
let needsRedraw = true; // Dirty-Flag: Zeichnen nur, wenn neue Daten vorliegen
let bpmEnabled = true; // Gecachter Checkbox-Zustand (vermeidet DOM-Abfragen in draw())
let contactCheckEnabled = true; // Elektrodenkontakt-Messung aktiv (D2/D3 = GND) oder aus (D2/D3 = Hi-Z)
let selectedLead = "I"; // Aktuell gewählte Ableitung ("I", "II" oder "III")

let filterChain;
let hpStage;
let lpStage;
let notchStage;
let avgStage;
let adaptiveStage;
let dcAvgA2;
let dcAvgA3;

let mainCanvas;
let gridGfx;

// ---------------------------------------------------------------------
// p5.js Lebenszyklus: setup(), draw(), windowResized()
// ---------------------------------------------------------------------
async function setup() {
  mainCanvas = createCanvas(1250, 550);

  // Drosselt die Zeichenschleife auf 20 FPS (passend zur 20-Hz-Paketrate von adc_delta)
  // und entkoppelt das Zeichnen vom WebSocket-Empfang (verhindert Paket-Stau / Lag).
  frameRate(20);

  connectBackend();

  gridGfx = createEcgGrid(width, height);
  setupUi();

  // 3 Kanäle mit individueller Abtastrate & MCU-Averaging:
  // A0 (EKG): 1000 Hz / 5 = 200 Hz; A2/A3 (Kontakt RE/LE): 200 Hz / 40 = 5 Hz
  adc = await setupADC({
    channels: [
      { pin: 0, fa: ECG_FA_HZ, avg: ECG_AVG },
      { pin: 2, fa: CONTACT_FA_HZ, avg: CONTACT_AVG },
      { pin: 3, fa: CONTACT_FA_HZ, avg: CONTACT_AVG },
    ],
    bufferSize: BUFFER_SIZE,
  });

  hpStage = makeHighpass(HP_FREQ_HZ, ADC_RATE_HZ);
  lpStage = makeLowpass(LP_FREQ_HZ, ADC_RATE_HZ);
  notchStage = makeNotch(NOTCH_FREQ_HZ, ADC_RATE_HZ, NOTCH_Q);
  avgStage = makeMovingAverage(AVG_WINDOW);
  adaptiveStage = makeAdaptive(ADC_RATE_HZ);

  // Beim Programmstart sind Average und die adaptive Glättung deaktiviert
  avgStage.enabled = false;
  adaptiveStage.smoothingEnabled = false;

  // Reihenfolge für A0 (EKG): HP -> TP -> Notch -> Average -> Adaptiv (inkl. BPM-Detektor)
  filterChain = new FilterChain()
    .add(hpStage)
    .add(lpStage)
    .add(notchStage)
    .add(avgStage)
    .add(adaptiveStage);

  setupFilterToggleButtons();
  positionButtons();

  // A0 mit EKG-Filterkette
  attachFilter(adc[0], filterChain);

  // A2 (RE) und A3 (LE): bereits auf der MCU über 200 ms (10×50 Hz) gemittelt (5 Hz),
  // hier zusätzlich über 2 Werte (400 ms) geglättet für ruhige Widerstandsanzeige
  dcAvgA2 = makeDcAverager(CONTACT_AVG_SAMPLES);
  dcAvgA3 = makeDcAverager(CONTACT_AVG_SAMPLES);
  adc[2].onData((samples) => {
    if (!paused && contactCheckEnabled) dcAvgA2.pushBatch(samples);
  });
  adc[3].onData((samples) => {
    if (!paused && contactCheckEnabled) dcAvgA3.pushBatch(samples);
  });

  // D2/D3 beim Start entsprechend contactCheckEnabled schalten (GND vs. Hi-Z)
  await setContactCheckEnabled(contactCheckEnabled);
}

/**
 * Aktiviert oder deaktiviert die DC-Elektrodenkontaktmessung über D2 und D3:
 * - aktiv (true):  D2 & D3 als OUTPUT LOW (GND) -> Pull-Downs aktiv
 * - inaktiv (false): D2 & D3 als INPUT (Hi-Z)   -> Pull-Downs hochohmig abgekoppelt
 */
async function setContactCheckEnabled(enabled) {
  contactCheckEnabled = Boolean(enabled);
  if (contactCheckEnabled) {
    if (dcAvgA2) dcAvgA2.reset();
    if (dcAvgA3) dcAvgA3.reset();
    try {
      await digitalWrite(CONTACT_PIN_RE, false);
      await digitalWrite(CONTACT_PIN_LE, false);
    } catch (err) {
      console.error("[contact] D2/D3 -> GND fehlgeschlagen:", err);
    }
  } else {
    try {
      await setPinMode(CONTACT_PIN_RE, "input");
      await setPinMode(CONTACT_PIN_LE, "input");
    } catch (err) {
      console.error("[contact] D2/D3 -> INPUT (Hi-Z) fehlgeschlagen:", err);
    }
  }
  needsRedraw = true;
}

function draw() {
  if (!needsRedraw) return;
  needsRedraw = false;

  image(gridGfx, 0, 0);

  const range = adc && adc[0] ? plotGraph(adc[0].buffer, 0, 1, "#000000") : null;
  drawThresholdLine(range);
  drawStatusHud(range);
}

function windowResized() {
  positionButtons();
  needsRedraw = true;
}

// ---------------------------------------------------------------------
// Signal- & Elektrodenkontakt-Auswertung (Shield v4)
// ---------------------------------------------------------------------
function ecgRawToMv(rawVal) {
  return ((rawVal / ADC_MAX) * V_REF_MV) / ECG_GAIN;
}

function makeDcAverager(windowSize) {
  const buf = new Float64Array(windowSize);
  let idx = 0;
  let count = 0;
  let sum = 0;
  return {
    pushBatch(samples) {
      for (let i = 0; i < samples.length; i++) {
        const x = samples[i];
        if (count < windowSize) {
          buf[idx] = x;
          sum += x;
          count++;
        } else {
          sum = sum - buf[idx] + x;
          buf[idx] = x;
        }
        idx = (idx + 1) % windowSize;
      }
    },
    meanRaw() {
      return count > 0 ? sum / count : null;
    },
    reset() {
      idx = 0;
      count = 0;
      sum = 0;
    },
  };
}

/**
 * Berechnet Elektroden-Übergangswiderstand und Status aus gemittelten DC-Spannungen (in Volt).
 * Gemäß ECG_Hardware_Handover_p5js.md (Shield v4: VG = 1,65 V, R_Br = 10 MΩ).
 */
function evaluateElectrodeContact(uA2, uA3, vg = 1.65) {
  const uRef = vg - 0.01 * (uA2 + uA3);

  function evalSide(u) {
    if (u < 0.2) {
      return { rOhm: null, status: "NO_CABLE", label: "Kein Kabel" };
    }
    const denom = 2.0 * u - uRef;
    if (denom <= 0.02) {
      return { rOhm: Infinity, status: "NO_CONTACT", label: "Kein Kontakt" };
    }
    const rOhm = (10e6 * Math.max(0, uRef - u)) / denom;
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
    left: evalSide(uA3), // A3 = Linker Arm (LE)
  };
}
