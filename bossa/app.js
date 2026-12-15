'use strict';

/* =========================================================
   보사노바 작곡소 v2 · "직접 짜 보며 배우는" 작곡소
   - theory   : 코드 이름·구성음·음계·보이싱, 음과 코드의 관계(근음/3음/텐션…)
   - RHYTHMS  : 리듬 본보기 (2마디 단위, 16분음표 한 칸 = 1) → state.groove 칸으로 옮겨 직접 고친다
   - CHORD_INFO : 코드마다 역할(집·떠남·긴장·양념)·설명·다음에 어울리는 코드
   - sampler  : samples/ 의 실제 악기 녹음(MusyngKite 사운드폰트, CC BY-SA 3.0)을 불러와 음높이를 옮겨 연주
   - synth    : 녹음을 못 불러왔을 때 대신 쓰는 합성 소리 + 타악기(쉐이커·북)
   - arrange  : 마디마다 실제로 칠 음 (보이싱·베이스) + 멜로디 색인
   - melodyTools : 🎲 한 마디 아이디어, 앞 마디 따라 하기(동기 반복)
   - player   : 조금 앞서 예약하는 스케줄러
   - ui       : 화면 (① 리듬 ② 코드 ③ 멜로디 ④ 악단)
   데이터는 localStorage 'bossa.v1' 하나. 필드를 늘리면 store.normalize()에서 기본값.
   ========================================================= */

const NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const KEY_LABEL = ['도', '도#', '레', '미♭', '미', '파', '파#', '솔', '라♭', '라', '시♭', '시'];

