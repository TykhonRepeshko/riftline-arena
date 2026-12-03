import type { AbilityEffect } from "./abilities.ts";
import { noise, noiseBuffer, tone } from "./audio-synthesis.ts";
import { renderBattleMusic } from "./battle-music.ts";
import type { MusicStage } from "./battle-music.ts";
import type { Spell } from "./cards.ts";
import type { Effect, Match } from "./match.ts";

type Channel = "effects" | "music";
type Outcome = "victory" | "defeat" | "draw";
type Sound = Spell["id"] | AbilityEffect | Outcome | "strike" | "heavy-strike" | "flame" | "heal"
  | "arc-shot" | "sniper" | "cannon" | "sentry" | "core-launch" | "core-impact" | "tower-collapse" | "core-collapse";

interface SoundPreset {
  tones: readonly [from: number, to: number, duration: number, peak: number, wave?: OscillatorType, delay?: number][];
  noise?: [shape: BiquadFilterType, from: number, to: number, duration: number, peak: number];
}

const presets: Record<Sound, SoundPreset> = {
  "ember-comet": { tones: [[147, 42, .42, .48], [375, 84, .16, .22, "triangle"]], noise: ["lowpass", 1900, 130, .37, .5] },
  "frost-ring": { tones: [[1270, 1180, .24, .24, "triangle"], [1890, 1740, .29, .16, "sine", .037],
    [2530, 2280, .39, .13, "sine", .075]], noise: ["highpass", 5200, 1900, .14, .33] },
  strike: { tones: [[410, 260, .065, .14, "triangle"]], noise: ["bandpass", 2600, 1200, .08, .27] },
  "heavy-strike": { tones: [[146, 67, .17, .35]], noise: ["lowpass", 2100, 460, .13, .32] },
  flame: { tones: [[180, 95, .15, .16, "triangle"]], noise: ["bandpass", 720, 2050, .26, .36] },
  heal: { tones: [[440, 622, .12, .13], [622, 740, .18, .11, "sine", .045]] },
  "arc-shot": { tones: [[880, 270, .14, .24, "triangle"]], noise: ["highpass", 2700, 1300, .07, .16] },
  sniper: { tones: [[610, 245, .12, .27, "triangle"]], noise: ["bandpass", 4600, 1050, .15, .34] },
  cannon: { tones: [[135, 49, .24, .36]], noise: ["lowpass", 1800, 430, .23, .42] },
  sentry: { tones: [[240, 91, .12, .25, "triangle"]], noise: ["bandpass", 1950, 650, .12, .28] },
  "core-launch": { tones: [[215, 83, .25, .35, "triangle"]], noise: ["bandpass", 460, 1470, .31, .29] },
  "core-impact": { tones: [[102, 47, .24, .37]], noise: ["lowpass", 2450, 360, .26, .44] },
  "tower-collapse": { tones: [[126, 48, .54, .49], [275, 104, .27, .3, "triangle", .095]],
    noise: ["lowpass", 2550, 190, .61, .57] },
  "core-collapse": { tones: [[143, 38, .62, .5], [360, 93, .4, .3, "triangle", .085], [113, 46, .44, .31, "sine", .17]],
    noise: ["lowpass", 3400, 160, .64, .62] },
  victory: { tones: [[392, 392, .28, .23, "triangle"], [494, 494, .3, .24, "triangle", .125],
    [587, 587, .37, .25, "triangle", .25], [784, 784, .8, .26, "triangle", .405],
    [392, 392, .65, .18, "sine", .405], [988, 988, .59, .11, "sine", .45]] },
  defeat: { tones: [[293, 291, .34, .23, "triangle"], [233, 230, .41, .26, "triangle", .15],
    [174, 170, .63, .28, "triangle", .32], [110, 82, .76, .25, "sine", .49]],
    noise: ["lowpass", 760, 260, .35, .14] },
  draw: { tones: [[330, 330, .38, .2, "triangle"], [494, 494, .56, .17, "sine", .2], [330, 330, .54, .12, "sine", .2]] },
  overdrive: { tones: [[355, 930, .14, .29, "triangle"], [920, 420, .18, .17, "sine", .035]], noise: ["bandpass", 3300, 880, .17, .35] },
  "three-point-bite": { tones: [[560, 315, .064, .22, "triangle"], [510, 250, .07, .18, "triangle", .05],
    [470, 240, .08, .14, "triangle", .095]], noise: ["highpass", 3600, 1650, .15, .2] },
  brace: { tones: [[247, 185, .2, .28, "triangle"], [740, 590, .19, .16]], noise: ["bandpass", 970, 580, .13, .23] },
  "arc-bolt": { tones: [[1100, 310, .15, .29, "sawtooth"], [830, 250, .2, .18, "triangle", .06]],
    noise: ["highpass", 5000, 2200, .2, .25] },
  "twin-cuts": { tones: [[820, 460, .1, .24, "triangle"], [940, 510, .11, .26, "triangle", .075]],
    noise: ["bandpass", 1300, 3000, .15, .24] },
  "harbor-ram": { tones: [[195, 65, .21, .37, "triangle"], [88, 52, .26, .33, "sine", .07]], noise: ["lowpass", 1250, 270, .27, .33] },
  "repair-pulse": { tones: [[440, 460, .2, .27], [659, 697, .25, .2, "sine", .05], [880, 931, .35, .15, "sine", .1]] },
  "cinder-burst": { tones: [[230, 91, .31, .28, "triangle"]], noise: ["bandpass", 2300, 610, .41, .5] },
  "rail-shot": { tones: [[1140, 220, .21, .26, "triangle"], [155, 48, .28, .27]], noise: ["bandpass", 6400, 1450, .22, .45] },
  "rivet-bite": { tones: [[430, 215, .12, .24, "sawtooth"], [280, 116, .14, .22, "triangle", .065]],
    noise: ["highpass", 4900, 2300, .22, .28] },
  "coil-punch": { tones: [[295, 990, .11, .27, "triangle"], [115, 49, .24, .34, "sine", .069]],
    noise: ["bandpass", 3100, 600, .2, .34] },
  "bore-through": { tones: [[315, 91, .32, .24, "sawtooth"], [185, 71, .31, .22, "triangle", .1]],
    noise: ["bandpass", 1420, 810, .37, .36] },
  "hauler-shove": { tones: [[159, 73, .23, .37]], noise: ["lowpass", 840, 220, .33, .47] },
  "breaker-sweep": { tones: [[600, 188, .23, .26, "triangle"]], noise: ["bandpass", 2600, 540, .31, .43] },
  "tidal-volley": { tones: [[158, 53, .24, .35], [210, 64, .29, .3, "triangle", .095], [270, 75, .22, .27, "triangle", .19]],
    noise: ["lowpass", 2400, 570, .4, .46] },
  "storm-shock": { tones: [[238, 92, .21, .29, "triangle"], [890, 410, .13, .22, "sine", .08]],
    noise: ["bandpass", 2850, 650, .25, .39] },
};

