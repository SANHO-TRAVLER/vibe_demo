'use strict';

/* =========================================================
   보사노바 작곡소
   - theory   : 코드 이름·구성음·스케일·기타 보이싱 계산
   - RHYTHMS  : 리듬 패턴 (2마디 단위, 16분음표 한 칸 = 1)
   - synth    : Web Audio 악기 (기타·베이스 = 카플러스-스트롱 뜯는 줄,
                로즈 = FM, 플루트, 쉐이커·림·서두 북)
   - arrange  : 마디마다 실제로 칠 음 (보이싱·베이스·멜로디) 준비
   - player   : 조금 앞서 예약하는 스케줄러
   - ui       : 화면
   데이터는 localStorage 'bossa.v1' 하나.
   ========================================================= */

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const KEY_LABEL = ['도', '도#', '레', '미♭', '미', '파', '파#', '솔', '라♭', '라', '시♭', '시'];

// 코드 성질: tones = 구성음(근음 기준 반음 수), voicing = 기타로 잡을 음 (보사식 3·7·9·13)
const QUALITY = {
  maj7:   { suffix: 'maj7',   tones: [0, 4, 7, 11], voicing: [4, 7, 11, 14] },
  six:    { suffix: '6',      tones: [0, 4, 7, 9],  voicing: [4, 7, 9, 14] },
  m7:     { suffix: 'm7',     tones: [0, 3, 7, 10], voicing: [3, 7, 10, 14] },
  m6:     { suffix: 'm6',     tones: [0, 3, 7, 9],  voicing: [3, 7, 9, 14] },
  dom7:   { suffix: '7',      tones: [0, 4, 7, 10], voicing: [4, 9, 10, 14] },
  dom7b9: { suffix: '7(b9)',  tones: [0, 4, 7, 10], voicing: [4, 7, 10, 13] },
  sus:    { suffix: '7sus4',  tones: [0, 5, 7, 10], voicing: [5, 7, 10, 14] },
  hdim:   { suffix: 'm7(b5)', tones: [0, 3, 6, 10], voicing: [3, 6, 10, 12] },
  dim7:   { suffix: 'dim7',   tones: [0, 3, 6, 9],  voicing: [3, 6, 9, 12] },
};

// 코드 = 키의 으뜸음에서 몇 반음 위(off) + 성질. 키를 바꾸면 전부 같이 옮겨진다.
const CHORDS = {
  'Imaj7':    { off: 0,  q: 'maj7',   roman: 'Imaj7' },
  'I6':       { off: 0,  q: 'six',    roman: 'I6' },
  'ii7':      { off: 2,  q: 'm7',     roman: 'iim7' },
  'iii7':     { off: 4,  q: 'm7',     roman: 'iiim7' },
  'IVmaj7':   { off: 5,  q: 'maj7',   roman: 'IVmaj7' },
  'V7':       { off: 7,  q: 'dom7',   roman: 'V7' },
  'V7sus':    { off: 7,  q: 'sus',    roman: 'V7sus4' },
  'vi7':      { off: 9,  q: 'm7',     roman: 'vim7' },
  'im7':      { off: 0,  q: 'm7',     roman: 'im7' },
  'im6':      { off: 0,  q: 'm6',     roman: 'im6' },
  'iiø':      { off: 2,  q: 'hdim',   roman: 'iiø' },
  'bIIImaj7': { off: 3,  q: 'maj7',   roman: '♭IIImaj7' },
  'ivm7':     { off: 5,  q: 'm7',     roman: 'ivm7' },
  'V7b9':     { off: 7,  q: 'dom7b9', roman: 'V7(♭9)' },
  'bVImaj7':  { off: 8,  q: 'maj7',   roman: '♭VImaj7' },
  'bVII7':    { off: 10, q: 'dom7',   roman: '♭VII7' },
  'II7':      { off: 2,  q: 'dom7',   roman: 'II7' },
  'III7':     { off: 4,  q: 'dom7',   roman: 'III7' },
  'VI7':      { off: 9,  q: 'dom7',   roman: 'VI7' },
  'bII7':     { off: 1,  q: 'dom7',   roman: '♭II7' },
  'iv6':      { off: 5,  q: 'm6',     roman: 'ivm6' },
  'viiø':     { off: 11, q: 'hdim',   roman: 'viiø' },
  '#ivdim':   { off: 6,  q: 'dim7',   roman: '♯iv°7' },
  'I7':       { off: 0,  q: 'dom7',   roman: 'I7' },
};

const PALETTE_GROUPS = [
  { title: '장조(밝은 곡)에서 자주', ids: ['Imaj7', 'I6', 'ii7', 'iii7', 'IVmaj7', 'V7', 'V7sus', 'vi7'] },
  { title: '단조(쓸쓸한 곡)에서 자주', ids: ['im7', 'im6', 'iiø', 'bIIImaj7', 'ivm7', 'V7b9', 'bVImaj7', 'bVII7'] },
  { title: '양념 코드 (보사 특유의 색깔)', ids: ['II7', 'VI7', 'III7', 'bII7', 'iv6', 'viiø', '#ivdim', 'I7'] },
];