// 코드 성질: tones = 구성음(근음 기준 반음 수), voicing = 기타로 잡을 음 (보사식 3·7·9·13)
// tens = 이 코드 위에서 '색깔 음(텐션)'으로 어울리는 음
const QUALITY = {
  maj7:   { suffix: 'maj7',   tones: [0, 4, 7, 11], voicing: [4, 7, 11, 14], tens: { 2: '9음', 9: '13음', 6: '♯11음' } },
  six:    { suffix: '6',      tones: [0, 4, 7, 9],  voicing: [4, 7, 9, 14],  tens: { 2: '9음', 11: '7음(maj7)' } },
  m7:     { suffix: 'm7',     tones: [0, 3, 7, 10], voicing: [3, 7, 10, 14], tens: { 2: '9음', 5: '11음' } },
  m6:     { suffix: 'm6',     tones: [0, 3, 7, 9],  voicing: [3, 7, 9, 14],  tens: { 2: '9음', 5: '11음' } },
  dom7:   { suffix: '7',      tones: [0, 4, 7, 10], voicing: [4, 9, 10, 14], tens: { 2: '9음', 9: '13음', 1: '♭9음', 3: '♯9음', 8: '♭13음' } },
  dom7b9: { suffix: '7(b9)',  tones: [0, 4, 7, 10], voicing: [4, 7, 10, 13], tens: { 1: '♭9음', 3: '♯9음', 8: '♭13음' } },
  sus:    { suffix: '7sus4',  tones: [0, 5, 7, 10], voicing: [5, 7, 10, 14], tens: { 2: '9음', 9: '13음' } },
  hdim:   { suffix: 'm7(b5)', tones: [0, 3, 6, 10], voicing: [3, 6, 10, 12], tens: { 5: '11음', 8: '♭13음' } },
  dim7:   { suffix: 'dim7',   tones: [0, 3, 6, 9],  voicing: [3, 6, 9, 12],  tens: { 2: '9음', 5: '11음', 8: '♭13음', 11: '7음(maj7)' } },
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

/* 코드의 역할. fn: home(집) / away(떠남) / tense(긴장) / spice(양념)
   next = 이 코드 다음에 오면 자연스러운 코드 */
const FN_LABEL = { home: '집', away: '떠남', tense: '긴장', spice: '양념' };
const CHORD_INFO = {
  'Imaj7':  { fn: 'home', tip: '노래의 집. 편하게 쉬는 자리예요. maj7(일곱 번째 음)이 살짝 얹혀서 그냥 "도미솔"보다 몽글하고 나른해요. 보사의 첫 마디는 대부분 여기서 시작해요.', next: ['ii7', 'vi7', 'II7', 'IVmaj7', 'I6'] },
  'I6':     { fn: 'home', tip: 'Imaj7의 형제. 일곱 번째 음 대신 여섯 번째 음을 얹어 더 소박하고 옛날 노래 같아요. Imaj7과 번갈아 치면 집 안에서 살랑 움직이는 느낌.', next: ['Imaj7', 'ii7', 'vi7', 'IVmaj7'] },
  'ii7':    { fn: 'away', tip: '집을 떠나 긴장(V7)으로 가는 준비 코드. ii7 → V7 → I 이 "투-파이브-원"은 재즈와 보사의 가장 기본 문장이에요.', next: ['V7', 'bII7', 'V7sus'] },
  'iii7':   { fn: 'home', tip: '집(I)과 음이 세 개나 겹치는 "집의 그림자". Imaj7 대신 쓰면 조금 흐린 날의 집 같아요. 흔히 VI7으로 이어져요.', next: ['VI7', 'vi7', 'IVmaj7'] },
  'IVmaj7': { fn: 'away', tip: '집에서 한 걸음 나온 넓은 들판. 밝고 탁 트였어요. 바로 다음에 ivm6(단조 그늘)을 붙이면 아련해져요.', next: ['iv6', 'iii7', 'Imaj7', '#ivdim', 'V7'] },
  'V7':     { fn: 'tense', tip: '가장 "집에 돌아가고 싶은" 코드. 다음에 Imaj7이 오면 "휴~" 하고 풀려요(해결). 긴장을 만들어야 풀리는 맛도 생겨요.', next: ['Imaj7', 'I6', 'im7', 'iii7'] },
  'V7sus':  { fn: 'tense', tip: 'V7의 긴장을 솜으로 감싼 코드. 세 번째 음 대신 네 번째 음을 써서 "기다림"이 길어져요. V7으로 넘어가거나 바로 집으로 가요.', next: ['V7', 'Imaj7', 'I6'] },
  'vi7':    { fn: 'home', tip: '장조 곡 안의 단조 코드. 집과 음이 많이 겹쳐 쉬는 느낌이지만 쓸쓸해요. 투-파이브(ii7 → V7)로 이어가기 좋아요.', next: ['ii7', 'II7', 'IVmaj7'] },
  'im7':    { fn: 'home', tip: '단조 곡의 집. 어둡고 차분하게 쉬는 자리예요.', next: ['ivm7', 'iiø', 'bVImaj7', 'im6'] },
  'im6':    { fn: 'home', tip: '단조 집에 여섯 번째 음(밝은 음)을 얹은 코드. 쓸쓸한데 은근히 따뜻해서 보사 단조곡이 즐겨 써요.', next: ['im7', 'ivm7', 'bVImaj7', 'iiø'] },
  'iiø':    { fn: 'away', tip: '단조판 ii7. 다섯 번째 음이 반음 내려가 그늘이 져요. iiø → V7(♭9) → im 이 "단조 투-파이브"예요.', next: ['V7b9'] },
  'bIIImaj7': { fn: 'home', tip: '단조 곡 속의 밝은 방. 같은 음들로 된 "나란한 장조"의 집이라, 잠깐 해가 드는 느낌이에요.', next: ['ivm7', 'bVImaj7', 'iiø'] },
  'ivm7':   { fn: 'away', tip: '단조 곡에서 집을 떠나는 코드. 쓸쓸함이 한 겹 더 쌓여요.', next: ['bVII7', 'iiø', 'V7b9', 'im7'] },
  'V7b9':   { fn: 'tense', tip: '단조 곡의 긴장 코드. ♭9(근음 바로 위 반음)가 들어가 애절하게 집(im)을 부릅니다.', next: ['im7', 'im6'] },
  'bVImaj7': { fn: 'away', tip: '단조 곡의 따뜻한 떠남. 베이스가 반음씩 내려가는 진행(im → ♭VI → V)에 자주 쓰여요.', next: ['ivm7', 'iiø', 'bVII7', 'V7b9'] },
  'bVII7':  { fn: 'tense', tip: '빌려온 긴장. V7보다 덜 날카롭게, 비스듬히 집으로 돌아가요.', next: ['im7', 'Imaj7', 'im6'] },
  'II7':    { fn: 'spice', tip: '원래 ii7(단조) 자리를 장조로 바꿔 밝게 들썩이게 만든 코드. "V7으로 가는 V7"(세컨더리 도미넌트)이라 ii7이나 V7을 부르고, 보사 명곡들이 둘째 악절에서 자주 써요.', next: ['ii7', 'V7', 'bII7'] },
  'VI7':    { fn: 'spice', tip: 'ii7로 가는 문(세컨더리 도미넌트). vi7 자리를 장조로 바꿔 "다음 코드로 끌려가는" 힘을 줘요.', next: ['ii7', 'II7'] },
  'III7':   { fn: 'spice', tip: 'vi7로 가는 문(세컨더리 도미넌트). 갑자기 마음이 쿵 하는 극적인 색이에요.', next: ['vi7', 'IVmaj7'] },
  'bII7':   { fn: 'spice', tip: 'V7 대신 쓰는 "반음 미끄럼틀"(트라이톤 대리). 베이스가 반음 위에서 집으로 쓱 내려와 아주 세련돼요. ii7 → ♭II7 → I 은 보사의 단골 문장이에요.', next: ['Imaj7', 'I6', 'im7'] },
  'iv6':    { fn: 'spice', tip: '장조 곡에 잠깐 드리우는 단조 그늘(빌려온 코드). IVmaj7 → ivm6 → Imaj7 은 해 질 녘처럼 아련하게 마무리해요.', next: ['Imaj7', 'iii7', 'I6'] },
  'viiø':   { fn: 'spice', tip: 'iii7(또는 vi7) 쪽으로 가는 단조 투-파이브의 첫 코드. 진행에 작은 골목길을 내 줘요.', next: ['III7', 'iii7'] },
  '#ivdim': { fn: 'spice', tip: 'IV에서 I로 베이스가 반음씩 올라가게 이어 주는 다리. 잠깐 아슬아슬했다가 집으로 들어가요.', next: ['Imaj7', 'I6', 'iii7'] },
  'I7':     { fn: 'spice', tip: '집을 일부러 긴장 코드로 바꿔 IV로 가는 문을 여는 코드(세컨더리 도미넌트).', next: ['IVmaj7', 'iv6'] },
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

/* ---------- 리듬 본보기 ----------
   meter = 한 마디의 박 수, 한 박 = 16분음표 4칸. 패턴은 2마디(meter*8칸) 길이.
   guitar/rim = 치는 칸, bass = [칸, 'R'(근음)/'5'(다섯째 음)], piano = 로즈 치는 칸, shaker = 몇 칸마다.
   고르면 state.groove 칸으로 옮겨지고, 그 뒤로는 칸을 직접 눌러 고친다. 큰북(kick)은 엄지(베이스)를 따라간다. */
const RHYTHMS = {
  classic: {
    name: '클래식 보사', meter: 4, bpm: 132,
    desc: '속삭이듯 조용한 기본 보사노바. 기타가 엇박을 콕콕 집어요.',
    guitar: [0, 3, 6, 10, 13, 18, 21, 25, 28],
    bass: [[0, 'R'], [6, '5'], [8, '5'], [14, 'R'], [16, 'R'], [22, '5'], [24, '5'], [30, 'R']],
    rim: [0, 3, 6, 10, 13, 18, 21, 25, 28],
    shaker: 1, piano: [0, 22],
  },
  ballad: {
    name: '느린 발라드 보사', meter: 4, bpm: 88,
    desc: '밤에 어울리는 느긋한 보사. 소리가 적고 길게 울려요.',
    guitar: [0, 6, 10, 16, 22, 27],
    bass: [[0, 'R'], [8, '5'], [16, 'R'], [24, '5'], [30, 'R']],
    rim: [4, 12, 20, 28],
    shaker: 2, piano: [0, 16],
  },
  samba: {
    name: '경쾌한 삼바 보사', meter: 4, bpm: 156,
    desc: '발걸음이 빨라지는 밝은 보사. 기타와 북이 더 촘촘해요.',
    guitar: [0, 3, 6, 8, 10, 13, 16, 19, 22, 24, 26, 29],
    bass: [[0, 'R'], [6, '5'], [8, '5'], [14, 'R'], [16, 'R'], [22, '5'], [24, '5'], [30, 'R']],
    rim: [0, 3, 6, 10, 12, 18, 21, 24, 28],
    shaker: 1, piano: [6, 14, 22, 30],
  },
  waltz: {
    name: '보사 왈츠', meter: 3, bpm: 126,
    desc: '하나-둘-셋, 세 박으로 빙글 도는 보사.',
    guitar: [4, 8, 14, 16, 20],
    bass: [[0, 'R'], [8, '5'], [12, 'R'], [20, '5']],
    rim: [4, 10, 16, 22],
    shaker: 1, piano: [0, 16],
  },
};

const LANES = [
  { id: 'guitar', name: '기타 손가락', sub: '화음을 콕', icon: '🎸', inst: 'guitar' },
  { id: 'thumb',  name: '엄지 · 베이스', sub: '누를 때마다 근음→5음→끔', icon: '👍', inst: 'bass' },
  { id: 'rim',    name: '림 (북 테두리)', sub: '딱', icon: '🥢', inst: 'drums' },
  { id: 'piano',  name: '로즈 피아노', sub: '길게 깔기', icon: '🎹', inst: 'piano' },
];

const INSTS = [
  { id: 'guitar', name: '나일론 기타', icon: '🎸', color: 'var(--sun)',  desc: '보사의 심장. 엇박에 코드를 콕콕 뜯어요.', oct: true },
  { id: 'bass',   name: '콘트라베이스', icon: '🎻', color: 'var(--teal)', desc: '둥- 둥- 바닥을 받쳐 주는 낮은 소리.', oct: true },
  { id: 'piano',  name: '로즈 피아노', icon: '🎹', color: 'var(--red)',  desc: '둥글게 울리는 전기 피아노가 뒤에서 은은하게.', oct: true },
  { id: 'drums',  name: '타악기',      icon: '🥁', color: 'var(--ink)',  desc: '쉐이커 사각사각, 림 딱, 낮은 북 둥.', oct: false },
  { id: 'melody', name: '플루트 멜로디', icon: '🪈', color: 'var(--sky)', desc: '③에서 직접 쓴 노래 선율을 불어요.', oct: true },
];

const TABS = [
  { id: 'groove', n: '①', name: '리듬 짜기' },
  { id: 'chords', n: '②', name: '코드 진행' },
  { id: 'melody', n: '③', name: '멜로디 쓰기' },
  { id: 'band',   n: '④', name: '악단 · 소리' },
];

const MEL_LO = -5, MEL_HI = 19; // 멜로디 롤에 보이는 음 범위 (키의 으뜸음 기준 반음 수)

/* ---------- 상태 ---------- */
function grooveFrom(id) {
  const R = RHYTHMS[id], L = R.meter * 8;
  const g = { guitar: Array(L).fill(0), thumb: Array(L).fill(''), rim: Array(L).fill(0), piano: Array(L).fill(0), shaker: R.shaker };
  R.guitar.forEach(p => { g.guitar[p] = 1; });
  R.bass.forEach(([p, d]) => { g.thumb[p] = d; });
  R.rim.forEach(p => { g.rim[p] = 1; });
  R.piano.forEach(p => { g.piano[p] = 1; });
  return g;
}

const DEFAULTS = {
  rhythm: 'classic', meter: 4, groove: grooveFrom('classic'), anticipate: true,
  key: 0, mode: 'major', bpm: 132,
  bars: 8, preset: 'twofive', chords: PRESETS[0].chords.slice(),
  melody: [], noteLen: 2, phrase: 0, loopPhrase: false,
  humanize: true, tab: 'groove',
  inst: {
    guitar: { on: true, vol: 0.8, oct: 0 },
    bass:   { on: true, vol: 0.75, oct: 0 },
    piano:  { on: true, vol: 0.45, oct: 0 },
    drums:  { on: true, vol: 0.6, oct: 0 },
    melody: { on: true, vol: 0.7, oct: 0 },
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
    if (!RHYTHMS[out.rhythm] && out.rhythm !== 'custom') out.rhythm = 'classic';
    if (out.meter !== 3 && out.meter !== 4) out.meter = RHYTHMS[out.rhythm] ? RHYTHMS[out.rhythm].meter : 4;
    const L = out.meter * 8, g = out.groove;
    const okLane = (a, f) => Array.isArray(a) && a.length === L && a.every(f);
    if (!g || !okLane(g.guitar, x => x === 0 || x === 1) || !okLane(g.thumb, x => ['', 'R', '5'].includes(x))
      || !okLane(g.rim, x => x === 0 || x === 1) || !okLane(g.piano, x => x === 0 || x === 1)) {
      const id = RHYTHMS[out.rhythm] && RHYTHMS[out.rhythm].meter === out.meter
        ? out.rhythm : Object.keys(RHYTHMS).find(k => RHYTHMS[k].meter === out.meter);
      out.groove = grooveFrom(id);
      out.rhythm = id;
    }
    if (out.groove.shaker !== 2) out.groove.shaker = 1;
    out.anticipate = out.anticipate !== false;
    if (!(out.key >= 0 && out.key < 12)) out.key = 0;
    if (out.mode !== 'minor') out.mode = 'major';
    if (![4, 8, 12, 16].includes(out.bars)) out.bars = 8;
    out.bpm = Math.min(190, Math.max(60, +out.bpm || 132));
    out.chords = Array.isArray(out.chords) ? out.chords.filter(c => CHORDS[c]) : [];
    if (!out.chords.length) out.chords = PRESETS[0].chords.slice();
    while (out.chords.length < out.bars) out.chords.push(out.chords[out.chords.length % Math.max(1, out.chords.length)]);
    out.chords.length = out.bars;
    const spb = out.meter * 4;
    out.melody = (Array.isArray(out.melody) ? out.melody : []).filter(nt => nt
      && Number.isInteger(nt.bar) && nt.bar >= 0 && nt.bar < out.bars
      && Number.isInteger(nt.pos) && nt.pos >= 0 && nt.pos < spb
      && Number.isInteger(nt.n) && nt.n >= MEL_LO && nt.n <= MEL_HI && nt.len >= 1)
      .map(nt => ({ bar: nt.bar, pos: nt.pos, len: Math.min(32, Math.round(nt.len)), n: nt.n }));
    if (![1, 2, 3, 4, 6, 8].includes(out.noteLen)) out.noteLen = 2;
    if (!(out.phrase >= 0 && out.phrase * 4 < out.bars)) out.phrase = 0;
    out.loopPhrase = !!out.loopPhrase;
    if (!TABS.some(t => t.id === out.tab)) out.tab = 'groove';
    delete out.melodySeed; delete out.melodyDensity;
    return out;
  },
  save() { try { localStorage.setItem(this.KEY, JSON.stringify(state)); } catch (e) { /* 저장 실패는 무시 */ } },
};

let state = store.load();
const spbOf = () => state.meter * 4;

/* ---------- 음악 이론 ---------- */
const theory = {
  mtof: m => 440 * Math.pow(2, (m - 69) / 12),
  root(id, key) { return (key + CHORDS[id].off) % 12; },
  name(id, key) { return NOTE_NAMES[this.root(id, key)] + QUALITY[CHORDS[id].q].suffix; },
  tones(id, key) {
    const r = this.root(id, key);
    return QUALITY[CHORDS[id].q].tones.map(t => (r + t) % 12);
  },
  modeScale(mode) { return mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]; },
  // 멜로디가 쓸 음: 코드 구성음 + 텐션 + 키 음계 중 구성음과 반음으로 부딪히지 않는 음
  scale(id, key, mode) {
    const ct = new Set(this.tones(id, key));
    const out = new Set(ct);
    const r = this.root(id, key);
    for (const t of Object.keys(QUALITY[CHORDS[id].q].tens)) out.add((r + +t) % 12);
    for (const b of this.modeScale(mode)) {
      const pc = (b + key) % 12;
      if (ct.has(pc)) continue;
      if (ct.has((pc + 1) % 12) || ct.has((pc + 11) % 12)) continue;
      out.add(pc);
    }
    return out;
  },
  // 음(pc)이 코드(id)에게 무엇인지: kind = root / chord / tension / scale / out
  relation(pc, id, key, mode) {
    const r = this.root(id, key), iv = ((pc - r) % 12 + 12) % 12;
    const Q = QUALITY[CHORDS[id].q];
    const ti = Q.tones.indexOf(iv);
    if (ti === 0) return { kind: 'root', label: '근음' };
    if (ti > 0) {
      const names = { 3: '3음', 4: '3음', 5: '4음', 6: '♭5음', 7: '5음', 8: '♯5음', 9: CHORDS[id].q === 'dim7' ? '7음' : '6음', 10: '7음', 11: '7음' };
      return { kind: 'chord', label: names[iv] || '화음 음' };
    }
    if (Q.tens[iv]) return { kind: 'tension', label: Q.tens[iv] };
    const inKey = this.modeScale(mode).map(b => (b + key) % 12).includes(pc);
    return inKey ? { kind: 'scale', label: '음계 음' } : { kind: 'out', label: '음계 밖 반음' };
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
  // 멜로디 n(으뜸음 기준 반음 수) → 실제 음 높이. 으뜸음이 C4 근처(55~65)에 오게 둔다
  melBase() { return 60 + (state.key > 6 ? state.key - 12 : state.key); },
  melMidi(n) { return this.melBase() + n + 12 * state.inst.melody.oct; },
  melPc(n) { return ((state.key + n) % 12 + 12) % 12; },
};

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* ---------- 코드 진행에서 '문장' 찾기 ---------- */
const TONICS = ['Imaj7', 'I6', 'im7', 'im6'];
function linkLabel(a, b) {
  if (a === 'ii7' && ['V7', 'V7sus', 'bII7'].includes(b)) return '투-파이브 (떠남 → 긴장)';
  if (a === 'iiø' && b === 'V7b9') return '단조 투-파이브';
  if (['V7', 'V7sus', 'V7b9', 'bVII7'].includes(a) && TONICS.includes(b)) return '해결 (긴장 → 집)';
  if (a === 'bII7' && TONICS.includes(b)) return '반음 미끄럼 해결';
  if (a === 'V7sus' && b === 'V7') return '솜 긴장 → 진짜 긴장';
  if (a === 'II7' && ['ii7', 'V7'].includes(b)) return '세컨더리 도미넌트 → ' + CHORDS[b].roman;
  if (a === 'VI7' && b === 'ii7') return '세컨더리 도미넌트 → iim7';
  if (a === 'III7' && b === 'vi7') return '세컨더리 도미넌트 → vim7';
  if (a === 'I7' && ['IVmaj7', 'iv6'].includes(b)) return '세컨더리 도미넌트 → IV';
  if (a === 'IVmaj7' && b === 'iv6') return '장조 → 단조 그늘';
  if (a === 'iii7' && b === 'VI7') return '집의 그림자 → 문 열기';
  return '';
}

/* ---------- 편곡: 마디마다 칠 음 ---------- */
const arrange = {
  guitar: [], piano: [], bass: [], melAt: new Map(),
  rebuild() {
    const n = state.bars, key = state.key;
    this.guitar = []; this.piano = []; this.bass = [];
    let pg = null, pp = null;
    for (let i = 0; i < n; i++) {
      const id = state.chords[i];
      pg = theory.voicing(id, key, 62 + 12 * state.inst.guitar.oct, pg);
      pp = theory.voicing(id, key, 67 + 12 * state.inst.piano.oct, pp);
      this.guitar.push(pg); this.piano.push(pp);
      const t = theory.tones(id, key);
      const R = 36 + t[0] + 12 * state.inst.bass.oct;
      const deg = pc => { let m = R + ((pc - t[0] + 12) % 12); if (m > R + 9) m -= 12; return m; };
      this.bass.push({ R, '5': deg(t[2]) });
    }
    this.indexMelody();
  },
  indexMelody() {
    const spb = spbOf();
    this.melAt = new Map();
    for (const nt of state.melody) {
      const k = nt.bar * spb + nt.pos;
      if (!this.melAt.has(k)) this.melAt.set(k, []);
      this.melAt.get(k).push(nt);
    }
  },
};

/* ---------- 멜로디 도구 ---------- */
const melodyTools = {
  abs: nt => nt.bar * spbOf() + nt.pos,
  inBar(bar) { return state.melody.filter(nt => nt.bar === bar).sort((a, b) => a.pos - b.pos); },
  // 새 음을 넣을 때 겹치는 음 정리 (멜로디는 한 번에 한 음)
  place(nt) {
    const spb = spbOf(), a = nt.bar * spb + nt.pos, b = a + nt.len;
    state.melody = state.melody.filter(o => {
      if (o === nt) return true;
      const oa = o.bar * spb + o.pos;
      return !(oa >= a && oa < b);
    });
    for (const o of state.melody) {
      if (o === nt) continue;
      const oa = o.bar * spb + o.pos;
      if (oa < a && oa + o.len > a) o.len = a - oa;
    }
    if (!state.melody.includes(nt)) state.melody.push(nt);
  },
  prevNote(bar) {
    const before = state.melody.filter(nt => nt.bar < bar).sort((x, y) => this.abs(y) - this.abs(x));
    return before[0] || null;
  },
  pool(id) {
    const sc = theory.scale(id, state.key, state.mode), out = [];
    for (let n = 2; n <= 19; n++) if (sc.has(theory.melPc(n))) out.push(n);
    return out;
  },
  // 🎲 한 마디 아이디어: 센 박엔 코드 음, 사이는 음계를 한두 칸씩 걷는다. 네 마디마다 길게 쉬어 간다.
  idea(bar, rnd = Math.random) {
    const spb = spbOf(), id = state.chords[bar];
    const pool = this.pool(id);
    const tones = new Set(theory.tones(id, state.key));
    const chordPool = pool.filter(n => tones.has(theory.melPc(n)));
    const tensPool = pool.filter(n => theory.relation(theory.melPc(n), id, state.key, state.mode).kind === 'tension');
    const phraseEnd = bar % 4 === 3;
    const cand = spb === 16 ? [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14] : [0, 2, 3, 4, 6, 8, 10];
    const weight = p => (p % 4 === 0 ? 1.0 : p % 2 === 0 ? 1.4 : 0.6);
    let poss;
    if (phraseEnd) poss = [rnd() < 0.5 ? 0 : 2];
    else {
      const count = Math.max(2, Math.round(3 + (rnd() - 0.5) * 2.5));
      const c = cand.slice();
      if (rnd() < 0.4) c.shift(); // 첫 박은 쉬고 엇박에 들어가기
      poss = [];
      while (poss.length < count && c.length) {
        const total = c.reduce((s, p) => s + weight(p), 0);
        let x = rnd() * total, j = 0;
        for (; j < c.length - 1; j++) { x -= weight(c[j]); if (x <= 0) break; }
        poss.push(c[j]); c.splice(j, 1);
      }
      poss.sort((a, b) => a - b);
    }
    const prevNt = this.prevNote(bar);
    let prev = prevNt ? prevNt.n : 10, dir = rnd() < 0.5 ? 1 : -1;
    const notes = [];
    poss.forEach((pos, k) => {
      const next = k + 1 < poss.length ? poss[k + 1] : spb;
      let len = next - pos;
      if (!phraseEnd && k === poss.length - 1) len = Math.min(len, 3 + Math.floor(rnd() * 5));
      if (len > 2 && rnd() < 0.25) len -= 1;
      const strong = pos % 8 === 0 || phraseEnd || len >= 4;
      let n;
      if (strong && chordPool.length) {
        // 긴 음엔 가끔 텐션(9·13음)을 얹어 보사다운 색을 낸다
        const src = len >= 4 && tensPool.length && rnd() < 0.45 ? tensPool : chordPool;
        const target = prev + dir * 2;
        n = src.slice().sort((a, b) => (Math.abs(a - target) + rnd() * 2) - (Math.abs(b - target) + rnd() * 2))[0];
      } else {
        let idx = 0, bd = Infinity;
        pool.forEach((m, i) => { const dd = Math.abs(m - prev); if (dd < bd) { bd = dd; idx = i; } });
        idx += dir * (rnd() < 0.7 ? 1 : 2);
        if (idx <= 0 || idx >= pool.length - 1) dir = -dir;
        idx = Math.max(0, Math.min(pool.length - 1, idx));
        n = pool[idx];
      }
      if (rnd() < 0.22) dir = -dir;
      if (n >= 17) dir = -1;
      if (n <= 4) dir = 1;
      notes.push({ bar, pos, len, n });
      prev = n;
    });
    state.melody = state.melody.filter(nt => nt.bar !== bar).concat(notes);
  },
  // 앞 마디 따라 하기: 리듬은 그대로, 음은 코드가 움직인 만큼 옮긴 뒤 새 코드의 음계에 맞춘다 (동기 반복·순차 진행)
  follow(bar) {
    if (bar === 0) return false;
    const src = this.inBar(bar - 1);
    if (!src.length) return false;
    const a = theory.root(state.chords[bar - 1], state.key), b = theory.root(state.chords[bar], state.key);
    let shift = ((b - a) % 12 + 12) % 12;
    if (shift > 6) shift -= 12;
    const pool = this.pool(state.chords[bar]);
    const notes = src.map(nt => {
      const want = nt.n + shift;
      const n = pool.slice().sort((x, y) => Math.abs(x - want) - Math.abs(y - want))[0];
      return { bar, pos: nt.pos, len: nt.len, n: Math.max(MEL_LO, Math.min(MEL_HI, n)) };
    });
    state.melody = state.melody.filter(nt => nt.bar !== bar).concat(notes);
    return true;
  },
};

/* ---------- 실제 악기 녹음 ---------- */
const SAMPLE_SETS = {
  guitar: { dir: 'guitar', notes: range(40, 88, 3), release: 0.16 },
  bass:   { dir: 'bass',   notes: range(28, 64, 3), release: 0.07 },
  piano:  { dir: 'rhodes', notes: range(45, 96, 3), release: 0.22 },
  melody: { dir: 'flute',  notes: range(59, 98, 3), release: 0.07 },
  wood:   { dir: 'wood',   notes: [72, 79], release: 0.03 },
};
function range(a, b, step) { const out = []; for (let x = a; x <= b; x += step) out.push(x); return out; }

const sampler = {
  files: {}, sets: {}, loaded: 0, total: 0, status: 'idle', ready: null,
  // 화면이 열리자마자 파일만 미리 받아 둔다 (소리 해독은 AudioContext가 생긴 뒤)
  prefetch() {
    for (const [inst, s] of Object.entries(SAMPLE_SETS)) {
      for (const n of s.notes) {
        this.total++;
        this.files[inst + n] = fetch(`samples/${s.dir}/${n}.mp3`).then(r => {
          if (!r.ok) throw new Error(r.status);
          return r.arrayBuffer();
        });
      }
    }
    this.status = 'loading';
  },
  decodeAll(ctx) {
    if (this.ready) return this.ready;
    const jobs = [];
    for (const [inst, s] of Object.entries(SAMPLE_SETS)) {
      this.sets[inst] = [];
      for (const n of s.notes) {
        jobs.push(this.files[inst + n]
          .then(ab => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
          .then(buf => {
            this.sets[inst].push(this.meta(buf, n));
            this.loaded++;
            ui.renderLoad();
          })
          .catch(() => { this.loaded++; ui.renderLoad(); }));
      }
    }
    this.ready = Promise.all(jobs).then(() => {
      for (const arr of Object.values(this.sets)) arr.sort((a, b) => a.n - b.n);
      this.status = Object.values(this.sets).every(a => a.length) ? 'ready' : 'partial';
      ui.renderLoad();
    });
    return this.ready;
  },
  // 녹음 앞의 빈 부분을 건너뛰고, 음마다 크기를 맞춘다
  meta(buf, n) {
    const d = buf.getChannelData(0);
    let peak = 0;
    for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
    let on = 0;
    while (on < d.length && Math.abs(d[on]) < peak * 0.04) on++;
    return { n, buf, off: Math.max(0, on / buf.sampleRate - 0.003), norm: peak ? 0.55 / peak : 1 };
  },
  pick(inst, midi) {
    const arr = this.sets[inst];
    if (!arr || !arr.length) return null;
    let best = arr[0];
    for (const s of arr) if (Math.abs(s.n - midi) < Math.abs(best.n - midi)) best = s;
    return best;
  },
};

/* ---------- 소리 ---------- */
const synth = {
  ctx: null,
  init() {
    if (this.ctx) return;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 3; this.comp.knee.value = 10;
    this.comp.attack.value = 0.008; this.comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.gain.value = 0.8;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.recDest = ctx.createMediaStreamDestination(); this.comp.connect(this.recDest);

    // 작은 나무 방 울림 (어두운 잔향)
    this.verb = ctx.createConvolver(); this.verb.buffer = this.impulse(1.8);
    const vg = ctx.createGain(); vg.gain.value = 0.7;
    this.verb.connect(vg); vg.connect(this.master);

    const cfg = {
      guitar: { pan: -0.22, send: 0.18, lp: 9000 },
      bass:   { pan: 0.05,  send: 0.05, lp: 2500 },
      piano:  { pan: 0.28,  send: 0.24, lp: 7000 },
      drums:  { pan: 0.12,  send: 0.12, lp: 12000 },
      melody: { pan: 0.08,  send: 0.3,  lp: 9000 },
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
    sampler.decodeAll(ctx);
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
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += ((Math.random() * 2 - 1) - lp) * 0.35; // 고음을 깎아 나무 방처럼
        d[i] = lp * Math.pow(1 - i / len, 3.2) * 0.9;
      }
    }
    return buf;
  },
  // 녹음된 악기 한 음. 가장 가까운 녹음을 골라 음높이만 옮긴다
  sample(inst, midi, t, len, vel) {
    const s = sampler.pick(inst, midi);
    if (!s) return false;
    const ctx = this.ctx, rel = SAMPLE_SETS[inst].release;
    const src = ctx.createBufferSource(); src.buffer = s.buf;
    src.playbackRate.value = Math.pow(2, (midi - s.n) / 12);
    const g = ctx.createGain();
    const v = vel * s.norm;
    if (inst === 'melody') { // 숨이 들어가며 부드럽게 시작
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(v, t + 0.025);
    } else g.gain.setValueAtTime(v, t);
    g.gain.setTargetAtTime(0, t + len, rel);
    const bus = inst === 'wood' ? 'drums' : inst;
    src.connect(g); g.connect(this.bus[bus].input);
    const playable = (s.buf.duration - s.off) / src.playbackRate.value;
    if (inst === 'melody' && len > playable - 0.3) { // 긴 플루트 음은 가운데를 이어 붙여 늘인다
      src.loop = true; src.loopStart = 1.0; src.loopEnd = Math.min(2.8, s.buf.duration - 0.1);
    }
    src.start(t, s.off);
    src.stop(t + len + rel * 7);
    return true;
  },
  // 각 악기: 녹음이 있으면 녹음, 없으면 합성 소리
  play(inst, midi, t, len, vel) {
    if (this.sample(inst, midi, t, len, vel)) return;
    if (inst === 'guitar' || inst === 'bass') this.pluck(inst, midi, t, len, vel * 0.9);
    else if (inst === 'piano') this.ep(midi, t, len, vel);
    else if (inst === 'melody') this.flute(midi, t, len, vel);
  },
  // (대체용) 카플러스-스트롱: 잡음 한 주기를 되먹이며 평균내면 뜯은 줄 소리가 된다
  pluckBuffer(kind, midi) {
    const key = kind + midi;
    if (this.cache.has(key)) return this.cache.get(key);
    const ctx = this.ctx, sr = ctx.sampleRate, f = theory.mtof(midi);
    const P = Math.max(2, Math.floor(sr / f - 0.5));
    const N = Math.floor(sr * (kind === 'bass' ? 2.0 : 2.4));
    const buf = ctx.createBuffer(1, N, sr), d = buf.getChannelData(0);
    const ex = new Float32Array(P);
    for (let i = 0; i < P; i++) ex[i] = Math.random() * 2 - 1;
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
    const damp = Math.exp(-1 / (f * (kind === 'bass' ? 0.9 : 1.2)));
    if (P < N) d[P] = damp * 0.5 * (d[0] + d[P - 1]);
    for (let i = P + 1; i < N; i++) d[i] = damp * 0.5 * (d[i - P] + d[i - P - 1]);
    const item = { buf, rate: f * (P + 0.5) / sr };
    this.cache.set(key, item);
    return item;
  },
  pluck(kind, midi, t, len, vel) {
    const ctx = this.ctx, { buf, rate } = this.pluckBuffer(kind, Math.round(midi));
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.setTargetAtTime(0, t + len, kind === 'bass' ? 0.05 : 0.08);
    src.connect(g); g.connect(this.bus[kind].input);
    src.start(t); src.stop(t + len + 0.6);
  },
  osc(type, f) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; return o; },
  ep(midi, t, len, vel) {
    const ctx = this.ctx, f = theory.mtof(midi);
    const car = this.osc('sine', f), mod = this.osc('sine', f);
    const mg = ctx.createGain();
    mg.gain.setValueAtTime(f * 1.6, t);
    mg.gain.exponentialRampToValueAtTime(f * 0.2, t + 0.8);
    mod.connect(mg); mg.connect(car.frequency);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(vel * 0.3, t + 0.006);
    amp.gain.setTargetAtTime(vel * 0.15, t + 0.01, 0.5);
    amp.gain.setTargetAtTime(0, t + len, 0.12);
    car.connect(amp); amp.connect(this.bus.piano.input);
    for (const o of [car, mod]) { o.start(t); o.stop(t + len + 0.9); }
  },
  flute(midi, t, len, vel) {
    const ctx = this.ctx, f = theory.mtof(midi);
    const o1 = this.osc('sine', f), o2 = this.osc('sine', f * 2);
    const g2 = ctx.createGain(); g2.gain.value = 0.18;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(vel * 0.2, t + 0.05);
    amp.gain.setTargetAtTime(0, t + Math.max(0.06, len - 0.03), 0.05);
    o1.connect(amp); o2.connect(g2); g2.connect(amp);
    amp.connect(this.bus.melody.input);
    for (const o of [o1, o2]) { o.start(t); o.stop(t + len + 0.4); }
  },
  // 쉐이커: 모래알 소리 = 높은 잡음을 짧게
  shaker(t, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 7500 + Math.random() * 1500; bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.4, t + 0.012);
    g.gain.setTargetAtTime(0, t + 0.016, 0.028);
    src.connect(bp); bp.connect(g); g.connect(this.bus.drums.input);
    src.start(t, Math.random() * 0.8); src.stop(t + 0.18);
  },
  // 림(크로스 스틱): 나무 블록 녹음을 낮게 + 짧게
  rim(t, vel) {
    const s = sampler.pick('wood', 72);
    if (s) {
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = s.buf; src.playbackRate.value = 0.8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(vel * s.norm * 0.75, t);
      g.gain.setTargetAtTime(0, t + 0.02, 0.025);
      src.connect(g); g.connect(this.bus.drums.input);
      src.start(t, s.off); src.stop(t + 0.2);
      return;
    }
    const ctx = this.ctx, o = this.osc('triangle', 1750);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel * 0.35, t); g.gain.setTargetAtTime(0, t + 0.002, 0.012);
    o.connect(g); g.connect(this.bus.drums.input);
    o.start(t); o.stop(t + 0.1);
  },
  // 큰북(수르두 느낌): 낮고 둥근 쿵
  kick(t, vel) {
    const ctx = this.ctx;
    const o = this.osc('sine', 82);
    o.frequency.setValueAtTime(82, t);
    o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vel * 0.85, t + 0.006);
    g.gain.setTargetAtTime(0, t + 0.02, 0.16);
    o.connect(g); g.connect(this.bus.drums.input);
    o.start(t); o.stop(t + 0.9);
  },
};

