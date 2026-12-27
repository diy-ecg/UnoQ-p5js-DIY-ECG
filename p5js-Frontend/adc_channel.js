"use strict";

/**
 * Per-channel ADC objects with a minimal publish/subscribe interface, plus
 * the one-time RPC call that configures the MCU (via the Python relay).
 *
 * Each active channel gets its own AdcChannel instance so that filter
 * state (registered via onData) lives in a separate closure per channel --
 * there is no code path by which two channels' state could mix.
 *
 * Classic (non-module) script: shares the top-level scope with the other
 * files. `socket` comes from transport.js -- connectBackend() must run
 * before setupADC() is called. `RingBuffer` comes from ring_buffer.js.
 */

// pin index (0..5 for A0..A5) -> AdcChannel, e.g. adc[2] for A2 -- this is
// what setupADC() returns and what sketch.js normally uses.
let activeAdcChannels = {};

// tag index (0..3, position among the currently active channels) ->
// AdcChannel -- this is what transport.js uses internally to demultiplex
// incoming frames. Tag index order matches sketch.ino's assignment:
// ascending pin order among the active channels (see concept doc §2/§3).
let activeAdcChannelOrder = [];

class AdcChannel {
  constructor(id, bufferSize, config = null) {
    this.id = id;
    this.buffer = new RingBuffer(bufferSize);
    this.fa = config ? config.fa : 200;
    this.avg = config ? config.avg : 1;
    this.outputRateHz = config ? config.outputRateHz : this.fa / this.avg;
    this.listeners = [];
  }

  onData(fn) {
    this.listeners.push(fn);
  }

  // Called internally by transport.js when a frame is demultiplexed --
  // never call this directly from a sketch.
  _dispatch(samples, timestamps) {
    this.listeners.forEach((fn) => fn(samples, timestamps));
  }
}

/**
 * One-time ADC configuration, normally called once from setup().
 * options.channels: up to 4 entries, each either a pin index (0..5 for A0..A5,
 *   using defaults fa=200 Hz, avg=1) or a config object
 *   { pin, fa, avg, bufferSize? } where `fa` is the internal MCU sample rate
 *   (1..1000 Hz, snapped to an integer divisor of the 1000 Hz master tick) and
 *   `avg` is the MCU boxcar-averaging factor (outputRateHz = fa / avg).
 * options.bufferSize: default ring buffer size per channel, in samples.
 * Returns a promise resolving to { pinIndex: AdcChannel, ... }.
 */
function setupADC({ channels, bufferSize }) {
  const perPinBufferSize = {};
  const payloadChannels = channels.map((entry) => {
    if (typeof entry === "object" && entry !== null) {
      if (entry.bufferSize) perPinBufferSize[entry.pin] = entry.bufferSize;
      return {
        pin: entry.pin,
        fa: entry.fa !== undefined ? entry.fa : 200,
        avg: entry.avg !== undefined ? entry.avg : 1,
      };
    }
    return entry;
  });

  return new Promise((resolve, reject) => {
    socket.emit("configure_adc", { channels: payloadChannels });
    socket.once("configure_adc_response", (result) => {
      if (!result || result.error) {
        reject(new Error((result && result.error) || "configure_adc failed"));
        return;
      }
      const configByPin = {};
      if (Array.isArray(result.config)) {
        result.config.forEach((cfg) => {
          configByPin[cfg.pin] = cfg;
        });
      }
      activeAdcChannels = {};
      activeAdcChannelOrder = [];
      result.channels.forEach((pinIndex) => {
        const size = perPinBufferSize[pinIndex] || bufferSize;
        const channel = new AdcChannel(pinIndex, size, configByPin[pinIndex] || null);
        activeAdcChannels[pinIndex] = channel;
        activeAdcChannelOrder.push(channel);
      });
      resolve(activeAdcChannels);
    });
  });
}

/**
 * Sets a digital pin (D0..D21) as OUTPUT and drives it HIGH (true) or LOW (false / GND).
 */
function digitalWrite(pin, value) {
  return new Promise((resolve, reject) => {
    socket.emit("digital_write", { pin, value: Boolean(value) });
    socket.once("digital_write_response", (result) => {
      if (!result || result.error) {
        reject(new Error((result && result.error) || "digital_write failed"));
        return;
      }
      resolve(Boolean(result.ok));
    });
  });
}

/**
 * Sets a digital pin's mode: "input" (high-Z), "output", or "input_pullup".
 */
function setPinMode(pin, mode) {
  return new Promise((resolve, reject) => {
    socket.emit("pin_mode", { pin, mode });
    socket.once("pin_mode_response", (result) => {
      if (!result || result.error) {
        reject(new Error((result && result.error) || "pin_mode failed"));
        return;
      }
      resolve(Boolean(result.ok));
    });
  });
}