function attackSound({ source, ability, type, lands }: Effect): Sound {
  if (ability && lands === undefined) return ability;
  if (source.kind === "core") return "core-launch";
  if (source.kind === "tower") return "sentry";
  if (type === "heal") return "heal";
  if (source.card.id === "cinder-sprayer" || source.card.id === "storm-drake") return "flame";
  if (type === "shot") {
    if (source.card.id === "rail-sniper") return "sniper";
    return source.card.id === "tide-engine" ? "cannon" : "arc-shot";
  }
  return source.card.type === "siege" || source.card.power >= 65 ? "heavy-strike" : "strike";
}

interface MusicLoop {
  stage: MusicStage;
  source: AudioBufferSourceNode;
  gain: GainNode;
  start: number;
  duration: number;
  position: number;
}

export function createBattleAudio() {
  const volume = { effects: 0, music: 0 };
  const lastPlayed = new Map<Sound, number>();
  let engine: { context: AudioContext; effects: GainNode; music: GainNode; noise: AudioBuffer } | undefined;
  let inBattle = false;
  let stage: MusicStage = 1;
  const tracks = new Map<MusicStage, Promise<AudioBuffer>>();
  let loop: MusicLoop | undefined;
  let fadingLoop: MusicLoop | undefined;
  let position = 0;
  let resultGain: GainNode | undefined;

  function playhead(voice: MusicLoop, now: number): number {
    return (voice.position + (now - voice.start) / voice.duration) % 1;
  }

  function cutLoop(voice: MusicLoop): void {
    voice.source.stop();
    voice.gain.disconnect();
  }

  function stopMusic(): void {
    if (loop && engine) {
      position = playhead(loop, engine.context.currentTime);
      cutLoop(loop);
    }
    if (fadingLoop) cutLoop(fadingLoop);
    loop = undefined;
    fadingLoop = undefined;
  }

  async function startMusic(): Promise<void> {
    if (!inBattle || !volume.music || loop?.stage === stage || engine?.context.state !== "running") return;
    const { context, music } = engine;
    const requested = stage;
    try {
      let track = tracks.get(requested);
      if (!track) {
        track = renderBattleMusic(requested);
        tracks.set(requested, track);
      }
      const buffer = await track;
      if (!inBattle || !volume.music || stage !== requested || loop?.stage === requested || context.state !== "running") return;
      const now = context.currentTime;
      const transition = loop ? .32 : .075;
      if (fadingLoop) cutLoop(fadingLoop);
      if (loop) {
        const previous = loop;
        position = playhead(previous, now);
        previous.gain.gain.cancelScheduledValues(now);
        previous.gain.gain.setValueAtTime(previous.gain.gain.value, now);
        previous.gain.gain.linearRampToValueAtTime(0, now + transition);
        previous.source.stop(now + transition);
        fadingLoop = previous;
      }
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain).connect(music);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + transition);
      const voice = { stage: requested, source, gain, start: now, duration: buffer.duration, position };
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (fadingLoop === voice) fadingLoop = undefined;
      };
      source.start(now, position * buffer.duration);
      loop = voice;
    } catch {
      tracks.delete(requested);
    }
  }

  function setStage(next: MusicStage): void {
    if (stage === next) return;
    stage = next;
    void startMusic();
  }

  function setVolume(channel: Channel, percent: number): void {
    volume[channel] = (percent / 100) ** 2;
    if (engine) engine[channel].gain.setValueAtTime(volume[channel], engine.context.currentTime);
    if (channel === "music") {
      if (volume.music) void startMusic();
      else stopMusic();
    }
  }

  async function unlock(): Promise<void> {
    if ((!volume.effects && !volume.music) || typeof AudioContext === "undefined") return;
    try {
      if (!engine) {
        const context = new AudioContext();
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -9;
        limiter.ratio.value = 7;
        limiter.connect(context.destination);
        const effects = context.createGain();
        const music = context.createGain();
        effects.gain.value = volume.effects;
        music.gain.value = volume.music;
        effects.connect(limiter);
        music.connect(limiter);
        engine = { context, effects, music, noise: noiseBuffer(context) };
      }
      if (engine.context.state !== "running") await engine.context.resume();
    } catch {
      // The browser may have no available audio output.
    }
  }

  function play(sound: Sound, output?: GainNode): void {
    if (!volume.effects || engine?.context.state !== "running") return;
    const { context, effects, noise: buffer } = engine;
    const now = context.currentTime;
    if (now - (lastPlayed.get(sound) ?? -Infinity) < .065) return;
    lastPlayed.set(sound, now);
    const { tones, noise: texture } = presets[sound];
    for (const [from, to, duration, peak, wave, delay = 0] of tones) {
      tone(context, output ?? effects, now + delay, duration, peak, from, to, wave);
    }
    if (texture) {
      const [shape, from, to, duration, peak] = texture;
      noise(context, output ?? effects, buffer, now, duration, peak, shape, from, to);
    }
  }

  function playTick(match: Match): void {
    if (!volume.effects) return;
    for (const effect of match.effects) {
      if (effect.start === match.tick) play(attackSound(effect));
      if (effect.source.kind === "core" && effect.lands === match.tick) play("core-impact");
      if (effect.ability && effect.lands === match.tick) play(effect.ability);
    }
    for (const cast of match.spellCasts) {
      if (cast.lands === match.tick) play(cast.card.id);
    }
    for (const { entity, tick } of match.wrecks) {
      if (tick !== match.tick || entity.kind === "unit") continue;
      play(entity.kind === "core" ? "core-collapse" : "tower-collapse");
    }
  }

  async function resumeBattle(currentStage: MusicStage): Promise<void> {
    inBattle = true;
    stage = currentStage;
    await unlock();
    await startMusic();
  }

  function stopBattle(restart = false): void {
    inBattle = false;
    stopMusic();
    if (restart) {
      position = 0;
      stage = 1;
      resultGain?.disconnect();
      resultGain = undefined;
    }
  }

  function playResult(outcome: Outcome): void {
    if (!volume.effects || engine?.context.state !== "running") return;
    resultGain?.disconnect();
    resultGain = engine.context.createGain();
    resultGain.connect(engine.effects);
    play(outcome, resultGain);
  }

  return {
    setVolume, setStage, playTick, playResult, resumeBattle, stopBattle,
    async preview(card: Spell["id"]): Promise<void> {
      await unlock();
      play(card);
    },
  };
}
