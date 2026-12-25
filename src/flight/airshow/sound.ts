import { MathUtils } from "three";
import type { Routine } from "./routine";

// One looping noise source feeds the spray and the two passing wingmen.
// All sound runs through the game's volume, mute and pause controls.
export function showSound(output: GainNode) {
  const ctx = output.context;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
  const air = ctx.createBufferSource();
  air.buffer = buffer;
  air.loop = true;
  air.start();
  const motor = ctx.createOscillator();
  motor.type = "triangle";
  motor.start();
  function layer(input: AudioNode, type: BiquadFilterType, frequency: number) {
    const filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner();
    gain.gain.value = 0;
    filter.frequency.value = frequency;
    filter.type = type;
    input.connect(filter).connect(gain).connect(pan).connect(output);
    return {
      mix(strength: number, direction = 0, hz = frequency) {
        gain.gain.setTargetAtTime(strength, ctx.currentTime, 0.045);
        pan.pan.setTargetAtTime(direction, ctx.currentTime, 0.065);
        filter.frequency.setTargetAtTime(hz, ctx.currentTime, 0.1);
      },
      dispose() {
        filter.disconnect();
        gain.disconnect();
        pan.disconnect();
      },
    };
  }
  const spray = layer(air, "bandpass", 3600),
    servo = layer(motor, "lowpass", 840);
  const left = layer(air, "lowpass", 470),
    right = layer(air, "lowpass", 550);
  const latch = ctx.createGain(),
    body = ctx.createBiquadFilter();
  body.type = "bandpass";
  body.frequency.value = 1190;
  latch.gain.value = 0;
  air.connect(body).connect(latch).connect(output);
  let moving = false,
    revision = -1;
  const { smoothstep: ss } = MathUtils;
  return {
    update(r: Routine) {
      const closing = r.act === 0 && r.phase === 1 && r.canopy < 1;
      const gear = r.gear > 0 && r.gear < 1;
      if (revision === r.revision && moving && !gear && !closing) {
        const t = ctx.currentTime;
        for (const delay of [0, 0.104]) {
          latch.gain.setValueAtTime(0.19, t + delay);
          latch.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.043);
        }
      }
      revision = r.revision;
      moving = closing || gear;
      motor.frequency.setTargetAtTime(
        closing ? 327 + 130 * r.canopy : 134 + 29 * r.gear,
        ctx.currentTime,
        0.05,
      );
      servo.mix(closing ? 0.023 : gear ? 0.015 : 0);
      spray.mix(r.act === 2 ? 0.045 * (1 - ss(r.y, 5, 12)) : 0);
      const b = r.formation,
        split = ss(b, 14, 19),
        level = ss(b, 0, 1) * (1 - ss(b, 16, 20));
      left.mix(level * 0.19, -0.24 - 0.72 * split, 630 - 355 * split);
      right.mix(
        level * 0.19 * ss(b, 4, 6),
        0.24 + 0.72 * split,
        495 - 280 * split,
      );
    },
    dispose() {
      air.stop();
      motor.stop();
      air.disconnect();
      motor.disconnect();
      body.disconnect();
      latch.disconnect();
      for (const layer of [spray, servo, left, right]) layer.dispose();
    },
  };
}
