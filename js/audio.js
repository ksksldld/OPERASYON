let ctx, master, noise;

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
  master = ctx.createBiquadFilter(); master.type = 'lowshelf'; master.frequency.value = 260; master.gain.value = 14; master.connect(out);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // sürekli yağmur
  const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500;
  const g = ctx.createGain(); g.gain.value = .07;
  src.connect(hp).connect(lp).connect(g).connect(master); src.start();
}

function burst(dur, vol, type, freq, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noise;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur);
}
function tone(f0, f1, dur, vol, type = 'sine', delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur);
}

export const sfx = {
  rifle() { burst(.18, .85, 'lowpass', 2400); burst(.5, .18, 'bandpass', 420, .02); tone(105, 32, .16, .75, 'triangle'); },
  pistol() { burst(.15, .85, 'lowpass', 3000); burst(.42, .17, 'bandpass', 520, .02); tone(140, 38, .14, .7, 'triangle'); },
  enemy(dist) { const v = Math.max(.05, .5 - dist * .012); burst(.14, v, 'lowpass', 2000); tone(120, 40, .1, v * .5, 'triangle'); },
  empty() { tone(1800, 1200, .03, .15, 'square'); },
  reload() { tone(900, 500, .05, .2, 'square', .15); burst(.08, .3, 'highpass', 2500, .2); tone(700, 1300, .05, .2, 'square', 1.1); burst(.1, .35, 'highpass', 2000, 1.4); },
  hit() { tone(2400, 1800, .05, .2); },
  kill() { tone(1400, 700, .1, .25); tone(2600, 2000, .08, .15, 'sine', .04); },
  hurt() { tone(120, 60, .2, .5, 'sawtooth'); burst(.1, .3, 'lowpass', 600); },
  step() { burst(.09, .16, 'lowpass', 900); burst(.06, .05, 'highpass', 3000); },
  boom() { burst(1.1, 1, 'lowpass', 900); tone(90, 25, .8, .9); burst(.2, .7, 'highpass', 1500); },
  pickup() { tone(600, 1200, .12, .2, 'triangle'); },
  swish() { burst(.14, .3, 'bandpass', 1600); },
  stab() { burst(.09, .5, 'lowpass', 500); tone(160, 60, .1, .35); },
  radio() { burst(.12, .18, 'bandpass', 2200); },
};

export function speak(text, pitch = 1, rate = 1.05, queue = false) {
  const s = window.speechSynthesis; if (!s) return;
  if (!queue) s.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = 'tr-TR'; u.pitch = Math.max(.1, pitch * .15); u.rate = rate * .85;
  const tr = s.getVoices().filter(v => v.lang.startsWith('tr'));
  const v = tr.find(v => /tolga|ahmet|erkek|\bmale/i.test(v.name)) || tr[0]; if (v) u.voice = v;
  s.speak(u);
}
export const hush = () => window.speechSynthesis?.cancel();