const PRESETS = [
  { id: 'twofive',  name: '두근두근 투파이브', mode: 'major', chords: ['Imaj7', 'Imaj7', 'ii7', 'V7', 'Imaj7', 'vi7', 'ii7', 'V7'] },
  { id: 'beach',    name: '해변 산책',        mode: 'major', chords: ['Imaj7', 'Imaj7', 'II7', 'II7', 'ii7', 'bII7', 'Imaj7', 'bII7'] },
  { id: 'cafe',     name: '카페 창가',        mode: 'major', chords: ['Imaj7', 'vi7', 'ii7', 'V7', 'iii7', 'VI7', 'ii7', 'V7'] },
  { id: 'sunset',   name: '석양의 반음',      mode: 'major', chords: ['Imaj7', 'I6', 'IVmaj7', 'iv6', 'iii7', 'VI7', 'ii7', 'bII7'] },
  { id: 'rain',     name: '비 오는 오후',      mode: 'minor', chords: ['im7', 'im7', 'ivm7', 'ivm7', 'iiø', 'V7b9', 'im7', 'V7b9'] },
  { id: 'moon',     name: '달빛 단조',        mode: 'minor', chords: ['im6', 'im6', 'bVImaj7', 'bVImaj7', 'ivm7', 'bVII7', 'iiø', 'V7b9'] },
];

/* ---------- 리듬 ----------
   meter = 한 마디의 박 수, 한 박 = 16분음표 4칸. 패턴은 2마디(meter*8칸) 길이.
   guitar/rim = 치는 칸, bass = [칸, 음('R' 근음 /'3'/'5'), 길이], kick = [칸, 세기],
   piano = [칸, 길이, 세기], shaker = { every: 칸 간격, vel }.
   마디 끝 3칸 안에서 치는 기타·베이스는 다음 마디 코드를 미리 친다(보사의 '당겨치기'). */
const RHYTHMS = {
  classic: {
    name: '클래식 보사', meter: 4, bpm: 132,
    desc: '속삭이듯 조용한 기본 보사노바. 기타가 엇박을 콕콕 집어요.',
    guitar: [0, 3, 6, 10, 13, 18, 21, 25, 28],
    bass: [[0, 'R', 6], [6, '5', 2], [8, '5', 6], [14, 'R', 2], [16, 'R', 6], [22, '5', 2], [24, '5', 6], [30, 'R', 2]],
    kick: [[0, .45], [6, .22], [8, .7], [14, .22], [16, .45], [22, .22], [24, .7], [30, .22]],
    rim: [0, 3, 6, 10, 13, 18, 21, 25, 28],
    shaker: { every: 1, vel: .55 },
    piano: [[0, 12, .35], [22, 8, .3]],
  },
  ballad: {
    name: '느린 발라드 보사', meter: 4, bpm: 88,
    desc: '밤에 어울리는 느긋한 보사. 소리가 적고 길게 울려요.',
    guitar: [0, 6, 10, 16, 22, 27],
    bass: [[0, 'R', 8], [8, '5', 8], [16, 'R', 8], [24, '5', 6], [30, 'R', 2]],
    kick: [[0, .35], [8, .5], [16, .35], [24, .5]],
    rim: [4, 12, 20, 28],
    shaker: { every: 2, vel: .4 },
    piano: [[0, 15, .35], [16, 15, .3]],
  },
  samba: {
    name: '경쾌한 삼바 보사', meter: 4, bpm: 156,
    desc: '발걸음이 빨라지는 밝은 보사. 기타와 북이 더 촘촘해요.',
    guitar: [0, 3, 6, 8, 10, 13, 16, 19, 22, 24, 26, 29],
    bass: [[0, 'R', 4], [6, '5', 2], [8, '5', 4], [14, 'R', 2], [16, 'R', 4], [22, '5', 2], [24, '5', 4], [30, 'R', 2]],
    kick: [[0, .5], [3, .2], [8, .85], [11, .2], [16, .5], [19, .2], [24, .85], [27, .2]],
    rim: [0, 3, 6, 10, 12, 18, 21, 24, 28],
    shaker: { every: 1, vel: .75 },
    piano: [[6, 2, .4], [14, 2, .35], [22, 2, .4], [30, 2, .35]],
  },
  waltz: {
    name: '보사 왈츠', meter: 3, bpm: 126,
    desc: '하나-둘-셋, 세 박으로 빙글 도는 보사.',
    guitar: [4, 8, 14, 16, 20],
    bass: [[0, 'R', 8], [8, '5', 4], [12, 'R', 8], [20, '5', 4]],
    kick: [[0, .5], [12, .4]],
    rim: [4, 10, 16, 22],
    shaker: { every: 1, vel: .5 },
    piano: [[0, 10, .35], [16, 8, .3]],
  },
};

const INSTS = [
  { id: 'guitar', name: '나일론 기타', icon: '🎸', color: 'var(--sun)',  desc: '보사의 심장. 엇박에 코드를 콕콕 뜯어요.', oct: true },
  { id: 'bass',   name: '콘트라베이스', icon: '🎻', color: 'var(--teal)', desc: '둥- 둥- 바닥을 받쳐 주는 낮은 소리.', oct: true },
  { id: 'piano',  name: '로즈 피아노', icon: '🎹', color: 'var(--red)',  desc: '반짝이는 전자 피아노가 뒤에서 은은하게.', oct: true },
  { id: 'drums',  name: '타악기',      icon: '🥁', color: 'var(--ink)',  desc: '쉐이커 사각사각, 림 딱, 낮은 북 둥.', oct: false },
  { id: 'melody', name: '플루트 멜로디', icon: '🪈', color: 'var(--sky)', desc: '코드에 맞춰 저절로 지어지는 노래 선율.', oct: true },
];

/* ---------- 상태 ---------- */
const DEFAULTS = {
  rhythm: 'classic', key: 0, mode: 'major', bpm: 132,
  bars: 8, preset: 'twofive', chords: PRESETS[0].chords.slice(),
  melodySeed: 20261214, melodyDensity: 0.5, humanize: true,
  inst: {
    guitar: { on: true, vol: 0.8, oct: 0 },
    bass:   { on: true, vol: 0.75, oct: 0 },
    piano:  { on: true, vol: 0.4, oct: 0 },
    drums:  { on: true, vol: 0.6, oct: 0 },
    melody: { on: true, vol: 0.55, oct: 0 },
  },
};

