function envelope(
  context: BaseAudioContext, output: AudioNode, at: number, duration: number, peak: number, attack: number,
): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
  gain.connect(output);
  return gain;
}

export function tone(
  context: BaseAudioContext, output: AudioNode, at: number, duration: number, peak: number,
  from: number, to: number, type: OscillatorType = "sine", attack = .004,
): void {
  const oscillator = context.createOscillator();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, at);
  oscillator.frequency.exponentialRampToValueAtTime(to, at + duration);
  oscillator.connect(envelope(context, output, at, duration, peak, attack));
  oscillator.start(at);
  oscillator.stop(at + duration);
}

export function noiseBuffer(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .65), context.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = 921;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    samples[i] = seed / 2 ** 31 - 1;
  }
  return buffer;
}

export function noise(
  context: BaseAudioContext, output: AudioNode, buffer: AudioBuffer, at: number, duration: number, peak: number,
  type: BiquadFilterType, from: number, to: number,
): void {
  const burst = context.createBufferSource();
  burst.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + duration);
  burst.connect(filter).connect(envelope(context, output, at, duration, peak, .004));
  burst.start(at, 0, duration);
}