/* ---------- 연주 ---------- */
const player = {
  playing: false, step: 0, nextTime: 0, timer: null, lookahead: 0.12,
  stepDur() { return 60 / state.bpm / 4; },
  async ensureAudio() {
    synth.init();
    if (synth.ctx.state !== 'running') await synth.ctx.resume();
  },
  async start() {
    await this.ensureAudio();
    if (sampler.status !== 'ready' && sampler.status !== 'partial') {
      ui.renderLoad();
      await Promise.race([sampler.ready, new Promise(r => setTimeout(r, 12000))]);
    }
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
  // 반복할 마디 범위 (이 악절만 반복이면 그 네 마디)
  span() {
    if (state.loopPhrase) {
      const a = state.phrase * 4;
      return [a, Math.min(4, state.bars - a)];
    }
    return [0, state.bars];
  },
  restartBar() {
    if (!this.playing) return;
    this.step = 0;
  },
  schedule(step, t) {
    const g = state.groove, spb = spbOf(), L = spb * 2, sd = this.stepDur();
    const [from, count] = this.span();
    const s = step % (count * spb);
    const bar = from + Math.floor(s / spb), inBar = s % spb, pos = (bar * spb + inBar) % L;
    const nb = bar + 1 < from + count ? bar + 1 : from;
    const cb = state.anticipate && inBar >= spb - 3 ? nb : bar; // 당겨치기
    const now = synth.ctx.currentTime;
    const jit = () => (state.humanize ? (Math.random() - 0.5) * 0.014 : 0);
    const at = x => Math.max(now + 0.005, x);
    const solo = ui.solo;
    const lane = id => !solo || solo === id;

    setTimeout(() => { if (this.playing) ui.markNow(bar, inBar, pos); }, Math.max(0, (t - now) * 1000));

    const gap = (arr, p, cap) => { for (let d = 1; d <= cap; d++) if (arr[(p + d) % L]) return d; return cap; };

    if (g.guitar[pos] && lane('guitar')) {
      const len = gap(g.guitar, pos, 5) * sd * 0.95;
      const notes = arrange.guitar[cb], tt = at(t + jit());
      const accent = inBar === 0 ? 1 : 0.85;
      // 손가락 세 개가 거의 동시에 뜯되, 아주 살짝 아래→위로
      notes.forEach((m, i) => synth.play('guitar', m, tt + i * 0.004, len, 0.34 * accent * (i === notes.length - 1 ? 1.1 : 0.88) * (0.92 + Math.random() * 0.12)));
    }
    if (g.thumb[pos] && lane('thumb')) {
      const deg = g.thumb[pos], len = gap(g.thumb, pos, 8) * sd * 0.95;
      synth.play('bass', arrange.bass[cb][deg], at(t + jit() * 0.5), len, deg === 'R' ? 0.95 : 0.8);
    }
    if (g.piano[pos] && lane('piano')) {
      const len = gap(g.piano, pos, 12) * sd, tt = at(t + jit());
      arrange.piano[cb].forEach((m, i) => synth.play('piano', m, tt + i * 0.005, len, 0.3));
    }
    if (!solo) {
      const mel = arrange.melAt.get(bar * spb + inBar);
      if (mel) for (const nt of mel) synth.play('melody', theory.melMidi(nt.n), at(t + jit() * 0.5), nt.len * sd * 0.96, 0.85);
    }
    if (state.inst.drums.on) {
      if (!solo && step % g.shaker === 0) {
        const v = inBar % 4 === 2 ? 1 : inBar % 4 === 0 ? 0.55 : 0.35;
        synth.shaker(at(t + jit() * 0.6), 0.55 * v);
      }
      if (g.rim[pos] && lane('rim')) synth.rim(at(t + jit() * 0.5), 0.55);
      if (g.thumb[pos] && (lane('thumb'))) {
        const v = inBar % 4 === 0 ? (g.thumb[pos] === '5' ? 0.7 : 0.45) : 0.22;
        synth.kick(at(t), v);
      }
    }
  },
  // 코드 한 번 들려주기 (코드를 고를 때)
  async preview(id) {
    await this.ensureAudio();
    const t = synth.ctx.currentTime + 0.03;
    const v = theory.voicing(id, state.key, 62 + 12 * state.inst.guitar.oct, null);
    const r = 36 + theory.root(id, state.key) + 12 * state.inst.bass.oct;
    synth.play('bass', r, t, 1.2, 0.85);
    v.forEach((m, i) => synth.play('guitar', m, t + 0.02 + i * 0.035, 1.5, 0.3));
  },
  async previewNote(n) {
    await this.ensureAudio();
    synth.play('melody', theory.melMidi(n), synth.ctx.currentTime + 0.02, 0.45, 0.8);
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
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k);
  return el;
};
const lesson = (title, html, open) => h('details', { class: 'lesson', open: open ? '' : null },
  h('summary', {}, '📖 ', title), h('div', { class: 'lesson-body', html }));

const ui = {
  selBar: 0, solo: null, selNote: null, nowBar: -1,
  init() {
    $('#play').addEventListener('click', () => this.togglePlay());
    $('#rec').addEventListener('click', () => this.toggleRec());
    document.addEventListener('keydown', e => this.onKey(e));
    $('#tempo').addEventListener('input', e => { state.bpm = +e.target.value; this.renderTempo(); store.save(); });
    $('#humanize').addEventListener('change', e => { state.humanize = e.target.checked; store.save(); });
    $('#loopPhrase').addEventListener('change', e => { state.loopPhrase = e.target.checked; store.save(); player.restartBar(); });
    this.renderAll();
  },
  onKey(e) {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); this.togglePlay(); return; }
    if (state.tab !== 'melody' || !this.selNote) return;
    const nt = this.selNote;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      state.melody = state.melody.filter(x => x !== nt); this.selNote = null; this.melChanged('지웠어요.');
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      nt.n = Math.max(MEL_LO, Math.min(MEL_HI, nt.n + (e.key === 'ArrowUp' ? 1 : -1)));
      player.previewNote(nt.n); this.melChanged(this.explain(nt));
    }
  },
  changed(opts = {}) {
    store.save();
    arrange.rebuild();
    if (opts.full) this.renderAll(); else this.renderTab();
  },
  renderAll() {
    this.renderMeter(); this.renderKeys(); this.renderTempo(); this.renderTabs(); this.renderTab(); this.renderLoad();
    $('#humanize').checked = state.humanize;
    $('#loopPhrase').checked = state.loopPhrase;
  },
  async togglePlay() {
    if (player.playing) { recorder.stop(); player.stop(); }
    else { $('#play').textContent = '… 준비 중'; await player.start(); }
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
  renderLoad() {
    const el = $('#load');
    if (!el) return;
    if (sampler.status === 'ready') { el.textContent = ''; el.hidden = true; }
    else if (sampler.status === 'partial') { el.hidden = false; el.textContent = '일부 악기는 녹음을 못 불러와 합성 소리로 대신해요'; }
    else if (!synth.ctx) { el.hidden = true; }
    else { el.hidden = false; el.textContent = `🎻 악기 녹음 불러오는 중 ${sampler.loaded}/${sampler.total}`; }
    const st = $('#sound-state');
    if (st) st.textContent = sampler.status === 'ready' ? '실제 악기 녹음으로 연주 중 ✓'
      : sampler.status === 'partial' ? '일부는 합성 소리로 대신하는 중' : '재생을 누르면 악기 녹음을 불러와요';
  },

  /* --- 왼쪽: 기본 틀 --- */
  renderMeter() {
    const box = $('#meter'); box.innerHTML = '';
    for (const [m, label] of [[4, '4/4 · 넷 박자'], [3, '3/4 · 셋 박자']]) {
      box.append(h('button', {
        class: state.meter === m ? 'on' : '',
        onclick: () => { if (state.meter !== m) this.setRhythm(Object.keys(RHYTHMS).find(k => RHYTHMS[k].meter === m)); },
      }, label));
    }
    const beats = $('#beats'); beats.innerHTML = '';
    for (let i = 0; i < state.meter; i++) beats.append(h('i'));
  },
  setRhythm(id) {
    const R = RHYTHMS[id];
    const oldSpb = spbOf();
    state.rhythm = id;
    state.groove = grooveFrom(id);
    state.bpm = R.bpm;
    if (R.meter !== state.meter) {
      state.meter = R.meter;
      const spb = spbOf();
      // 박자가 바뀌면 마디 안 자리를 비율대로 옮긴다
      state.melody = state.melody.map(nt => ({ ...nt, pos: Math.min(spb - 1, Math.round(nt.pos * spb / oldSpb)) }));
      const seen = new Set();
      state.melody = state.melody.filter(nt => { const k = nt.bar + ':' + nt.pos; if (seen.has(k)) return false; seen.add(k); return true; });
      player.restartBar();
    }
    this.changed({ full: true });
  },
  renderKeys() {
    const box = $('#piano'); box.innerHTML = '';
    const whites = [0, 2, 4, 5, 7, 9, 11];
    const blacks = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]];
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

  /* --- 탭 --- */
  renderTabs() {
    const box = $('#tabs'); box.innerHTML = '';
    for (const t of TABS) {
      box.append(h('button', {
        class: 'tab' + (state.tab === t.id ? ' on' : ''),
        onclick: () => { state.tab = t.id; this.solo = null; store.save(); this.renderTabs(); this.renderTab(); },
      }, h('span', { class: 'n' }, t.n), t.name));
    }
  },
  renderTab() {
    const box = $('#work'); box.innerHTML = '';
    ({ groove: () => this.renderGroove(box), chords: () => this.renderChords(box),
      melody: () => this.renderMelody(box), band: () => this.renderBand(box) })[state.tab]();
    if (this.nowBar >= 0) this.markNow(this.nowBar, -1, -1, true);
  },

  /* ① 리듬 짜기 */
  renderGroove(box) {
    const g = state.groove, L = state.meter * 8, spb = spbOf();
    box.append(lesson('보사노바 리듬은 어떻게 생겼나요?', `
      <p>보사노바는 브라질 <b>삼바</b>에서 나왔어요. 삼바는 큰북·작은북·탬버린 여러 개가 시끌벅적하게 치는데, 1950년대 끝 무렵 기타리스트 <b>주앙 지우베르투</b>가 그걸 <b>기타 한 대</b>로 줄여 속삭이듯 쳤어요. 이 기타 주법을 <b>바치다(batida)</b>라고 불러요.</p>
      <ul>
        <li><b>엄지 = 큰북(수르두)</b>: 베이스 줄을 "둥 · 둥" 일정하게. 박의 앞(정박)을 지키는 심장 소리예요.</li>
        <li><b>나머지 손가락 = 탬버린(탐보림)</b>: 화음을 박과 박 <em>사이</em>(엇박)에서 콕콕. 이게 살랑거리는 느낌을 만들어요.</li>
        <li>무늬는 <b>2마디가 한 묶음</b>이에요. 앞 마디와 뒷 마디의 콕콕 자리가 달라서, 질문하고 대답하듯 흔들려요.</li>
      </ul>
      <p class="try">해 보기: <b>기타 손가락</b> 줄만 🎧 혼자 듣기로 켜고, 칸을 하나씩 껐다 켜 보세요. 박 위(진한 칸)만 치면 행진곡처럼 딱딱해지고, 엇박(옅은 칸)을 치면 보사다워져요.</p>`, true));

    // 본보기
    const tools = h('div', { class: 'groove-tools' });
    const ex = h('div', { class: 'examples' }, h('span', { class: 'lab2' }, '본보기에서 시작하기'));
    for (const [id, r] of Object.entries(RHYTHMS)) {
      ex.append(h('button', {
        class: 'rh' + (state.rhythm === id ? ' on' : ''), title: r.desc,
        onclick: () => this.setRhythm(id),
      }, r.name, h('em', {}, `${r.meter}/4`)));
    }
    if (state.rhythm === 'custom') ex.append(h('span', { class: 'mine' }, '✎ 내가 고친 리듬'));
    tools.append(ex);
    box.append(tools);

    // 칸 격자
    const grid = h('div', { class: 'groove', style: `--cols:${L}` });
    const head = h('div', { class: 'g-row g-head' }, h('div', { class: 'g-name' }, ''));
    const cells = h('div', { class: 'g-cells' });
    for (let p = 0; p < L; p++) {
      const inBar = p % spb, beat = Math.floor(inBar / 4) + 1, sub = inBar % 4;
      cells.append(h('div', { class: 'g-lab' + (sub === 0 ? ' beat' : '') + (inBar === 0 ? ' bar1' : '') },
        sub === 0 ? String(beat) : sub === 2 ? '&' : '·'));
    }
    head.append(cells);
    grid.append(h('div', { class: 'g-bars' }, h('div', { class: 'g-name' }), h('div', { class: 'g-barlabels' },
      h('span', {}, '앞 마디'), h('span', {}, '뒷 마디'))));
    grid.append(head);
    for (const ln of LANES) {
      const row = h('div', { class: 'g-row lane-' + ln.id + (this.solo === ln.id ? ' solo' : '') });
      row.append(h('div', { class: 'g-name' },
        h('span', { class: 'ic' }, ln.icon),
        h('span', { class: 'tx' }, h('b', {}, ln.name), h('small', {}, ln.sub)),
        h('button', {
          class: 'solo-btn' + (this.solo === ln.id ? ' on' : ''), title: '이 줄만 혼자 듣기',
          onclick: () => { this.solo = this.solo === ln.id ? null : ln.id; this.renderTab(); if (!player.playing) this.togglePlay(); },
        }, '🎧')));
      const cs = h('div', { class: 'g-cells' });
      for (let p = 0; p < L; p++) {
        const v = g[ln.id][p], inBar = p % spb;
        cs.append(h('button', {
          class: 'cell' + (v ? ' on' : '') + (inBar % 4 === 0 ? ' beat' : '') + (inBar === 0 ? ' bar1' : '') + (v === '5' ? ' five' : ''),
          'data-pos': p,
          onclick: () => this.toggleCell(ln.id, p),
        }, ln.id === 'thumb' && v ? (v === 'R' ? '근' : '5') : ''));
      }
      row.append(cs);
      grid.append(row);
    }
    box.append(grid);

    const opts = h('div', { class: 'groove-opts' });
    const ant = h('label', { class: 'check' }, h('input', { type: 'checkbox' }), ' 마디 끝에서 다음 코드를 ',
      h('b', {}, '당겨 치기'), h('small', {}, '(보사의 "앞당김". 꺼 보면 차이가 들려요)'));
    ant.querySelector('input').checked = state.anticipate;
    ant.querySelector('input').addEventListener('change', e => { state.anticipate = e.target.checked; store.save(); });
    opts.append(ant);
    const sh = h('div', { class: 'seg small shaker-seg' });
    for (const [v, label] of [[1, '쉐이커 촘촘히'], [2, '쉐이커 성글게']]) {
      sh.append(h('button', { class: g.shaker === v ? 'on' : '', onclick: () => { g.shaker = v; this.grooveEdited(); } }, label));
    }
    opts.append(sh);
    box.append(opts);
    box.append(h('p', { class: 'hint' }, '큰북(둥)은 엄지 베이스 자리를 따라 쳐요. 진한 칸 = 박 위(하나·둘·셋·넷), ',
      h('b', {}, '&'), ' = 박과 박 한가운데, 점 = 그 사이사이.'));
  },
  toggleCell(lane, p) {
    const g = state.groove;
    if (lane === 'thumb') g.thumb[p] = g.thumb[p] === '' ? 'R' : g.thumb[p] === 'R' ? '5' : '';
    else g[lane][p] = g[lane][p] ? 0 : 1;
    this.grooveEdited();
    // 누른 칸 소리 들려주기
    if (!player.playing && g[lane][p]) {
      player.ensureAudio().then(() => {
        const t = synth.ctx.currentTime + 0.02;
        if (lane === 'guitar') arrange.guitar[0].forEach((m, i) => synth.play('guitar', m, t + i * 0.004, 0.4, 0.3));
        if (lane === 'thumb') { synth.play('bass', arrange.bass[0][g.thumb[p]], t, 0.4, 0.9); synth.kick(t, 0.5); }
        if (lane === 'rim') synth.rim(t, 0.6);
        if (lane === 'piano') arrange.piano[0].forEach(m => synth.play('piano', m, t, 0.5, 0.3));
      });
    }
  },
  grooveEdited() {
    state.rhythm = 'custom';
    store.save();
    this.renderTab();
  },

  /* ② 코드 진행 */
  renderChords(box) {
    box.append(lesson('보사노바 코드는 왜 몽글할까요?', `
      <p>보사노바는 삼바 리듬에 <b>재즈 화음</b>을 입힌 음악이에요. 그래서 "도미솔" 같은 세 음짜리 대신, 일곱 번째·아홉 번째 음까지 얹은 <b>네다섯 음짜리 코드</b>를 써요. 그게 흐릿하고 나른한 맛을 내요.</p>
      <ul>
        <li>코드에는 <b>역할</b>이 있어요. <span class="fn home">집</span> 편히 쉼 → <span class="fn away">떠남</span> 집을 나섬 → <span class="fn tense">긴장</span> 돌아가고 싶어짐 → 다시 <span class="fn home">집</span>. 이 "나갔다 돌아오기"가 노래의 이야기예요.</li>
        <li>가장 기본 문장은 <b>투-파이브-원</b>(iim7 → V7 → Imaj7)이에요. 거의 모든 보사 곡에 숨어 있어요.</li>
        <li><span class="fn spice">양념</span> 코드는 원래 자리의 코드를 살짝 비틀어 다음 코드로 끌어당기거나(세컨더리 도미넌트), 반음으로 미끄러지게(♭II7) 해요. 보사가 세련되게 들리는 비밀이에요.</li>
      </ul>
      <p class="try">해 보기: 마디를 골라 아래 <b>"다음에 어울리는 코드"</b>를 따라가 보세요. 그리고 일부러 안 어울리는 코드도 넣어 보며 귀로 비교해 보세요.</p>`, false));

    const tools = h('div', { class: 'prog-tools' });
    const sel = h('select', { onchange: e => this.loadPreset(e.target.value) });
    for (const mode of ['major', 'minor']) {
      const og = h('optgroup', { label: mode === 'major' ? '장조 (밝게)' : '단조 (쓸쓸하게)' });
      PRESETS.filter(p => p.mode === mode).forEach(p => og.append(h('option', { value: p.id }, p.name)));
      sel.append(og);
    }
    sel.append(h('option', { value: 'custom' }, '✎ 내가 만든 진행'));
    sel.value = PRESETS.some(p => p.id === state.preset) ? state.preset : 'custom';
    tools.append(h('label', {}, '본보기 진행', sel));
    const bc = h('div', { class: 'seg' });
    for (const n of [4, 8, 12, 16]) bc.append(h('button', { class: state.bars === n ? 'on' : '', onclick: () => this.setBars(n) }, `${n}마디`));
    tools.append(bc);
    box.append(tools);

    const bars = h('div', { class: 'bars' });
    state.chords.forEach((id, i) => {
      const info = CHORD_INFO[id], prev = state.chords[(i - 1 + state.bars) % state.bars];
      const link = i > 0 ? linkLabel(prev, id) : '';
      bars.append(h('button', {
        class: 'bar fn-' + info.fn + (i === this.selBar ? ' sel' : ''), 'data-bar': i,
        onclick: () => { this.selBar = i; this.renderTab(); player.preview(id); },
      },
      h('span', { class: 'no' }, `${i + 1}`, h('em', { class: 'fn ' + info.fn }, FN_LABEL[info.fn])),
      h('span', { class: 'cn' }, theory.name(id, state.key)),
      h('span', { class: 'rn' }, CHORDS[id].roman),
      link ? h('span', { class: 'link' }, '↳ ' + link) : null));
    });
    box.append(bars);

    // 찾은 문장
    const found = [];
    for (let i = 1; i < state.bars; i++) {
      const l = linkLabel(state.chords[i - 1], state.chords[i]);
      if (l) found.push(`${i}→${i + 1}마디 ${theory.name(state.chords[i - 1], state.key)} → ${theory.name(state.chords[i], state.key)} : ${l}`);
    }
    box.append(h('div', { class: 'found' }, h('b', {}, '이 진행에서 찾은 문장 '),
      found.length ? h('ul', {}, found.map(f => h('li', {}, f))) : h('span', {}, '아직 없어요. ii7 → V7 → Imaj7을 넣어 보세요.')));

    // 고른 마디의 코드 설명
    const id = state.chords[this.selBar], info = CHORD_INFO[id];
    const card = h('div', { class: 'chord-card' });
    card.append(h('div', { class: 'cc-head' },
      h('span', { class: 'cc-bar' }, `${this.selBar + 1}번째 마디`),
      h('b', { class: 'cc-name' }, theory.name(id, state.key)),
      h('span', { class: 'cc-rn' }, CHORDS[id].roman),
      h('em', { class: 'fn ' + info.fn }, FN_LABEL[info.fn])));
    card.append(this.miniKeys(id));
    card.append(h('p', { class: 'cc-tip' }, info.tip));
    const nx = h('div', { class: 'chips' });
    info.next.forEach(nid => nx.append(h('button', {
      class: 'chip', title: '다음 마디에 넣기',
      onclick: () => {
        const to = (this.selBar + 1) % state.bars;
        state.chords[to] = nid; state.preset = 'custom'; this.selBar = to;
        player.preview(nid); this.changed();
      },
    }, theory.name(nid, state.key), h('small', {}, FN_LABEL[CHORD_INFO[nid].fn]))));
    card.append(h('div', { class: 'cc-next' }, h('span', { class: 't' }, `다음에 어울리는 코드 → ${(this.selBar + 1) % state.bars + 1}번째 마디에 넣기`), nx));
    box.append(card);

    // 팔레트
    const pal = h('div', { class: 'palette' });
    pal.append(h('h3', {}, `${this.selBar + 1}번째 마디 코드 바꾸기 `, h('small', {}, '누르면 소리가 나요')));
    for (const gp of PALETTE_GROUPS) {
      const chips = h('div', { class: 'chips' });
      gp.ids.forEach(cid => chips.append(h('button', {
        class: 'chip' + (id === cid ? ' on' : ''),
        onclick: () => { state.chords[this.selBar] = cid; state.preset = 'custom'; player.preview(cid); this.changed(); },
      }, theory.name(cid, state.key), h('small', {}, CHORDS[cid].roman))));
      pal.append(h('div', { class: 'pgroup' }, h('div', { class: 't' }, gp.title), chips));
    }
    box.append(pal);
  },
  // 코드 구성음을 건반 위에 보여 준다 (근음·3음·5음·7음 + 기타가 실제로 잡는 텐션)
  miniKeys(id) {
    const r = theory.root(id, state.key), Q = QUALITY[CHORDS[id].q];
    const start = 48 + r; // 근음부터 두 옥타브 조금 넘게
    const marks = new Map();
    Q.tones.forEach(t => marks.set(start + t, theory.relation((r + t) % 12, id, state.key, state.mode)));
    Q.voicing.filter(v => !Q.tones.includes(v % 12)).forEach(v => {
      marks.set(start + v, theory.relation((r + v) % 12, id, state.key, state.mode));
    });
    const lo = start - (start % 12 === 0 ? 0 : [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0][start % 12]);
    const wrap = h('div', { class: 'mini-keys' });
    const whites = [], blacks = [];
    for (let m = lo; m < lo + 27; m++) (([1, 3, 6, 8, 10].includes(m % 12)) ? blacks : whites).push(m);
    whites.forEach(m => {
      const mk = marks.get(m);
      wrap.append(h('div', { class: 'mk w' + (mk ? ' ' + mk.kind : '') },
        mk ? h('span', {}, mk.label.replace('음', '')) : null, h('i', {}, KEY_LABEL[m % 12])));
    });
    const wi = m => whites.filter(x => x < m).length;
    blacks.forEach(m => {
      const mk = marks.get(m);
      wrap.append(h('div', { class: 'mk b' + (mk ? ' ' + mk.kind : ''), style: `left:calc(${wi(m) / whites.length * 100}% - 1.6%)` },
        mk ? h('span', {}, mk.label.replace('음', '')) : null));
    });
    return h('div', {}, wrap, h('p', { class: 'hint' }, '초록 = 근음(바닥) · 파랑 = 화음 음 · 노랑 = 기타가 얹는 색깔 음(텐션)'));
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
  setBars(n) {
    const old = state.chords.slice();
    state.chords = [];
    for (let i = 0; i < n; i++) state.chords.push(i < old.length ? old[i] : old[i % old.length]);
    state.bars = n;
    state.melody = state.melody.filter(nt => nt.bar < n);
    if (this.selBar >= n) this.selBar = 0;
    if (state.phrase * 4 >= n) state.phrase = 0;
    player.restartBar();
    this.changed({ full: true });
  },

  /* ③ 멜로디 쓰기 */
  renderMelody(box) {
    const spb = spbOf(), from = state.phrase * 4, nb = Math.min(4, state.bars - from), cols = nb * spb;
    box.append(lesson('보사노바 멜로디 쓰는 법', `
      <ul>
        <li><b>코드 음에 기대기</b>: 롤의 칸 색이 그 마디 코드와의 관계예요. <span class="k chord">파랑</span> 화음 음에 내려앉으면 안정적, <span class="k tension">노랑</span> 색깔 음(9음·13음)을 <b>길게</b> 얹으면 보사 특유의 몽글한 맛이 나요.</li>
        <li><b>같은 음, 다른 코드</b>: 멜로디는 한 음에 머무는데 아래 코드만 바뀌면, 같은 음이 근음→7음→9음으로 색이 변해요. 보사 명곡 "Samba de Uma Nota Só(한 음 삼바)"가 이 방법으로 지어졌어요.</li>
        <li><b>짧은 동기(모티프) 반복</b>: 한 마디짜리 리듬·모양을 만들고, 다음 마디에서 코드를 따라 옮겨 반복하세요. <b>"앞 마디 따라 하기"</b> 버튼이 그 작업을 보여 줘요.</li>
        <li><b>엇박에서 시작, 앞당겨 들어가기</b>: 첫 박을 비우고 '&'에서 들어가거나, 마디 끝에서 다음 마디의 음을 미리 시작하면(붙임줄) 살랑거려요.</li>
        <li><b>좁은 음역, 속삭이듯</b>: 크게 뛰지 말고 한두 칸씩 걸으세요. 네 마디마다 긴 음으로 숨을 쉬어 주면 문장이 돼요.</li>
      </ul>
      <p class="try">쓰는 법: 빈 칸을 누르면 음이 생기고, 누른 채 오른쪽으로 끌면 길어져요. 음을 누르면 왜 어울리는지 설명이 나와요. 고른 음은 키보드 ↑↓로 반음씩 옮기고, 더블클릭·오른쪽 클릭·Delete 키로 지워요. 위쪽 "이 악절만 반복"을 켜면 쓰는 네 마디만 계속 돌려 들을 수 있어요.</p>`, true));

    // 도구줄
    const tb = h('div', { class: 'mel-tools' });
    if (state.bars > 4) {
      const ph = h('div', { class: 'seg small' });
      for (let p = 0; p * 4 < state.bars; p++) {
        ph.append(h('button', { class: state.phrase === p ? 'on' : '', onclick: () => {
          state.phrase = p; this.selBar = p * 4; this.selNote = null; store.save(); player.restartBar(); this.renderTab();
        } }, `${p * 4 + 1}–${Math.min(state.bars, p * 4 + 4)}마디`));
      }
      tb.append(h('div', { class: 'grp' }, h('span', { class: 'lab2' }, '악절'), ph));
    }
    const ln = h('div', { class: 'seg small' });
    for (const [v, label] of (spb === 16 ? [[1, '16분'], [2, '8분'], [4, '4분'], [8, '2분']] : [[1, '16분'], [2, '8분'], [4, '4분'], [6, '점4분']])) {
      ln.append(h('button', { class: state.noteLen === v ? 'on' : '', onclick: () => { state.noteLen = v; store.save(); this.renderTab(); } }, label));
    }
    tb.append(h('div', { class: 'grp' }, h('span', { class: 'lab2' }, '새 음 길이'), ln));
    box.append(tb);

    // 롤
    const rows = MEL_HI - MEL_LO + 1;
    const wrap = h('div', { class: 'roll-wrap' });
    const head = h('div', { class: 'roll-head' }, h('div', { class: 'keys-sp' }));
    const hb = h('div', { class: 'rh-bars' });
    for (let b = 0; b < nb; b++) {
      const bar = from + b, id = state.chords[bar];
      hb.append(h('button', {
        class: 'rh-bar' + (bar === this.selBar ? ' sel' : ''), 'data-bar': bar,
        onclick: () => { this.selBar = bar; this.renderTab(); player.preview(id); },
      }, h('span', { class: 'no' }, bar + 1), h('b', {}, theory.name(id, state.key)), h('em', { class: 'fn ' + CHORD_INFO[id].fn }, FN_LABEL[CHORD_INFO[id].fn])));
    }
    head.append(hb);
    wrap.append(head);

    const body = h('div', { class: 'roll-body', style: `--rows:${rows}` });
    const keys = h('div', { class: 'roll-keys' });
    for (let n = MEL_HI; n >= MEL_LO; n--) {
      const pc = theory.melPc(n), black = [1, 3, 6, 8, 10].includes(pc);
      keys.append(h('button', {
        class: 'rk' + (black ? ' blk' : '') + (pc === state.key ? ' home' : ''),
        onclick: () => player.previewNote(n),
      }, KEY_LABEL[pc] + (pc === state.key ? ' 집' : '')));
    }
    body.append(keys);
    const roll = h('div', { class: 'roll', id: 'roll', style: `--cols:${cols};--spb:${spb}` });
    // 마디마다 줄 색 (코드와의 관계)
    for (let b = 0; b < nb; b++) {
      const id = state.chords[from + b];
      const col = h('div', { class: 'roll-col' + (from + b === this.selBar ? ' sel' : ''), style: `left:${b / nb * 100}%;width:${100 / nb}%` });
      for (let n = MEL_HI; n >= MEL_LO; n--) {
        const rel = theory.relation(theory.melPc(n), id, state.key, state.mode);
        col.append(h('div', { class: 'rr ' + rel.kind }));
      }
      roll.append(col);
    }
    roll.append(h('div', { class: 'roll-lines' }));
    for (const nt of state.melody) {
      if (nt.bar < from || nt.bar >= from + nb) continue;
      const c0 = (nt.bar - from) * spb + nt.pos;
      const rel = theory.relation(theory.melPc(nt.n), state.chords[nt.bar], state.key, state.mode);
      const el = h('div', {
        class: 'note ' + rel.kind + (nt === this.selNote ? ' sel' : ''),
        style: `left:${c0 / cols * 100}%;width:${nt.len / cols * 100}%;top:${(MEL_HI - nt.n) / rows * 100}%;height:${100 / rows}%`,
      });
      el._nt = nt;
      roll.append(el);
    }
    roll.append(h('div', { class: 'playhead', id: 'playhead' }));
    this.bindRoll(roll, from, nb, spb, cols, rows);
    body.append(roll);
    wrap.append(body);
    box.append(wrap);

    // 설명·도구
    const say = h('div', { class: 'mel-say', id: 'mel-say' }, this.melSay || '빈 칸을 눌러 첫 음을 놓아 보세요. 칸 색이 진할수록 그 마디 코드와 잘 어울려요.');
    box.append(say);
    const legend = h('div', { class: 'legend' },
      h('span', { class: 'k root' }, '근음'), h('span', { class: 'k chord' }, '화음 음'),
      h('span', { class: 'k tension' }, '색깔 음(텐션)'), h('span', { class: 'k scale' }, '지나가는 음계 음'),
      h('span', { class: 'k out' }, '음계 밖 반음'));
    box.append(legend);

    const bt = h('div', { class: 'mel-actions' });
    const sb = this.selBar >= from && this.selBar < from + nb ? this.selBar : from;
    bt.append(h('span', { class: 'lab2' }, `${sb + 1}번째 마디에서`));
    bt.append(h('button', { class: 'btn', onclick: () => {
      if (melodyTools.follow(sb)) this.melChanged(`${sb}마디의 리듬과 모양을 그대로 가져와, 코드가 ${theory.name(state.chords[sb - 1], state.key)} → ${theory.name(state.chords[sb], state.key)}로 움직인 만큼 옮겼어요. 이렇게 같은 동기를 코드 따라 옮기는 걸 "반복 진행(시퀀스)"이라 해요.`);
      else this.melChanged(sb === 0 ? '첫 마디는 따라 할 앞 마디가 없어요. 두 번째 마디부터 써 보세요.' : '앞 마디에 음이 없어요. 앞 마디를 먼저 써 주세요.');
    } }, '↪ 앞 마디 따라 하기'));
    bt.append(h('button', { class: 'btn', onclick: () => { melodyTools.idea(sb); this.melChanged(`${sb + 1}번째 마디에 아이디어를 하나 놓아 봤어요. 마음에 안 드는 음은 지우고 고쳐 보세요. 각 음을 눌러 보면 왜 어울리는지 알려 줘요.`); } }, '🎲 이 마디 아이디어'));
    bt.append(h('button', { class: 'btn', onclick: () => { this.clip = melodyTools.inBar(sb).map(nt => ({ ...nt })); this.melChanged(`${sb + 1}번째 마디를 복사했어요. 다른 마디를 고르고 "붙이기"를 누르세요.`); } }, '복사'));
    bt.append(h('button', { class: 'btn', disabled: this.clip ? null : '', onclick: () => {
      if (!this.clip) return;
      state.melody = state.melody.filter(nt => nt.bar !== sb).concat(this.clip.map(nt => ({ ...nt, bar: sb })));
      this.melChanged(`${sb + 1}번째 마디에 붙였어요. 코드가 다르면 같은 음도 색이 달라져요. 칸 색을 비교해 보세요.`);
    } }, '붙이기'));
    bt.append(h('button', { class: 'btn ghost', onclick: () => { state.melody = state.melody.filter(nt => nt.bar !== sb); this.selNote = null; this.melChanged(`${sb + 1}번째 마디를 비웠어요.`); } }, '이 마디 비우기'));
    box.append(bt);

    const all = h('div', { class: 'mel-actions' });
    all.append(h('button', { class: 'btn ghost', onclick: () => {
      if (state.melody.length && !confirm('지금 멜로디를 지우고 예시 멜로디로 바꿀까요?')) return;
      state.melody = [];
      const rnd = mulberry32(Math.floor(Math.random() * 1e9));
      for (let b = 0; b < state.bars; b++) melodyTools.idea(b, rnd);
      this.melChanged('곡 전체에 예시 멜로디를 깔았어요. 들어 보고, 음을 하나씩 눌러 왜 그 음인지 읽어 보세요.');
    } }, '🎲 곡 전체 예시 받기'));
    all.append(h('button', { class: 'btn ghost', onclick: () => {
      if (state.melody.length && !confirm('멜로디를 전부 지울까요?')) return;
      state.melody = []; this.selNote = null; this.melChanged('전부 비웠어요. 첫 음부터 직접 써 보세요.');
    } }, '전부 지우기'));
    all.append(h('span', { class: 'stats' }, this.melStats(from, nb)));
    box.append(all);
  },
  bindRoll(roll, from, nb, spb, cols, rows) {
    let drag = null;
    const cellAt = e => {
      const r = roll.getBoundingClientRect();
      const c = Math.max(0, Math.min(cols - 1, Math.floor((e.clientX - r.left) / r.width * cols)));
      const row = Math.max(0, Math.min(rows - 1, Math.floor((e.clientY - r.top) / r.height * rows)));
      return { c, n: MEL_HI - row };
    };
    roll.addEventListener('pointerdown', e => {
      e.preventDefault();
      const { c, n } = cellAt(e);
      const hit = e.target.closest('.note');
      if (hit) {
        drag = { nt: hit._nt, startC: c, moved: false, created: false };
      } else {
        const bar = from + Math.floor(c / spb), pos = c % spb;
        const nt = { bar, pos, len: state.noteLen, n };
        melodyTools.place(nt);
        drag = { nt, startC: c, moved: false, created: true };
        this.selNote = nt; this.selBar = bar;
        player.previewNote(n);
        // 끄는 동안엔 화면을 다시 그리지 않고 음 하나만 붙여 둔다 (손을 떼면 다시 그림)
        roll.querySelectorAll('.note.sel').forEach(x => x.classList.remove('sel'));
        const el = h('div', {
          class: 'note sel ' + theory.relation(theory.melPc(n), state.chords[bar], state.key, state.mode).kind,
          style: `left:${c / cols * 100}%;width:${nt.len / cols * 100}%;top:${(MEL_HI - n) / rows * 100}%;height:${100 / rows}%`,
        });
        el._nt = nt;
        roll.append(el);
      }
      roll.setPointerCapture && roll.setPointerCapture(e.pointerId);
    });
    const move = e => {
      if (!drag) return;
      const { c } = cellAt(e);
      if (c === drag.startC && !drag.moved) return;
      drag.moved = true;
      const nt = drag.nt, c0 = (nt.bar - from) * spb + nt.pos;
      const len = Math.max(1, c - c0 + 1);
      if (len !== nt.len) {
        nt.len = len;
        const el = [...document.querySelectorAll('#roll .note')].find(x => x._nt === nt);
        if (el) el.style.width = `${len / cols * 100}%`;
      }
    };
    const up = () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.moved || d.created) { melodyTools.place(d.nt); this.melChanged(this.explain(d.nt)); return; }
      // 고르기만 할 땐 화면을 다시 그리지 않는다 (더블클릭이 같은 음에 닿게)
      this.selNote = d.nt; this.selBar = d.nt.bar;
      player.previewNote(d.nt.n);
      this.melSay = this.explain(d.nt);
      roll.querySelectorAll('.note').forEach(x => x.classList.toggle('sel', x._nt === d.nt));
      const say = document.getElementById('mel-say');
      if (say) say.textContent = this.melSay;
    };
    // 지우기: 더블클릭 또는 오른쪽 클릭
    const del = e => {
      // 포인터를 붙잡고 있으면 이벤트 대상이 롤이 되므로, 누른 자리에서 음을 찾는다
      const hit = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.classList && x.classList.contains('note'));
      if (!hit) return;
      e.preventDefault();
      drag = null;
      state.melody = state.melody.filter(x => x !== hit._nt);
      this.selNote = null;
      this.melChanged('지웠어요.');
    };
    roll.addEventListener('pointermove', move);
    roll.addEventListener('pointerup', up);
    roll.addEventListener('pointercancel', up);
    roll.addEventListener('dblclick', del);
    roll.addEventListener('contextmenu', del);
  },
  melChanged(msg) {
    if (msg != null) this.melSay = msg;
    store.save();
    arrange.indexMelody();
    this.renderTab();
  },
  // 고른 음이 그 자리 코드에게 무엇인지 쉬운 말로
  explain(nt) {
    const spb = spbOf(), id = state.chords[nt.bar], pc = theory.melPc(nt.n);
    const rel = theory.relation(pc, id, state.key, state.mode);
    const nm = `${KEY_LABEL[pc]}(${NOTE_NAMES[pc]})`, cn = theory.name(id, state.key);
    const why = {
      root: '코드의 바닥 음이에요. 가장 안정적이라 문장 끝에 좋지만, 자주 쓰면 심심해져요.',
      chord: rel.label === '3음' ? '코드의 성격(밝음·어두움)을 정하는 음. 멜로디가 머물기 아주 좋아요.'
        : rel.label === '7음' ? '재즈·보사다운 세련된 음이에요. 길게 끌어도 멋져요.'
        : '코드 안에 든 음이라 편안하게 어울려요.',
      tension: '코드에 없는 "색깔 음"이에요. 보사는 이런 음을 길게 얹어 몽글하고 나른한 맛을 내요. 이 음이 많을수록 세련돼져요.',
      scale: '음계 안의 음이지만 이 코드에겐 "지나가는 음"이에요. 짧게 쓰고 옆의 파랑·노랑 칸으로 한 칸 걸어가면 자연스러워요.',
      out: '음계 밖의 반음이에요. 옆 음으로 바로 미끄러지면 멋진 꾸밈음, 길게 머물면 틀린 음처럼 들려요.',
    }[rel.kind];
    const when = [];
    if (nt.pos % 4 === 2) when.push('박과 박 한가운데(&)에서 시작해서 살랑거려요.');
    else if (nt.pos % 4 !== 0) when.push('박 사이 엇박에서 시작해서 통통 튀어요.');
    if (nt.pos + nt.len > spb && nt.bar + 1 < state.bars) {
      const nid = state.chords[nt.bar + 1], nrel = theory.relation(pc, nid, state.key, state.mode);
      when.push(`마디를 넘어 이어져서, 다음 마디(${theory.name(nid, state.key)})에서는 ${nrel.label}이 돼요. 같은 음이 코드 따라 색이 바뀌는 보사의 기법이에요.`);
    }
    return `${nm} · ${cn}의 ${rel.label}. ${why} ${when.join(' ')}`;
  },
  melStats(from, nb) {
    const notes = state.melody.filter(nt => nt.bar >= from && nt.bar < from + nb);
    if (!notes.length) return '';
    const cnt = { root: 0, chord: 0, tension: 0, scale: 0, out: 0 };
    let off = 0;
    for (const nt of notes) {
      cnt[theory.relation(theory.melPc(nt.n), state.chords[nt.bar], state.key, state.mode).kind]++;
      if (nt.pos % 4 !== 0) off++;
    }
    const pct = k => Math.round(cnt[k] / notes.length * 100);
    return `이 악절: 음 ${notes.length}개 · 화음 음 ${pct('root') + pct('chord')}% · 색깔 음 ${pct('tension')}% · 지나가는 음 ${pct('scale') + pct('out')}% · 엇박 시작 ${off}개`;
  },

  /* ④ 악단 · 소리 */
  renderBand(box) {
    box.append(h('p', { class: 'sound-state' }, h('b', { id: 'sound-state' }, ''), h('small', {},
      '악기 소리: MusyngKite 사운드폰트의 실제 녹음 (CC BY-SA 3.0)')));
    const grid = h('div', { class: 'insts' });
    for (const it of INSTS) {
      const s = state.inst[it.id];
      const card = h('div', { class: 'inst' + (s.on ? '' : ' off'), style: `--c:${it.color}` });
      const tog = h('button', {
        class: 'tog' + (s.on ? ' on' : ''),
        onclick: () => { s.on = !s.on; synth.applyVolumes(); store.save(); this.renderTab(); },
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
          seg.append(h('button', { class: s.oct === o ? 'on' : '', onclick: () => { s.oct = o; this.changed(); } }, label));
        }
        card.append(h('div', { class: 'row' }, h('span', {}, '옥타브'), seg));
      }
      grid.append(card);
    }
    box.append(grid);
    box.append(lesson('보사노바 악단은 누가 무엇을 하나요?', `
      <ul>
        <li><b>나일론 기타</b>: 쇠줄이 아닌 나일론 줄이라 소리가 둥글고 부드러워요. 리듬과 화음을 혼자 다 책임지는 주인공이에요.</li>
        <li><b>콘트라베이스</b>: 기타 엄지와 같은 자리에서 근음·5음을 짚어 바닥을 깔아요.</li>
        <li><b>타악기</b>: 원래는 브러시로 작은북을 쓸고 테두리(림)를 딱 치는 정도로 아주 작게. 노래보다 커지면 보사가 아니에요.</li>
        <li><b>피아노·플루트</b>: 60년대 보사 음반엔 피아노, 플루트, 현악기가 노래 뒤에서 살짝 대답하듯 들어가요.</li>
      </ul>
      <p class="try">해 보기: 기타 하나만 켜고 나머지를 꺼 보세요. 주앙 지우베르투처럼 기타 한 대로도 곡이 완성돼요.</p>`, false));
    this.renderLoad();
  },

  /* 연주 위치 표시 */
  markNow(bar, inBar, pos, keep) {
    if (bar !== this.nowBar || keep) {
      document.querySelectorAll('.bar.now, .rh-bar.now').forEach(el => el.classList.remove('now'));
      if (bar >= 0) document.querySelectorAll(`.bar[data-bar="${bar}"], .rh-bar[data-bar="${bar}"]`).forEach(el => el.classList.add('now'));
      this.nowBar = bar;
    }
    if (keep) return;
    const beat = inBar >= 0 ? Math.floor(inBar / 4) : -1;
    document.querySelectorAll('#beats i').forEach((el, i) => el.classList.toggle('on', i === beat));
    $('#pos').textContent = bar >= 0 ? `${bar + 1} / ${state.bars} 마디` : '멈춤';
    // 리듬 격자의 지금 칸
    document.querySelectorAll('.groove .cell.now').forEach(el => el.classList.remove('now'));
    if (pos >= 0) document.querySelectorAll(`.groove .cell[data-pos="${pos}"]`).forEach(el => el.classList.add('now'));
    // 멜로디 롤의 재생선
    const ph = document.getElementById('playhead');
    if (ph) {
      const from = state.phrase * 4, nb = Math.min(4, state.bars - from), spb = spbOf();
      if (bar >= from && bar < from + nb) {
        ph.style.display = 'block';
        ph.style.left = `${((bar - from) * spb + inBar) / (nb * spb) * 100}%`;
      } else ph.style.display = 'none';
    }
  },
};

sampler.prefetch();
arrange.rebuild();
ui.init();