const store = {
  KEY: 'bossa.v1',
  load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(this.KEY)); } catch (e) { raw = null; }
    return this.normalize(raw);
  },
  // 예전 저장 데이터에 없는 필드는 기본값으로 채운다
  normalize(s) {
    const d = JSON.parse(JSON.stringify(DEFAULTS));
    if (!s || typeof s !== 'object') return d;
    const out = Object.assign(d, s);
    out.inst = Object.assign(JSON.parse(JSON.stringify(DEFAULTS.inst)), s.inst || {});
    for (const k of Object.keys(DEFAULTS.inst)) out.inst[k] = Object.assign({}, DEFAULTS.inst[k], out.inst[k]);
    if (!RHYTHMS[out.rhythm]) out.rhythm = 'classic';
    if (!(out.key >= 0 && out.key < 12)) out.key = 0;
    if (out.mode !== 'minor') out.mode = 'major';
    if (![4, 8, 12, 16].includes(out.bars)) out.bars = 8;
    out.bpm = Math.min(190, Math.max(60, +out.bpm || 132));
    out.chords = Array.isArray(out.chords) ? out.chords.filter(c => CHORDS[c]) : [];
    if (!out.chords.length) out.chords = PRESETS[0].chords.slice();
    while (out.chords.length < out.bars) out.chords.push(out.chords[out.chords.length % Math.max(1, out.chords.length)]);
    out.chords.length = out.bars;
    return out;
  },
  save() { try { localStorage.setItem(this.KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패는 무시 */ } },
};

let state = store.load();

/* ---------- 음악 이론 ---------- */
const theory = {
  mtof: m => 440 * Math.pow(2, (m - 69) / 12),
  root(id, key) { return (key + CHORDS[id].off) % 12; },
  name(id, key) { return NOTE_NAMES[this.root(id, key)] + QUALITY[CHORDS[id].q].suffix; },
  tones(id, key) {
    const r = this.root(id, key);
    return QUALITY[CHORDS[id].q].tones.map(t => (r + t) % 12);
  },
  // 멜로디가 쓸 음: 코드 구성음 + 키 음계 중 구성음과 반음으로 부딪히지 않는 음
  scale(id, key, mode) {
    const base = mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const ct = new Set(this.tones(id, key));
    const out = new Set(ct);
    for (const b of base) {
      const pc = (b + key) % 12;
      if (ct.has(pc)) continue;
      if (ct.has((pc + 1) % 12) || ct.has((pc + 11) % 12)) continue;
      out.add(pc);
    }
    return out;
  },
  // 가운데 음높이(center) 근처에서, 앞 코드와 손가락이 덜 움직이는 자리를 고른다
  voicing(id, key, center, prev) {
    const r = this.root(id, key);
    const iv = QUALITY[CHORDS[id].q].voicing;
    let best = null, bestScore = Infinity;
    for (let rot = 0; rot < iv.length; rot++) {
      const shape = iv.map((x, i) => (i < rot ? x + 12 : x)).sort((a, b) => a - b);
      const avg = shape.reduce((a, b) => a + b, 0) / shape.length;
      const k = Math.round((center - r - avg) / 12);
      for (const kk of [k - 1, k, k + 1]) {
        const notes = shape.map(x => r + 12 * kk + x);
        const mean = notes.reduce((a, b) => a + b, 0) / notes.length;
        let score = Math.abs(mean - center) * 0.7;
        if (prev) score += notes.reduce((s, n, i) => s + Math.abs(n - prev[i]), 0) * 0.5;
        if (score < bestScore) { best = notes; bestScore = score; }
      }
    }
    return best;
  },
};

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------- 편곡: 마디마다 칠 음 ---------- */
const arrange = {
  guitar: [], piano: [], bass: [], melody: [], melodyRange: [60, 80],
  rebuild() {
    const n = state.bars, key = state.key;
    this.guitar = []; this.piano = []; this.bass = [];
    let pg = null, pp = null;
    for (let i = 0; i < n; i++) {
      const id = state.chords[i];
      pg = theory.voicing(id, key, 62 + 12 * state.inst.guitar.oct, pg);
      pp = theory.voicing(id, key, 69 + 12 * state.inst.piano.oct, pp);
      this.guitar.push(pg); this.piano.push(pp);
      const t = theory.tones(id, key);
      const R = 36 + t[0] + 12 * state.inst.bass.oct;
      const deg = pc => { let m = R + ((pc - t[0] + 12) % 12); if (m > R + 9) m -= 12; return m; };
      this.bass.push({ R, '3': deg(t[1]), '5': deg(t[2]) });
    }
    this.compose();
  },
  // 멜로디 짓기: 센 박엔 코드 구성음, 나머지는 음계를 한두 칸씩 걷는다. 네 마디마다 길게 쉬어 간다.
  compose() {
    const rnd = mulberry32(state.melodySeed);
    const R = RHYTHMS[state.rhythm], spb = R.meter * 4;
    const center = 74 + 12 * state.inst.melody.oct;
    const lo = center - 9, hi = center + 8;
    this.melodyRange = [lo, hi];
    const cand = R.meter === 4 ? [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14] : [0, 2, 3, 4, 6, 8, 10];
    const weight = p => (p % 4 === 0 ? 1.0 : p % 2 === 0 ? 1.4 : 0.6);
    let prev = center, dir = rnd() < 0.5 ? 1 : -1;
    this.melody = [];
    for (let bar = 0; bar < state.bars; bar++) {
      const id = state.chords[bar];
      const scale = theory.scale(id, state.key, state.mode);
      const tones = new Set(theory.tones(id, state.key));
      const pool = [];
      for (let m = lo; m <= hi; m++) if (scale.has(m % 12)) pool.push(m);
      const chordPool = pool.filter(m => tones.has(m % 12));
      const phraseEnd = bar % 4 === 3;
      let poss;
      if (phraseEnd) {
        poss = [rnd() < 0.5 ? 0 : 2];
      } else {
        const count = Math.max(1, Math.round(1.5 + state.melodyDensity * 4 + (rnd() - 0.5) * 1.5));
        const c = cand.slice();
        if (rnd() < 0.35) c.shift(); // 첫 박은 쉬고 엇박에 들어가기
        poss = [];
        while (poss.length < count && c.length) {
          const total = c.reduce((s, p) => s + weight(p), 0);
          let x = rnd() * total, j = 0;
          for (; j < c.length - 1; j++) { x -= weight(c[j]); if (x <= 0) break; }
          poss.push(c[j]); c.splice(j, 1);
        }
        poss.sort((a, b) => a - b);
      }
      const notes = [];
      poss.forEach((pos, k) => {
        const next = k + 1 < poss.length ? poss[k + 1] : spb;
        let len = next - pos;
        if (!phraseEnd && k === poss.length - 1) len = Math.min(len, 3 + Math.floor(rnd() * 5));
        if (len > 2 && rnd() < 0.25) len -= 1;
        const strong = pos % (spb === 16 ? 8 : 12) === 0 || phraseEnd || len >= 4;
        let midi;
        if (strong && chordPool.length) {
          const target = prev + dir * 2;
          midi = chordPool.slice().sort((a, b) => (Math.abs(a - target) + rnd() * 2) - (Math.abs(b - target) + rnd() * 2))[0];
        } else {
          let idx = 0, bd = Infinity;
          pool.forEach((m, i) => { const dd = Math.abs(m - prev); if (dd < bd) { bd = dd; idx = i; } });
          idx += dir * (rnd() < 0.7 ? 1 : 2);
          if (idx <= 0 || idx >= pool.length - 1) dir = -dir;
          idx = Math.max(0, Math.min(pool.length - 1, idx));
          midi = pool[idx];
        }
        if (rnd() < 0.22) dir = -dir;
        if (midi >= hi - 1) dir = -1;
        if (midi <= lo + 1) dir = 1;
        notes.push({ pos, len, midi });
        prev = midi;
      });
      this.melody.push(notes);
    }
  },
};

