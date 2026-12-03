import { noise, noiseBuffer, tone } from "./audio-synthesis.ts";

type Note = readonly [beat: number, midi: number, length: number];
interface Measure {
  bass: number;
  chord: readonly [number, number, number];
  melody?: readonly Note[];
}

const score: readonly Measure[] = [
  { bass: 38, chord: [50, 57, 66], melody: [[0, 62, .68], [1, 66, .52], [1.75, 69, 1.12], [3, 74, .82]] },
  { bass: 43, chord: [55, 59, 67], melody: [[0, 71, 1.42], [1.75, 69, .65], [2.75, 67, 1.02]] },
  { bass: 47, chord: [54, 59, 62], melody: [[.5, 66, .48], [1.25, 69, .6], [2, 71, 1.42]] },
  { bass: 45, chord: [52, 57, 61], melody: [[0, 69, 1.28], [1.5, 76, .64], [2.5, 73, 1.1]] },
  { bass: 38, chord: [50, 57, 66], melody: [[0, 74, 1.2], [1.5, 69, .42], [2.25, 66, .5], [3, 69, .78]] },
  { bass: 43, chord: [55, 59, 67], melody: [[0, 71, .58], [1, 74, 1.08], [2.5, 79, .64], [3.25, 76, .5]] },
  { bass: 40, chord: [52, 55, 59], melody: [[0, 76, 1.5], [1.75, 74, .48], [2.5, 71, 1.1]] },
  { bass: 45, chord: [52, 57, 61], melody: [[.5, 73, .52], [1.25, 71, .48], [2, 69, 1.3]] },
  { bass: 47, chord: [54, 59, 62] },
  { bass: 38, chord: [50, 57, 66], melody: [[1, 66, .66], [2, 74, 1.38]] },
  { bass: 43, chord: [55, 59, 67], melody: [[.5, 74, 1], [1.75, 71, .56], [2.75, 67, .92]] },
  { bass: 40, chord: [52, 55, 59], melody: [[0, 71, .62], [1, 76, .7], [2.25, 79, 1.12]] },
  { bass: 43, chord: [55, 59, 67], melody: [[0, 78, .65], [1, 74, .65], [2, 71, 1.32]] },
  { bass: 45, chord: [52, 57, 61], melody: [[0, 73, .7], [1, 76, .73], [2.25, 81, 1.5]] },
  { bass: 38, chord: [50, 57, 66], melody: [[0, 78, .56], [1, 76, .52], [2, 74, 1.62]] },
  { bass: 45, chord: [52, 57, 61] },
];

const arrangements = {
  1: { bpm: 112, strings: [0, .75, 1.5, 2, 2.75, 3.5], snare: [1, 3], timpani: [0, 2] },
  2: { bpm: 128, strings: [0, .5, 1, 1.5, 2, 2.5, 3, 3.5], snare: [.75, 1, 2.75, 3], timpani: [0, 1.5, 2, 3.5] },
  3: { bpm: 146, strings: [0, .5, 1, 1.5, 2, 2.5, 3, 3.5], snare: [.5, 1, 1.75, 2.5, 3, 3.75], timpani: [0, .75, 1.5, 2, 2.75, 3.5] },
} as const;

export type MusicStage = keyof typeof arrangements;

function hertz(key: number): number {
  return 440 * 2 ** ((key - 69) / 12);
}

function instrument(
  context: OfflineAudioContext, output: AudioNode, harmonics: number[], attack: number, release: number, vibrato?: AudioNode,
) {
  const wave = context.createPeriodicWave(new Float32Array(harmonics.length + 1), new Float32Array([0, ...harmonics]));
  return function play(key: number, at: number, duration: number, peak: number): void {
    const oscillator = context.createOscillator();
    oscillator.setPeriodicWave(wave);
    oscillator.frequency.value = hertz(key);
    vibrato?.connect(oscillator.detune);
    const gain = context.createGain();
    const onset = Math.min(attack, duration * .55);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + onset);
    gain.gain.linearRampToValueAtTime(peak * .67, at + duration);
    gain.gain.exponentialRampToValueAtTime(.0001, at + duration + release);
    oscillator.connect(gain).connect(output);
    oscillator.start(at);
    oscillator.stop(at + duration + release);
  };
}