/* ---------- 소리 ---------- */
const synth = {
  ctx: null,
  init() {
    if (this.ctx) return;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.ratio.value = 3; this.comp.knee.value = 10;
    this.comp.attack.value = 0.01; this.comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.recDest = ctx.createMediaStreamDestination(); this.comp.connect(this.recDest);

    // 작은 방 울림
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(2.2);
    const vg = ctx.createGain(); vg.gain.value = 0.8;
    this.verb.connect(vg); vg.connect(this.master);

    const cfg = {
      guitar: { pan: -0.25, send: 0.22, lp: 3400 },
      bass:   { pan: 0,     send: 0.06, lp: 900 },
      piano:  { pan: 0.3,   send: 0.3,  lp: 5000 },
      drums:  { pan: 0.1,   send: 0.12, lp: 12000 },
      melody: { pan: 0.15,  send: 0.35, lp: 6000 },
    };
    this.bus = {};
    for (const [id, c] of Object.entries(cfg)) {
      const input = ctx.createBiquadFilter(); input.type = 'lowpass'; input.frequency.value = c.lp; input.Q.value = 0.5;
      const vol = ctx.createGain();
      const pan = ctx.createStereoPanner(); pan.pan.value = c.pan;
      const send = ctx.createGain(); send.gain.value = c.send;
      input.connect(vol); vol.connect(pan); pan.connect(this.master); pan.connect(send); send.connect(this.verb);
      this.bus[id] = { input, vol };
    }
    this.applyVolumes();

    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise = nb;
    this.cache = new Map();
  },
  applyVolumes() {
    if (!this.ctx) return;
    for (const [id, b] of Object.entries(this.bus)) {
      const s = state.inst[id];
      b.vol.gain.setTargetAtTime(s.on ? s.vol : 0, this.ctx.currentTime, 0.03);
    }
  },
  impulse(sec) {
    const ctx = this.ctx, sr = ctx.sampleRate, len = Math.floor(sr * sec);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4) * 0.6;
    }
    return buf;
  },
  // 카플러스-스트롱: 잡음 한 주기를 되먹이며 평균내면 뜯은 줄 소리가 된다
  pluckBuffer(kind, midi) {
    const key = kind + midi;
    if (this.cache.has(key)) return this.cache.get(key);
    const ctx = this.ctx, sr = ctx.sampleRate, f = theory.mtof(midi);
    const P = Math.max(2, Math.floor(sr / f - 0.5));
    const dur = kind === 'bass' ? 2.0 : 2.4;
    const N = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, N, sr), d = buf.getChannelData(0);
    const ex = new Float32Array(P);
    for (let i = 0; i < P; i++) ex[i] = Math.random() * 2 - 1;
    // 나일론 줄은 손가락 살로 뜯어 둥글다 → 처음 잡음을 부드럽게
    const smooth = kind === 'bass' ? 8 : 3;
    for (let s = 0; s < smooth; s++) {
      const first = ex[0];
      for (let i = 0; i < P - 1; i++) ex[i] = (ex[i] + ex[i + 1]) * 0.5;
      ex[P - 1] = (ex[P - 1] + first) * 0.5;
    }
    let mean = 0, peak = 0;
    for (let i = 0; i < P; i++) mean += ex[i];
    mean /= P;
    for (let i = 0; i < P; i++) { ex[i] -= mean; peak = Math.max(peak, Math.abs(ex[i])); }
    for (let i = 0; i < P && i < N; i++) d[i] = ex[i] / (peak || 1) * 0.7;
    const T = kind === 'bass' ? 0.9 : 1.2; // 소리가 1/e로 줄어드는 시간(초)
    const damp = Math.exp(-1 / (f * T));
    if (P < N) d[P] = damp * 0.5 * (d[0] + d[P - 1]);
    for (let i = P + 1; i < N; i++) d[i] = damp * 0.5 * (d[i - P] + d[i - P - 1]);
    const item = { buf, rate: f * (P + 0.5) / sr };
    this.cache.set(key, item);
    return item;
  },
  pluck(kind, midi, t, len, vel, bus) {
    const ctx = this.ctx, { buf, rate } = this.pluckBuffer(kind, Math.round(midi));
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.setTargetAtTime(0, t + len, kind === 'bass' ? 0.05 : 0.08);
    src.connect(g); g.connect(this.bus[bus].input);
    src.start(t); src.stop(t + len + 0.6);
  },
  osc(type, f) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; },
  // 로즈: 사인파를 사인파로 흔드는 FM + 맑은 '팅' 소리
  ep(midi, t, len, vel) {
    const ctx = this.ctx, f = theory.mtof(midi);
    const car = this.osc('sine', f), mod = this.osc('sine', f);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.6, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.2, t + 0.8);
    mod.connect(mg); mg.connect(car.frequency);
    const tine = this.osc('sine', f * 4), tg = ctx.createGain();
    tg.gain.setValueAtTime(vel * 0.06, t); tg.gain.setTargetAtTime(0, t, 0.04);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(vel * 0.3, t + 0.006);
    amp.gain.setTargetAtTime(vel * 0.15, t + 0.01, 0.5);
    amp.gain.setTargetAtTime(0, t + len, 0.12);
    car.connect(amp); tine.connect(tg); tg.connect(amp); amp.connect(this.bus.piano.input);
    for (const o of [car, mod, tine]) { o.start(t); o.stop(t + len + 0.9); }
  },
  flute(midi, t, len, vel) {
    const ctx = this.ctx, f = theory.mtof(midi);
    const o1 = this.osc('sine', f), o2 = this.osc('sine', f * 2), o3 = this.osc('sine', f * 3);
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    const g3 = ctx.createGain(); g3.gain.value = 0.05;
    const lfo = this.osc('sine', 5.2), vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.4, len));
    lfo.connect(vg); vg.connect(o1.frequency); vg.connect(o2.frequency); vg.connect(o3.frequency);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(vel * 0.2, t + 0.05);
    amp.gain.linearRampToValueAtTime(vel * 0.17, t + 0.2);
    amp.gain.setTargetAtTime(0, t + Math.max(0.06, len - 0.03), 0.05);
    o1.connect(amp); o2.connect(g2); g2.connect(amp); o3.connect(g3); g3.connect(amp);
    // 숨소리
    const br = ctx.createBufferSource(); br.buffer = this.noise; br.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * 1.5; bp.Q.value = 1.2;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(vel * 0.06, t); bg.gain.setTargetAtTime(vel * 0.008, t + 0.02, 0.05);
    bg.gain.setTargetAtTime(0, t + len, 0.05);
    br.connect(bp); bp.connect(bg); bg.connect(this.bus.melody.input);
    amp.connect(this.bus.melody.input);
    const end = t + len + 0.4;
    for (const o of [o1, o2, o3, lfo]) { o.start(t); o.stop(end); }
    br.start(t, Math.random() * 0.5); br.stop(end);
  },
  shaker(t, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.32, t + 0.008);
    g.gain.setTargetAtTime(0, t + 0.012, 0.022);
    src.connect(hp); hp.connect(g); g.connect(this.bus.drums.input);
    src.start(t, Math.random() * 0.8); src.stop(t + 0.15);
  },
  rim(t, vel) {
    const ctx = this.ctx;
    const o = this.osc('triangle', 1750), o2 = this.osc('sine', 820);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.35, t); g.gain.setTargetAtTime(0, t + 0.002, 0.012);
    o.connect(g); o2.connect(g); g.connect(this.bus.drums.input);
    const n = ctx.createBufferSource(); n.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3000; bp.Q.value = 3;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(vel * 0.3, t); ng.gain.setTargetAtTime(0, t + 0.002, 0.01);
    n.connect(bp); bp.connect(ng); ng.connect(this.bus.drums.input);
    o.start(t); o2.start(t); n.start(t, Math.random() * 0.8);
    o.stop(t + 0.1); o2.stop(t + 0.1); n.stop(t + 0.1);
  },
  kick(t, vel) {
    const ctx = this.ctx;
    const o = this.osc('sine', 110);
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.9, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.01, 0.12);
    o.connect(g); g.connect(this.bus.drums.input);
    o.start(t); o.stop(t + 0.7);
  },
};

/* ---------- 연주 ---------- */
const player = {
  playing: false, step: 0, nextTime: 0, timer: null, lookahead: 0.12,
  stepDur() { return 60 / state.bpm / 4; },
  async start() {
    synth.init();
    if (synth.ctx.state !== 'running') await synth.ctx.resume();
    arrange.rebuild();
    this.step = 0;
    this.nextTime = synth.ctx.currentTime + 0.08;
    this.playing = true;
    this.tick();
  },
  stop() {
    clearTimeout(this.timer);
    this.playing = false;
    ui.markNow(-1, -1);
  },
  tick() {
    const ctx = synth.ctx;
    while (this.nextTime < ctx.currentTime + this.lookahead) {
      this.schedule(this.step, this.nextTime);
      this.nextTime += this.stepDur();
      this.step++;
    }
    this.timer = setTimeout(() => this.tick(), 25);
  },
  // 리듬을 바꿔도 지금 마디에서 이어지게
  realign(oldSpb) {
    if (!this.playing) return;
    const bar = Math.floor(this.step / oldSpb);
    this.step = bar * RHYTHMS[state.rhythm].meter * 4;
  },
  index(R) {
    if (R._idx) return R._idx;
    const L = R.meter * 8;
    const nextGap = (arr, p) => {
      for (let d = 1; d <= L; d++) if (arr.includes((p + d) % L)) return d;
      return L;
    };
    R._idx = {
      guitar: new Map(R.guitar.map(p => [p, nextGap(R.guitar, p)])),
      rim: new Set(R.rim),
      bass: new Map(R.bass.map(b => [b[0], b])),
      kick: new Map(R.kick),
      piano: new Map(R.piano.map(p => [p[0], p])),
    };
    return R._idx;
  },
  schedule(step, t) {
    const R = RHYTHMS[state.rhythm], ix = this.index(R);
    const spb = R.meter * 4, L = spb * 2, n = state.bars, sd = this.stepDur();
    const bar = Math.floor(step / spb) % n, pos = step % L, inBar = step % spb;
    const cb = inBar >= spb - 3 ? (bar + 1) % n : bar; // 당겨치기
    const now = synth.ctx.currentTime;
    const jit = () => (state.humanize ? (Math.random() - 0.5) * 0.014 : 0);
    const at = x => Math.max(now + 0.005, x);

    setTimeout(() => { if (this.playing) ui.markNow(bar, inBar); }, Math.max(0, (t - now) * 1000));

    if (ix.guitar.has(pos)) {
      const len = Math.min(ix.guitar.get(pos), 5) * sd * 0.92;
      const notes = arrange.guitar[cb], tt = at(t + jit());
      const accent = inBar === 0 ? 1 : 0.82;
      notes.forEach((m, i) => synth.pluck('guitar', m, tt + i * 0.006, len, 0.3 * accent * (i === notes.length - 1 ? 1.1 : 0.9), 'guitar'));
    }
    if (ix.bass.has(pos)) {
      const [, deg, l] = ix.bass.get(pos);
      synth.pluck('bass', arrange.bass[cb][deg], at(t + jit() * 0.5), l * sd * 0.95, deg === 'R' ? 0.9 : 0.75, 'bass');
    }
    if (ix.piano.has(pos)) {
      const [, l, v] = ix.piano.get(pos), tt = at(t + jit());
      arrange.piano[bar].forEach((m, i) => synth.ep(m, tt + i * 0.004, l * sd, v));
    }
    const mel = arrange.melody[bar];
    if (mel) for (const nt of mel) if (nt.pos === inBar) synth.flute(nt.midi, at(t + jit() * 0.5), nt.len * sd * 0.95, 0.9);

    if (state.inst.drums.on) {
      const sh = R.shaker;
      if (step % sh.every === 0) {
        const v = inBar % 4 === 2 ? 1 : inBar % 4 === 0 ? 0.55 : 0.35;
        synth.shaker(at(t + jit() * 0.6), sh.vel * v);
      }
      if (ix.rim.has(pos)) synth.rim(at(t + jit() * 0.5), 0.5);
      if (ix.kick.has(pos)) synth.kick(at(t), ix.kick.get(pos));
    }
  },
  // 코드 한 번 들려주기 (코드를 고를 때)
  async preview(id) {
    synth.init();
    if (synth.ctx.state !== 'running') await synth.ctx.resume();
    const t = synth.ctx.currentTime + 0.03;
    const v = theory.voicing(id, state.key, 62 + 12 * state.inst.guitar.oct, null);
    const r = 36 + theory.root(id, state.key) + 12 * state.inst.bass.oct;
    synth.pluck('bass', r, t, 1.2, 0.8, 'bass');
    v.forEach((m, i) => synth.pluck('guitar', m, t + i * 0.03, 1.4, 0.28, 'guitar'));
  },
};