export async function renderBattleMusic(stage: MusicStage): Promise<AudioBuffer> {
  const arrangement = arrangements[stage];
  const beat = 60 / arrangement.bpm;
  const sampleRate = 24000;
  const context = new OfflineAudioContext(2, Math.round(score.length * 4 * beat * sampleRate), sampleRate);
  const length = context.length / sampleRate;
  const master = context.createGain();
  master.gain.value = .84;
  master.gain.setValueAtTime(.84, length - .09);
  master.gain.linearRampToValueAtTime(0, length);
  master.connect(context.destination);
  const mix = context.createGain();
  mix.connect(master);
  const room = context.createDelay(.18);
  room.delayTime.value = .087;
  const reflection = context.createGain();
  reflection.gain.value = .14;
  mix.connect(room).connect(reflection).connect(master);

  const woodwinds = context.createStereoPanner();
  woodwinds.pan.value = .23;
  woodwinds.connect(mix);
  const strings = context.createStereoPanner();
  strings.pan.value = -.24;
  strings.connect(mix);
  const vibrato = context.createOscillator();
  vibrato.frequency.value = 4.7;
  const depth = context.createGain();
  depth.gain.value = 8;
  vibrato.connect(depth);
  vibrato.start();
  vibrato.stop(length);

  const horn = instrument(context, mix, [1, .67, .39, .24, .12, .08, .036], .085, .16, depth);
  const bowed = instrument(context, strings, [1, .46, .32, .19, .19, .11, .096, .075], .055, .09);
  const pluck = instrument(context, woodwinds, [1, .53, .19, .31, .06, .12], .012, .075);
  const bass = instrument(context, mix, [1, .34, .18, .07, .049], .034, .16);
  const percussion = noiseBuffer(context);

  for (const [index, measure] of score.entries()) {
    const at = index * 4 * beat;
    for (const [pulse, offset] of arrangement.strings.entries()) {
      const pitch = measure.chord[pulse % 3];
      bowed(pitch, at + offset * beat, beat * .32, pulse % 3 ? .074 : .115);
      if (pulse % 2 === 0 || stage === 3) pluck(pitch + 12, at + (offset + .19) * beat, beat * .18, .051);
    }

    for (const offset of arrangement.timpani) {
      const time = at + offset * beat;
      bass(measure.bass, time, beat * (offset === 0 ? .8 : .53), offset === 0 ? .17 : .11);
      tone(context, mix, time, .24, offset === 0 ? .24 : .13, 144, hertz(measure.bass) * .8, "sine", .012);
    }

    for (const offset of arrangement.snare) {
      const onBeat = Number.isInteger(offset);
      noise(context, mix, percussion, at + offset * beat, onBeat ? .17 : .093, onBeat ? .21 : .12,
        "bandpass", onBeat ? 2850 : 5100, onBeat ? 1950 : 3150);
    }

    for (const [offset, note, duration] of measure.melody ?? []) {
      const start = at + offset * beat;
      const dynamic = offset === 0 ? .24 : .18;
      horn(note, start, duration * beat, dynamic);
      if (stage > 1 && duration >= .8) {
        horn(note - 12, start + .031, duration * beat * .92, stage === 2 ? .066 : .096);
      }
    }

    if (stage === 3 && index < score.length - 1) {
      const accent = at + 3.25 * beat;
      noise(context, mix, percussion, accent, .24, .12, "highpass", 7150, 4460);
      pluck(measure.chord[2] + 12, accent + .13 * beat, .18, .094);
    }
  }
  return context.startRendering();
}