/* ---------- 녹음 ---------- */
const recorder = {
  rec: null, chunks: [],
  get on() { return !!this.rec; },
  async start() {
    if (!player.playing) await player.start();
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
    const mimeType = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
    if (!mimeType) { alert('이 브라우저는 녹음을 지원하지 않아요.'); return; }
    this.chunks = [];
    this.rec = new MediaRecorder(synth.recDest.stream, { mimeType });
    this.rec.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.onstop = () => {
      const blob = new Blob(this.chunks, { type: mimeType });
      const a = document.createElement('a');
      const d = new Date(), pad = x => String(x).padStart(2, '0');
      a.href = URL.createObjectURL(blob);
      a.download = `bossa-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.webm`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };
    this.rec.start();
  },
  stop() { if (this.rec) { this.rec.stop(); this.rec = null; } },
};

/* ---------- 화면 ---------- */
const $ = (sel, el = document) => el.querySelector(sel);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null) el.append(k);
  return el;
};

const ui = {
  selBar: 0,
  init() {
    $('#play').addEventListener('click', () => this.togglePlay());
    $('#rec').addEventListener('click', () => this.toggleRec());
    document.addEventListener('keydown', e => {
      if (e.code === 'Space' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); this.togglePlay(); }
    });
    $('#tempo').addEventListener('input', e => { state.bpm = +e.target.value; this.renderTempo(); store.save(); });
    $('#preset').addEventListener('change', e => this.loadPreset(e.target.value));
    $('#humanize').addEventListener('change', e => { state.humanize = e.target.checked; store.save(); });
    this.renderAll();
  },
  changed(opts = {}) {
    store.save();
    arrange.rebuild();
    if (opts.full) this.renderAll(); else this.renderBars();
  },
  renderAll() {
    this.renderMeter(); this.renderRhythms(); this.renderKeys(); this.renderTempo();
    this.renderPresets(); this.renderBarCount(); this.renderBars(); this.renderPalette(); this.renderInsts();
    $('#humanize').checked = state.humanize;
  },
  async togglePlay() {
    if (player.playing) { recorder.stop(); player.stop(); }
    else await player.start();
    this.renderTransport();
  },
  async toggleRec() {
    if (recorder.on) recorder.stop(); else await recorder.start();
    this.renderTransport();
  },
  renderTransport() {
    const p = $('#play');
    p.textContent = player.playing ? '■ 멈춤' : '▶ 재생';
    p.classList.toggle('on', player.playing);
    const r = $('#rec');
    r.textContent = recorder.on ? '● 녹음 끝내고 받기' : '● 녹음';
    r.classList.toggle('on', recorder.on);
  },
  renderMeter() {
    const box = $('#meter'); box.innerHTML = '';
    const meter = RHYTHMS[state.rhythm].meter;
    for (const [m, label] of [[4, '4/4 · 넷 박자'], [3, '3/4 · 셋 박자']]) {
      box.append(h('button', {
        class: meter === m ? 'on' : '',
        onclick: () => { if (meter !== m) this.setRhythm(Object.keys(RHYTHMS).find(k => RHYTHMS[k].meter === m)); },
      }, label));
    }
    const beats = $('#beats'); beats.innerHTML = '';
    for (let i = 0; i < meter; i++) beats.append(h('i'));
  },
  setRhythm(id) {
    const oldSpb = RHYTHMS[state.rhythm].meter * 4;
    state.rhythm = id;
    state.bpm = RHYTHMS[id].bpm;
    player.realign(oldSpb);
    this.changed({ full: true });
  },
  renderRhythms() {
    const box = $('#rhythms'); box.innerHTML = '';
    for (const [id, r] of Object.entries(RHYTHMS)) {
      box.append(h('button', { class: 'rh' + (state.rhythm === id ? ' on' : ''), onclick: () => this.setRhythm(id) },
        h('b', {}, r.name, h('em', { class: 'meter' }, `${r.meter}/4`)),
        h('span', {}, r.desc)));
    }
  },
  renderKeys() {
    const box = $('#piano'); box.innerHTML = '';
    const whites = [0, 2, 4, 5, 7, 9, 11];
    const blacks = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]]; // [음, 몇 번째 흰 건반 앞]
    whites.forEach(pc => box.append(h('button', {
      class: 'wk' + (state.key === pc ? ' on' : ''), title: `${NOTE_NAMES[pc]} (${KEY_LABEL[pc]})`,
      onclick: () => this.setKey(pc),
    }, h('span', {}, NOTE_NAMES[pc]))));
    blacks.forEach(([pc, at]) => box.append(h('button', {
      class: 'bk' + (state.key === pc ? ' on' : ''), style: `left:${(at / 7) * 100}%`, title: `${NOTE_NAMES[pc]} (${KEY_LABEL[pc]})`,
      onclick: () => this.setKey(pc),
    }, NOTE_NAMES[pc])));
    const modeBox = $('#mode'); modeBox.innerHTML = '';
    for (const [m, label] of [['major', '장조 · 밝게'], ['minor', '단조 · 쓸쓸하게']]) {
      modeBox.append(h('button', { class: state.mode === m ? 'on' : '', onclick: () => this.setMode(m) }, label));
    }
    $('#keyname').textContent = `${NOTE_NAMES[state.key]} ${state.mode === 'major' ? '장조' : '단조'} (${KEY_LABEL[state.key]}${state.mode === 'major' ? ' 장조' : ' 단조'})`;
  },
  setKey(pc) {
    state.key = pc;
    this.changed({ full: true });
    player.preview(state.chords[this.selBar] || state.chords[0]);
  },
  setMode(m) {
    if (state.mode === m) return;
    state.mode = m;
    const cur = PRESETS.find(p => p.id === state.preset);
    if (!cur || cur.mode !== m) { this.loadPreset(PRESETS.find(p => p.mode === m).id); return; }
    this.changed({ full: true });
  },
  renderTempo() {
    $('#tempo').value = state.bpm;
    $('#bpm').textContent = state.bpm;
  },
  renderPresets() {
    const sel = $('#preset'); sel.innerHTML = '';
    for (const mode of ['major', 'minor']) {
      const g = h('optgroup', { label: mode === 'major' ? '장조 (밝게)' : '단조 (쓸쓸하게)' });
      PRESETS.filter(p => p.mode === mode).forEach(p => g.append(h('option', { value: p.id }, p.name)));
      sel.append(g);
    }
    sel.append(h('option', { value: 'custom' }, '✎ 내가 만든 진행'));
    sel.value = PRESETS.some(p => p.id === state.preset) ? state.preset : 'custom';
  },
  loadPreset(id) {
    const p = PRESETS.find(x => x.id === id);
    if (!p) return;
    state.preset = id;
    state.mode = p.mode;
    const out = [];
    for (let i = 0; i < state.bars; i++) out.push(p.chords[i % p.chords.length]);
    state.chords = out;
    this.changed({ full: true });
  },
  renderBarCount() {
    const box = $('#barcount'); box.innerHTML = '';
    for (const n of [4, 8, 12, 16]) {
      box.append(h('button', { class: state.bars === n ? 'on' : '', onclick: () => this.setBars(n) }, `${n}마디`));
    }
  },
  setBars(n) {
    const old = state.chords.slice();
    state.chords = [];
    for (let i = 0; i < n; i++) state.chords.push(i < old.length ? old[i] : old[i % old.length]);
    state.bars = n;
    if (this.selBar >= n) this.selBar = 0;
    this.changed({ full: true });
  },
  renderBars() {
    const box = $('#bars'); box.innerHTML = '';
    const spb = RHYTHMS[state.rhythm].meter * 4;
    const [lo, hi] = arrange.melodyRange;
    state.chords.forEach((id, i) => {
      const c = CHORDS[id];
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 24'); svg.setAttribute('preserveAspectRatio', 'none');
      if (state.inst.melody.on && arrange.melody[i]) {
        for (const nt of arrange.melody[i]) {
          const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          r.setAttribute('x', (nt.pos / spb) * 100);
          r.setAttribute('width', Math.max(2, (nt.len / spb) * 100 - 1.5));
          r.setAttribute('y', 20 - ((nt.midi - lo) / (hi - lo)) * 18);
          r.setAttribute('height', 3.4); r.setAttribute('rx', 1.6);
          svg.append(r);
        }
      }
      box.append(h('button', {
        class: 'bar' + (i === this.selBar ? ' sel' : ''), 'data-bar': i,
        onclick: () => { this.selBar = i; this.renderBars(); this.renderPalette(); player.preview(id); },
      },
      h('span', { class: 'no' }, `${i + 1}`),
      h('span', { class: 'cn' }, theory.name(id, state.key)),
      h('span', { class: 'rn' }, c.roman),
      svg));
    });
    if (this.nowBar >= 0) this.markNow(this.nowBar, -1, true);
  },
  renderPalette() {
    const box = $('#palette'); box.innerHTML = '';
    box.append(h('h3', {}, `${this.selBar + 1}번째 마디 코드 고르기 `, h('small', {}, '누르면 소리가 나요')));
    const cur = state.chords[this.selBar];
    for (const g of PALETTE_GROUPS) {
      const chips = h('div', { class: 'chips' });
      g.ids.forEach(id => chips.append(h('button', {
        class: 'chip' + (cur === id ? ' on' : ''),
        onclick: () => {
          state.chords[this.selBar] = id;
          state.preset = 'custom';
          $('#preset').value = 'custom';
          player.preview(id);
          this.changed();
          this.renderPalette();
        },
      }, theory.name(id, state.key), h('small', {}, CHORDS[id].roman))));
      box.append(h('div', { class: 'pgroup' }, h('div', { class: 't' }, g.title), chips));
    }
  },
  renderInsts() {
    const box = $('#insts'); box.innerHTML = '';
    for (const it of INSTS) {
      const s = state.inst[it.id];
      const card = h('div', { class: 'inst' + (s.on ? '' : ' off'), style: `--c:${it.color}` });
      const tog = h('button', {
        class: 'tog' + (s.on ? ' on' : ''),
        onclick: () => { s.on = !s.on; synth.applyVolumes(); store.save(); this.renderInsts(); this.renderBars(); },
      }, s.on ? '켜짐' : '꺼짐');
      card.append(h('header', {}, h('span', { class: 'nm' }, h('i', { class: 'ic' }, it.icon), it.name), tog));
      card.append(h('p', {}, it.desc));
      const vol = h('input', { type: 'range', min: 0, max: 1, step: 0.01 });
      vol.value = s.vol;
      vol.addEventListener('input', () => { s.vol = +vol.value; synth.applyVolumes(); store.save(); });
      card.append(h('div', { class: 'row' }, h('span', {}, '크기'), vol));
      if (it.oct) {
        const seg = h('div', { class: 'seg small' });
        for (const [o, label] of [[-1, '낮게'], [0, '보통'], [1, '높게']]) {
          seg.append(h('button', { class: s.oct === o ? 'on' : '', onclick: () => { s.oct = o; this.changed(); this.renderInsts(); } }, label));
        }
        card.append(h('div', { class: 'row' }, h('span', {}, '옥타브'), seg));
      }
      if (it.id === 'melody') {
        const dens = h('input', { type: 'range', min: 0, max: 1, step: 0.05 });
        dens.value = state.melodyDensity;
        dens.addEventListener('change', () => { state.melodyDensity = +dens.value; this.changed(); });
        card.append(h('div', { class: 'row' }, h('span', {}, '음 개수'), dens));
        card.append(h('button', {
          class: 'dice', onclick: () => { state.melodySeed = Math.floor(Math.random() * 1e9); this.changed(); },
        }, '🎲 새 멜로디 짓기'));
      }
      box.append(card);
    }
  },
  nowBar: -1,
  markNow(bar, inBar, keep) {
    if (bar !== this.nowBar || keep) {
      document.querySelectorAll('.bar.now').forEach(el => el.classList.remove('now'));
      if (bar >= 0) { const el = document.querySelector(`.bar[data-bar="${bar}"]`); if (el) el.classList.add('now'); }
      this.nowBar = bar;
    }
    if (keep) return;
    const beat = inBar >= 0 ? Math.floor(inBar / 4) : -1;
    document.querySelectorAll('#beats i').forEach((el, i) => el.classList.toggle('on', i === beat));
    $('#pos').textContent = bar >= 0 ? `${bar + 1} / ${state.bars} 마디` : '멈춤';
  },
};

arrange.rebuild();
ui.init();
