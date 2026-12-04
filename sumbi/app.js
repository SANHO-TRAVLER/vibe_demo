'use strict';
/* 숨비 조향소 — 화면 전환, 저장, 자유 조향·레퍼런스 입력, 망사리(건진 향조), 실험노트. */

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TIERS = ['top', 'middle', 'base'];
const TIER_NAME = { top: 'TOP', middle: 'MIDDLE', base: 'BASE' };

/* ───────── 저장 ───────── */
const store = {
  KEY: 'sumbi.v1',
  data: null,
  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(this.KEY)); } catch (e) { /* 비어 있으면 새로 */ }
    this.data = this.normalize(d);
  },
  // 필드를 늘리면 여기서 기본값을 채워 예전 데이터가 깨지지 않게 한다
  normalize(d) {
    d = d && typeof d === 'object' ? d : {};
    const free = d.free || {};
    const ref = d.ref || {};
    return {
      free: {
        concept: String(free.concept || ''),
        confirmed: !!free.confirmed,
        entries: Array.isArray(free.entries) ? free.entries.filter(e => e && Array.isArray(e.accords)) : [],
      },
      ref: this.normalizeRef(ref),
      scene: d.scene === 'lake' ? 'lake' : 'sea',
      dive: d.dive && Array.isArray(d.dive.notes) ? d.dive : null,
      recipes: Array.isArray(d.recipes) ? d.recipes.filter(r => r && typeof r === 'object').map(r => this.normalizeRecipe(r)) : [],
    };
  },
  // 레퍼런스: 타겟 여러 개 × 시향 회차(날짜·시간) × T/M/B/TOTAL 글
  normalizeRef(ref) {
    const id = () => Math.random().toString(36).slice(2, 9);
    const rows = ['top', 'middle', 'base', 'total'];
    const sess = x => {
      x = x && typeof x === 'object' ? x : {};
      const o = { id: String(x.id || id()), date: String(x.date || ''), time: String(x.time || ''), off: {} };
      rows.forEach(r => {
        o[r] = Array.isArray(x[r]) ? x[r].join(', ') : String(x[r] || '');
        o.off[r] = x.off && Array.isArray(x.off[r]) ? x.off[r] : [];
      });
      return o;
    };
    let targets;
    if (Array.isArray(ref.targets)) {
      targets = ref.targets.filter(t => t && typeof t === 'object').map(t => ({
        id: String(t.id || id()),
        name: String(t.name || ''),
        dive: t.dive !== false,
        sessions: Array.isArray(t.sessions) && t.sessions.length ? t.sessions.map(sess) : [sess({})],
      }));
    } else {
      // v1: { name, top[], middle[], base[] } → 타겟 하나, 회차 하나
      targets = [{ id: id(), name: String(ref.name || ''), dive: true, sessions: [sess(ref)] }];
    }
    if (!targets.length) targets = [{ id: id(), name: '', dive: true, sessions: [sess({})] }];
    return { project: String(ref.project || ''), targets };
  },
  // 실험노트(예전 레시피): 머리 info, 향료 materials(줄), 시안 trials(칸 A, B, C…)를 채운다
  normalizeRecipe(r) {
    const id = () => Math.random().toString(36).slice(2, 9);
    const str = v => (v == null ? '' : String(v));
    const tiers = r.tiers && typeof r.tiers === 'object' ? r.tiers : {};
    const info = r.info && typeof r.info === 'object' ? r.info : {};
    const at = r.at || Date.now();
    const d = new Date(at);
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const materials = Array.isArray(r.materials) ? r.materials.filter(m => m && typeof m === 'object').map(m => ({
      id: str(m.id) || id(), name: str(m.name), no: str(m.no), company: str(m.company), price: str(m.price), memo: str(m.memo),
      frags: Array.isArray(m.frags) ? m.frags.map(String) : [],
    })) : [];
    let trials = Array.isArray(r.trials) ? r.trials.filter(t => t && typeof t === 'object').map((t, i) => ({
      id: str(t.id) || id(), label: (str(t.label) || String.fromCharCode(65 + (i % 26))).toUpperCase(),
      amt: t.amt && typeof t.amt === 'object' ? t.amt : {}, lab: str(t.lab), change: str(t.change), memo: str(t.memo), pick: !!t.pick,
    })) : [];
    if (!trials.length) trials = [{ id: id(), label: 'A', amt: {}, lab: '', change: '', memo: '', pick: false }];
    return {
      ...r,
      id: str(r.id) || Date.now().toString(36),
      name: str(r.name) || '이름 없는 노트',
      concept: str(r.concept),
      context: str(r.context),
      info: {
        date: str(info.date) || today, kind: str(info.kind), client: str(info.client), product: str(info.product),
        country: str(info.country), price: str(info.price), special: str(info.special),
        target: info.target != null ? str(info.target) : (r.mode === 'ref' ? str(r.context) : ''),
      },
      tiers: Object.fromEntries(TIERS.map(t => [t, Array.isArray(tiers[t]) ? tiers[t].map(n => typeof n === 'string' ? { label: n, src: [] } : { label: String(n.label), src: n.src || [] }) : []])),
      materials,
      trials,
      at,
    };
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch (e) { toast('브라우저에 저장하지 못했어요'); }
  },
};

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { el.hidden = true; }, 1800);
}

/* ───────── 향조 사전: 단어 → 추천 향조, 향조 → 단계 추측 ───────── */
const accords = {
  PALETTE: ['시트러스', '그린', '프루티', '플로럴', '화이트 플로럴', '마린', '아쿠아틱', '오존', '허벌', '스파이시',
    '파우더리', '구르망', '우디', '앰버', '머스크', '레더', '스모키', '얼씨', '알데하이딕', '시프레'],
  // [키워드들, 추천 향조들]  한국어는 조사가 뒤에 붙으니 "포함"으로, 한 글자 키워드는 "시작"으로 찾는다
  HINTS: [
    [['바다', '바닷', '파도', '해변', '물결', '해안', 'sea', 'ocean', 'wave', 'beach'], ['마린', '오존', '솔티', '아쿠아틱']],
    [['비', '빗', '장마', 'rain'], ['페트리코', '오존', '그린']],
    [['숲', '나무', '산', 'forest', 'wood', 'tree'], ['우디', '시더우드', '그린', '모스']],
    [['이끼', 'moss'], ['오크모스', '얼씨', '베티버']],
    [['흙', '땅', '현무암', '돌', 'earth', 'soil', 'stone'], ['얼씨', '미네랄', '베티버', '파출리']],
    [['꽃', 'flower', 'bloom', '정원', 'garden'], ['플로럴', '로즈', '자스민']],
    [['장미', 'rose'], ['로즈', '제라늄', '피오니']],
    [['동백', 'camellia'], ['카멜리아', '그린', '파우더리']],
    [['봄', 'spring'], ['그린', '은방울꽃', '시트러스', '피오니']],
    [['여름', 'summer'], ['시트러스', '마린', '코코넛']],
    [['가을', 'autumn', 'fall'], ['우디', '스파이시', '앰버', '무화과']],
    [['겨울', '눈', 'winter', 'snow'], ['화이트 머스크', '알데하이딕', '민트', '프랑킨센스']],
    [['햇살', '햇빛', '태양', '해', 'sun'], ['시트러스', '알데하이딕', '오렌지 블로썸']],
    [['밤', '달', 'night', 'moon'], ['머스크', '앰버', '튜베로즈']],
    [['새벽', '아침', '이슬', 'morning', 'dawn', 'dew'], ['그린', '오존', '시트러스']],
    [['오후', '노을', 'afternoon', 'sunset'], ['앰버', '피치', '오렌지 블로썸']],
    [['차', '녹차', '홍차', 'tea'], ['그린티', '블랙티', '베르가못']],
    [['커피', 'coffee'], ['커피', '구르망', '카카오']],
    [['달콤', '단', '사탕', '디저트', 'sweet', 'candy'], ['바닐라', '구르망', '카라멜']],
    [['과일', '복숭아', '사과', 'fruit', 'peach', 'apple'], ['프루티', '피치', '애플']],
    [['귤', '레몬', '오렌지', '자몽', '한라봉', 'citrus', 'lemon', 'orange'], ['시트러스', '만다린', '레몬', '베르가못']],
    [['비누', '세탁', '빨래', '깨끗', 'soap', 'clean'], ['화이트 머스크', '알데하이딕', '파우더리']],
    [['아기', '포근', '부드', '담요', 'soft', 'cozy'], ['파우더리', '머스크', '아이리스']],
    [['따뜻', '따스', 'warm'], ['앰버', '바닐라', '시나몬']],
    [['차가', '시원', '서늘', 'cool', 'cold', 'fresh'], ['민트', '오존', '시트러스']],
    [['연기', '불', '모닥', '탄', 'smoke', 'fire'], ['스모키', '버치 타르', '인센스']],
    [['가죽', 'leather'], ['레더', '스웨이드']],
    [['책', '종이', 'paper', 'book'], ['파피루스', '시더우드', '바닐라']],
    [['절', '사원', '향', 'temple', 'incense'], ['인센스', '샌달우드', '프랑킨센스']],
    [['풀', '잔디', '잎', 'grass', 'leaf'], ['그린', '갈바넘', '바이올렛 리프']],
    [['허브', '민트', 'herb', 'mint'], ['허벌', '라벤더', '바질']],
    [['라벤더', 'lavender'], ['라벤더', '허벌']],
    [['꿀', 'honey'], ['허니', '밀랍']],
    [['우유', '크림', 'milk', 'cream'], ['밀키', '락토닉', '바닐라']],
    [['금속', '쇠', 'metal'], ['메탈릭', '알데하이딕']],
    [['유리', '투명', 'glass', 'clear'], ['아쿠아틱', '알데하이딕', '화이트 머스크']],
    [['사랑', '설렘', '첫사랑', 'love'], ['로즈', '머스크', '피치']],
    [['외로', '쓸쓸', '고요', 'lonely', 'calm'], ['아이리스', '베티버', '머스크']],
    [['신비', '비밀', 'mystery', 'secret'], ['인센스', '오우드', '앰버']],
    [['할머니', '옛', '추억', '기억', 'memory'], ['파우더리', '바이올렛', '우디']],
    [['호수', '강', '연못', 'lake', 'river'], ['아쿠아틱', '그린', '워터 릴리']],
    [['섬', '제주', 'island'], ['마린', '시트러스', '미네랄']],
    [['젖', '촉촉', 'wet'], ['페트리코', '아쿠아틱', '모스']],
  ],
  hints(text) {
    const w = text.toLowerCase();
    const out = [];
    this.HINTS.forEach(([keys, list]) => {
      const hit = keys.some(k => (k.length === 1 ? w.startsWith(k) : w.includes(k)));
      if (hit) list.forEach(a => { if (!out.includes(a)) out.push(a); });
    });
    return out.slice(0, 10);
  },
  TOP_KEYS: ['시트러스', '레몬', '라임', '베르가못', '만다린', '오렌지', '자몽', '유자', '그린', '민트', '마린', '오존', '아쿠아',
    '알데하이', '솔티', '바질', '갈바넘', '프루티', '애플', '페트리코', 'citrus', 'lemon', 'bergamot', 'mandarin', 'orange',
    'grapefruit', 'mint', 'marine', 'ozon', 'aldehyde', 'green', 'apple', 'pear', 'basil', 'galbanum', 'pink pepper', '핑크 페퍼'],
  BASE_KEYS: ['우디', '우드', '시더', '샌달', '베티버', '파출리', '앰버', '머스크', '바닐라', '레더', '스웨이드', '스모키', '인센스',
    '오크모스', '모스', '통카', '벤조인', '오우드', '얼씨', '구르망', '카라멜', '버치', '프랑킨센스', '밀랍', '커피', '카카오', '미네랄',
    'wood', 'cedar', 'sandal', 'vetiver', 'patchouli', 'amber', 'musk', 'vanilla', 'leather', 'suede', 'smoke', 'incense',
    'moss', 'tonka', 'benzoin', 'oud', 'labdanum', 'ambergris', 'myrrh', 'frankincense', 'olibanum'],
  guessTier(label) {
    const l = label.toLowerCase();
    if (this.BASE_KEYS.some(k => l.includes(k))) return 'base';
    if (this.TOP_KEYS.some(k => l.includes(k))) return 'top';
    return 'middle';
  },
};

/* ───────── 칩 입력칸 (쉼표·Enter로 하나씩 담는다) ───────── */
function chipInput(box, { get, set, placeholder }) {
  function render() {
    const list = get();
    box.innerHTML = list.map((c, i) => `<span class="chip">${esc(c)}<button type="button" data-i="${i}" aria-label="${esc(c)} 빼기">×</button></span>`).join('')
      + `<input type="text" placeholder="${esc(list.length ? '' : placeholder)}" aria-label="${esc(placeholder)}">`;
  }
  function add(raw) {
    const parts = raw.split(/[,，、\n]/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) return false;
    const list = get().slice();
    parts.forEach(p => { if (!list.includes(p)) list.push(p); });
    set(list);
    return true;
  }
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (b) {
      const list = get().slice();
      list.splice(+b.dataset.i, 1);
      set(list);
      render();
    }
    box.querySelector('input').focus();
  });
  box.addEventListener('keydown', e => {
    const inp = e.target;
    if (inp.tagName !== 'INPUT') return;
    if (e.isComposing) {
      // 한글 조합 중 Enter: 조합이 끝난 뒤 담아야 두 번 누르지 않는다
      if (e.key === 'Enter') { e.preventDefault(); setTimeout(() => { if (add(inp.value)) { render(); box.querySelector('input').focus(); } }, 0); }
      return;
    }
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (add(inp.value)) { render(); box.querySelector('input').focus(); }
    } else if (e.key === 'Backspace' && !inp.value && get().length) {
      set(get().slice(0, -1));
      render();
      box.querySelector('input').focus();
    }
  });
  box.addEventListener('input', e => {
    // 붙여넣기처럼 쉼표가 들어오면 바로 나눠 담는다
    const inp = e.target;
    if (/[,，、\n]/.test(inp.value)) { if (add(inp.value)) { render(); box.querySelector('input').focus(); } }
  });
  box.addEventListener('focusout', e => {
    const inp = e.target;
    if (inp.tagName === 'INPUT' && inp.value.trim() && !box.contains(e.relatedTarget)) { add(inp.value); render(); }
  });
  render();
  return { render, add: v => { add(v); render(); } };
}

/* ───────── 자유 조향 ───────── */
const free = {
  sel: null,        // { s, e } 고른 단어 범위
  drag: null,
  chips: null,

  get d() { return store.data.free; },

  tokens() {
    // 띄어쓰기 단위로 자르고, 단어마다 순번을 붙인다
    const parts = this.d.concept.split(/(\s+)/).filter(p => p !== '');
    let i = 0;
    return parts.map(p => (/^\s+$/.test(p) ? { gap: p } : { i: i++, raw: p }));
  },
  words() { return this.tokens().filter(t => !t.gap); },
  clean(w) { return w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || w; },
  textOf(s, e) { return this.words().slice(s, e + 1).map(t => this.clean(t.raw)).join(' '); },
  entryAt(i) { return this.d.entries.find(en => i >= en.s && i <= en.e); },

  init() {
    $('#conceptInput').addEventListener('input', e => { this.d.concept = e.target.value; store.save(); });
    $('#conceptConfirm').addEventListener('click', () => this.confirm());
    $('#freeEdit').addEventListener('click', () => { this.d.confirmed = false; store.save(); this.sel = null; this.render(); $('#conceptInput').focus(); });
    $('#freeClear').addEventListener('click', () => {
      if ((this.d.concept || this.d.entries.length) && !confirm('컨셉 문장과 붙인 향조를 모두 지울까요?')) return;
      store.data.free = { concept: '', confirmed: false, entries: [] };
      store.save(); this.sel = null; this.render();
    });

    const pas = $('#passage');
    pas.addEventListener('pointerdown', e => {
      const w = e.target.closest('.w');
      if (!w) return;
      e.preventDefault();
      this.drag = { a: +w.dataset.i, b: +w.dataset.i };
      this.paintDrag();
    });
    pas.addEventListener('pointerover', e => {
      if (!this.drag) return;
      const w = e.target.closest('.w');
      if (w) { this.drag.b = +w.dataset.i; this.paintDrag(); }
    });
    // 손가락으로 끌 때는 pointerover가 안 오니 좌표로 찾는다
    pas.addEventListener('pointermove', e => {
      if (!this.drag || e.pointerType === 'mouse') return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const w = el && el.closest && el.closest('.w');
      if (w) { this.drag.b = +w.dataset.i; this.paintDrag(); }
    });
    window.addEventListener('pointerup', () => {
      if (!this.drag) return;
      const s = Math.min(this.drag.a, this.drag.b), e = Math.max(this.drag.a, this.drag.b);
      this.drag = null;
      if (s === e) {
        const en = this.entryAt(s);
        this.sel = en ? { s: en.s, e: en.e } : { s, e };
      } else this.sel = { s, e };
      this.render();
    });

    this.chips = chipInput($('#wordChips'), {
      placeholder: '향조를 적고 Enter (예: 마린, 오존)',
      get: () => { const en = this.selEntry(); return en ? en.accords : []; },
      set: list => this.setAccords(list),
    });

    const pick = e => {
      const b = e.target.closest('.pill');
      if (!b) return;
      const a = b.dataset.a;
      const list = this.chips ? (this.selEntry() || { accords: [] }).accords.slice() : [];
      const at = list.indexOf(a);
      if (at >= 0) list.splice(at, 1); else list.push(a);
      this.setAccords(list);
      this.renderPanel();
    };
    $('#wordHints').addEventListener('click', pick);
    $('#wordPalette').addEventListener('click', pick);
    $('#wordRemove').addEventListener('click', () => { this.setAccords([]); this.renderPanel(); });
    $('#freeSummary').addEventListener('click', e => {
      const r = e.target.closest('.sum-row');
      if (!r) return;
      this.sel = { s: +r.dataset.s, e: +r.dataset.e };
      this.render();
    });
    $('#freeDive').addEventListener('click', () => {
      const notes = this.notes();
      if (!notes.length) { toast('단어에 향조를 하나 이상 붙여 주세요'); return; }
      dive.start('free', notes);
    });
  },

  confirm() {
    const text = $('#conceptInput').value.trim();
    if (!text) { toast('컨셉 문장을 먼저 적어 주세요'); return; }
    // 다시 확정할 때 예전에 붙인 향조는 같은 단어를 찾아 옮겨 준다
    const oldWords = this.words().map(t => this.clean(t.raw));
    const old = this.d.entries.map(en => ({ ...en, seq: oldWords.slice(en.s, en.e + 1) }));
    this.d.concept = text;
    const nw = this.words().map(t => this.clean(t.raw));
    const used = new Set();
    const kept = [];
    old.forEach(en => {
      const len = en.seq.length;
      for (let i = 0; i + len <= nw.length; i++) {
        let ok = true;
        for (let k = 0; k < len; k++) if (nw[i + k] !== en.seq[k] || used.has(i + k)) { ok = false; break; }
        if (ok) {
          for (let k = 0; k < len; k++) used.add(i + k);
          kept.push({ s: i, e: i + len - 1, accords: en.accords });
          break;
        }
      }
    });
    this.d.entries = kept;
    this.d.confirmed = true;
    this.sel = null;
    store.save();
    this.render();
  },

  selEntry() { return this.sel && this.d.entries.find(en => en.s === this.sel.s && en.e === this.sel.e); },

  setAccords(list) {
    if (!this.sel) return;
    const { s, e } = this.sel;
    let en = this.selEntry();
    if (!en) {
      if (!list.length) return;
      // 새로 묶은 범위와 겹치는 예전 묶음은 합친다
      const over = this.d.entries.filter(x => x.e >= s && x.s <= e);
      this.d.entries = this.d.entries.filter(x => !(x.e >= s && x.s <= e));
      const merged = [];
      over.forEach(x => x.accords.forEach(a => { if (!merged.includes(a)) merged.push(a); }));
      en = { s, e, accords: merged };
      this.d.entries.push(en);
      this.d.entries.sort((a, b) => a.s - b.s);
      list = [...merged, ...list.filter(a => !merged.includes(a))];
    }
    en.accords = list;
    if (!list.length) this.d.entries = this.d.entries.filter(x => x !== en);
    store.save();
    this.renderPassage();
    this.renderPills();
    this.renderSummary();
  },

  notes() {
    // 같은 향조는 하나로 합치고, 어느 단어에서 왔는지 모아 둔다
    const map = new Map();
    this.d.entries.forEach(en => {
      const src = this.textOf(en.s, en.e);
      en.accords.forEach(a => {
        const k = a.trim();
        if (!k) return;
        if (!map.has(k)) map.set(k, { label: k, src: [], tier: accords.guessTier(k) });
        const n = map.get(k);
        if (!n.src.includes(src)) n.src.push(src);
      });
    });
    return [...map.values()];
  },

  paintDrag() {
    const s = Math.min(this.drag.a, this.drag.b), e = Math.max(this.drag.a, this.drag.b);
    document.querySelectorAll('#passage .w').forEach(w => {
      const i = +w.dataset.i;
      w.classList.toggle('sel', i >= s && i <= e);
    });
  },

  render() {
    const on = this.d.confirmed && this.d.concept.trim();
    $('#freeEditor').hidden = !!on;
    $('#freeReader').hidden = !on;
    $('#freeEdit').hidden = !on;
    $('#conceptInput').value = this.d.concept;
    if (!on) this.sel = null;
    this.renderPassage();
    this.renderPanel();
    this.renderSummary();
  },

  renderPassage() {
    if (!this.d.confirmed) { $('#passage').innerHTML = ''; return; }
    const sel = this.sel;
    $('#passage').innerHTML = this.tokens().map(t => {
      if (t.gap) return '<span class="gap"> </span>';
      const en = this.entryAt(t.i);
      const cls = ['w'];
      if (en) {
        cls.push('has');
        if (en.s !== en.e) { cls.push('grp'); if (t.i === en.s) cls.push('grp-s'); if (t.i === en.e) cls.push('grp-e'); }
      }
      if (sel && t.i >= sel.s && t.i <= sel.e) cls.push('sel');
      // 묶음의 향조 이름은 마지막 단어 밑에 한 번만
      const tag = en && t.i === en.e ? en.accords.join(' · ') : '';
      return `<span class="${cls.join(' ')}" data-i="${t.i}"><span>${esc(t.raw)}</span><small>${esc(tag)}</small></span>`;
    }).join('');
  },

  renderPanel() {
    const has = !!this.sel;
    $('#wordEmpty').hidden = has;
    $('#wordEdit').hidden = !has;
    if (!has) return;
    const text = this.textOf(this.sel.s, this.sel.e);
    $('#wordBig').textContent = text;
    this.chips.render();
    this.renderPills();
  },

  renderPills() {
    if (!this.sel) return;
    const cur = (this.selEntry() || { accords: [] }).accords;
    const hints = accords.hints(this.textOf(this.sel.s, this.sel.e));
    $('#wordHints').innerHTML = hints.length
      ? hints.map(a => `<button type="button" class="pill hint${cur.includes(a) ? ' on' : ''}" data-a="${esc(a)}">${esc(a)}</button>`).join('')
      : '<span class="muted">이 단어엔 떠오르는 추천이 없어요. 직접 적거나 팔레트에서 골라 주세요.</span>';
    $('#wordPalette').innerHTML = accords.PALETTE.map(a => `<button type="button" class="pill${cur.includes(a) ? ' on' : ''}" data-a="${esc(a)}">${esc(a)}</button>`).join('');
  },

  renderSummary() {
    const list = this.d.entries.filter(en => en.accords.length);
    $('#freeSummary').innerHTML = list.length
      ? list.map(en => `<div class="sum-row" data-s="${en.s}" data-e="${en.e}"><b>${esc(this.textOf(en.s, en.e))}</b>→<span>${esc(en.accords.join(' · '))}</span></div>`).join('')
      : '<p class="empty">아직 붙인 향조가 없어요.</p>';
    const n = this.notes().length;
    $('#freeCount').textContent = n ? `향조 ${n}개` : '';
  },
};

/* ───────── 타겟 레퍼런스 ─────────
   시향 엑셀과 같은 구조: 타겟마다 시향 회차(날짜·시간) 열이 있고, 회차마다 T/M/B/TOTAL 칸에 글로 적는다.
   칸의 글은 쉼표·+·줄바꿈으로 조각을 나눠 물에 띄우고, 조각을 누르면 띄우지 않게 뺄 수 있다. */
const ROWS = ['top', 'middle', 'base', 'total'];
const ROW_MARK = { top: 'T', middle: 'M', base: 'B', total: 'TOTAL' };
const ROW_PH = { top: '처음 스치는 향', middle: '향의 심장', base: '잔향', total: '전체 인상' };
const EXCELJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
const uid = () => Math.random().toString(36).slice(2, 9);
const pad2 = n => String(n).padStart(2, '0');

const ref = {
  get d() { return store.data.ref; },

  newSession() {
    const now = new Date();
    return {
      id: uid(),
      date: `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`,
      time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}`,
      top: '', middle: '', base: '', total: '',
      off: { top: [], middle: [], base: [], total: [] },
    };
  },
  newTarget(name = '') { return { id: uid(), name, dive: true, sessions: [this.newSession()] }; },

  // 칸의 글 → 물에 띄울 조각
  frags(text) {
    return String(text || '')
      .split(/[,，、+\n]|\s\/\s/)
      .map(s => s.trim().replace(/^[\s.·~\-]+|[\s.,·~?!]+$/g, ''))
      .filter(Boolean);
  },

  find(el) {
    const card = el.closest('.target');
    const t = card && this.d.targets.find(x => x.id === card.dataset.tid);
    const col = el.closest('[data-sid]');
    const s = t && col && t.sessions.find(x => x.id === col.dataset.sid);
    return { t, s };
  },

  init() {
    $('#refProject').addEventListener('input', e => { this.d.project = e.target.value; store.save(); });
    $('#refAddTarget').addEventListener('click', () => {
      this.d.targets.push(this.newTarget());
      store.save(); this.render();
      const cards = document.querySelectorAll('#refTargets .target');
      cards[cards.length - 1].querySelector('.t-name').focus();
    });
    $('#refClear').addEventListener('click', () => {
      if (!confirm('프로젝트 이름과 타겟을 모두 지울까요?')) return;
      store.data.ref = { project: '', targets: [this.newTarget()] };
      store.save(); this.render();
    });
    $('#refImport').addEventListener('click', () => $('#refFile').click());
    $('#refFile').addEventListener('change', e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (f) this.importXlsx(f);
    });
    $('#refExport').addEventListener('click', () => this.exportXlsx());

    const box = $('#refTargets');
    box.addEventListener('input', e => {
      const f = e.target.dataset.f;
      if (!f) return;
      const { t, s } = this.find(e.target);
      if (!t) return;
      if (f === 'name') t.name = e.target.value;
      else if (f === 'dive') t.dive = e.target.checked;
      else if (s && (f === 'date' || f === 'time')) s[f] = e.target.value;
      else if (s && ROWS.includes(f)) {
        s[f] = e.target.value;
        e.target.closest('.sh-cell').querySelector('.frags').innerHTML = this.fragsHtml(s, f);
      }
      store.save();
      this.count();
    });
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const { t, s } = this.find(b);
      if (!t) return;
      const act = b.dataset.act;
      if (act === 'add-session') {
        t.sessions.push(this.newSession());
        store.save(); this.render();
        box.querySelector(`.target[data-tid="${t.id}"] .sheet-wrap`).scrollLeft = 99999;
      } else if (act === 'del-session' && s) {
        if (t.sessions.length === 1) { toast('시간대는 하나 이상 있어야 해요'); return; }
        const filled = ROWS.some(r => s[r].trim());
        if (filled && !confirm(`${this.when(s)} 시향 기록을 지울까요?`)) return;
        t.sessions = t.sessions.filter(x => x !== s);
        store.save(); this.render();
      } else if (act === 'del-target') {
        const filled = t.name.trim() || t.sessions.some(x => ROWS.some(r => x[r].trim()));
        if (filled && !confirm(`"${t.name || '이름 없는 타겟'}"을(를) 지울까요?`)) return;
        this.d.targets = this.d.targets.filter(x => x !== t);
        if (!this.d.targets.length) this.d.targets.push(this.newTarget());
        store.save(); this.render();
      } else if (act === 'frag' && s) {
        const row = b.closest('.sh-cell').dataset.row;
        const off = s.off[row];
        const i = off.indexOf(b.dataset.w);
        if (i >= 0) off.splice(i, 1); else off.push(b.dataset.w);
        b.closest('.frags').innerHTML = this.fragsHtml(s, row);
        store.save(); this.count();
      }
    });

    $('#refDive').addEventListener('click', () => {
      const notes = this.notes();
      if (!notes.length) { toast('시향 기록을 하나 이상 적어 주세요'); return; }
      const names = this.d.targets.filter(t => t.dive !== false && t.name.trim()).map(t => t.name.trim());
      dive.start('ref', notes, names.join(' · '));
    });
  },

  when(s) {
    const [, m, d] = (s.date || '').split('-');
    return [m && d ? `${+m}/${+d}` : '', s.time || ''].filter(Boolean).join(' ') || '날짜 없음';
  },

  // 물에 띄울 향조: 체크한 타겟의 모든 회차·칸에서 빼지 않은 조각. 같은 조각은 하나로 합친다.
  notes() {
    const map = new Map();
    this.d.targets.filter(t => t.dive !== false).forEach(t => {
      t.sessions.forEach(s => {
        ROWS.forEach(row => {
          this.frags(s[row]).forEach(w => {
            if (s.off[row].includes(w)) return;
            const key = w.toLowerCase();
            const src = `${t.name.trim() || '타겟'} ${this.when(s)}${row === 'total' ? ' TOTAL' : ''}`;
            if (!map.has(key)) {
              const tier = row === 'total' ? accords.guessTier(w) : row;
              map.set(key, { label: w, tier, orig: tier, src: [] });
            }
            const n = map.get(key);
            if (!n.src.includes(src)) n.src.push(src);
          });
        });
      });
    });
    return [...map.values()];
  },

  count() {
    const n = this.notes().length;
    $('#refCount').textContent = n ? `떠다닐 조각 ${n}개` : '';
  },

  fragsHtml(s, row) {
    return this.frags(s[row]).map(w => {
      const off = s.off[row].includes(w);
      return `<button type="button" class="frag${off ? ' off' : ''}" data-act="frag" data-w="${esc(w)}" title="${off ? '눌러서 다시 띄우기' : '눌러서 물에 안 띄우기'}">${esc(w)}</button>`;
    }).join('');
  },

  render() {
    $('#refProject').value = this.d.project;
    $('#refTargets').innerHTML = this.d.targets.map((t, i) => {
      const heads = t.sessions.map(s => `
        <div class="sh-head" data-sid="${s.id}">
          <input type="date" data-f="date" value="${esc(s.date)}" aria-label="시향 날짜">
          <input type="time" data-f="time" value="${esc(s.time)}" aria-label="시향 시간">
          <button type="button" class="sh-del" data-act="del-session" title="이 시간대 빼기">×</button>
        </div>`).join('');
      const rows = ROWS.map(row => `
        <div class="sh-label ${row}">${ROW_MARK[row]}</div>
        ${t.sessions.map(s => `
          <div class="sh-cell ${row}" data-sid="${s.id}" data-row="${row}">
            <textarea data-f="${row}" rows="2" spellcheck="false" placeholder="${ROW_PH[row]}">${esc(s[row])}</textarea>
            <div class="frags">${this.fragsHtml(s, row)}</div>
          </div>`).join('')}`).join('');
      return `
      <div class="pixel-box card target" data-tid="${t.id}">
        <div class="card-title">
          <span class="t-num">${i + 1}</span>
          <input class="t-name" data-f="name" value="${esc(t.name)}" placeholder="타겟 이름 — 예) 브랜드 - 향수 이름" aria-label="타겟 이름">
          <label class="t-dive"><input type="checkbox" data-f="dive"${t.dive !== false ? ' checked' : ''}> 물에 띄우기</label>
          <button type="button" class="kbtn" data-act="del-target" title="타겟 지우기">🗑</button>
        </div>
        <div class="sheet-wrap">
          <div class="sheet" style="--n:${t.sessions.length}">
            <div class="sh-corner">시향</div>
            ${heads}
            <button type="button" class="sh-add" data-act="add-session">＋<br>시간대<br>추가</button>
            ${rows}
          </div>
        </div>
      </div>`;
    }).join('');
    this.count();
  },

  /* ── 엑셀 ── */
  loadExcel() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (!this.excelP) {
      this.excelP = new Promise((res, rej) => {
        const sc = document.createElement('script');
        sc.src = EXCELJS_URL;
        sc.onload = () => res(window.ExcelJS);
        sc.onerror = () => { this.excelP = null; rej(new Error('엑셀 도구를 불러오지 못했어요')); };
        document.head.appendChild(sc);
      });
    }
    return this.excelP;
  },

  // 시향 엑셀 읽기: "1. 이름" 줄 → 날짜 줄 → 시간 줄 → T/M/B/TOTAL 줄이 타겟마다 되풀이된다.
  async importXlsx(file) {
    let Excel;
    try { Excel = await this.loadExcel(); } catch (e) { toast(e.message); return; }
    const wb = new Excel.Workbook();
    try { await wb.xlsx.load(await file.arrayBuffer()); } catch (e) { toast('엑셀 파일을 읽지 못했어요'); return; }
    const out = this.parseSheet(wb.worksheets[0]);
    if (!out.length) { toast('이 엑셀에서 타겟을 찾지 못했어요'); return; }
    const hasData = this.d.targets.some(t => t.name.trim() || t.sessions.some(s => ROWS.some(r => s[r].trim())));
    if (hasData && !confirm(`엑셀의 타겟 ${out.length}개로 지금 적힌 내용을 바꿀까요?`)) return;
    this.d.targets = out;
    const m = file.name.match(/^(.+?)_/);
    if (m) this.d.project = m[1];
    store.save();
    this.render();
    toast(`타겟 ${out.length}개를 불러왔어요`);
  },

  parseSheet(ws) {
    const text = v => {
      if (v == null) return '';
      if (v instanceof Date) return v;
      if (typeof v === 'object') {
        if (v.richText) return v.richText.map(r => r.text).join('');
        if (v.text != null) return String(v.text);
        if (v.result != null) return v.result instanceof Date ? v.result : String(v.result);
        return '';
      }
      return String(v);
    };
    const rowOf = a => {
      const k = String(a).trim().toLowerCase();
      if (/^(t|top|탑|톱|head)$/.test(k)) return 'top';
      if (/^(m|mid|middle|미들|heart|하트)$/.test(k)) return 'middle';
      if (/^(b|base|베이스|bottom)$/.test(k)) return 'base';
      if (/^(total|토탈|전체|종합)$/.test(k)) return 'total';
      return null;
    };
    // 엑셀 시간만 있는 칸은 1899-12-30 날짜로 들어온다
    const asDate = v => {
      if (v instanceof Date) return v.getUTCFullYear() > 1900 ? `${v.getUTCFullYear()}-${pad2(v.getUTCMonth() + 1)}-${pad2(v.getUTCDate())}` : null;
      const m = String(v).match(/^\s*(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})/);
      return m ? `${m[1]}-${pad2(m[2])}-${pad2(m[3])}` : null;
    };
    const asTime = v => {
      if (v instanceof Date) {
        if (v.getUTCFullYear() > 1900 && !v.getUTCHours() && !v.getUTCMinutes()) return null;
        return `${pad2(v.getUTCHours())}:${pad2(v.getUTCMinutes())}`;
      }
      const m = String(v).match(/(?:^|\s)(\d{1,2}):(\d{2})/);
      return m ? `${pad2(m[1])}:${m[2]}` : null;
    };
    const maxCol = ws.columnCount;
    const targets = [];
    let cur = null;
    const col = c => {
      if (!cur.cols[c]) cur.cols[c] = { ...this.newSession(), date: '', time: '' };
      return cur.cols[c];
    };
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const a = text(row.getCell(1).value);
      const cells = [];
      for (let c = 2; c <= maxCol; c++) cells[c] = text(row.getCell(c).value);
      const tier = typeof a === 'string' ? rowOf(a) : null;
      const dated = !tier && cells.some(v => v && (asDate(v) || asTime(v)));
      if (cur && dated) {
        cells.forEach((v, c) => {
          if (!v) return;
          const d = asDate(v), tm = asTime(v);
          if (d) col(c).date = d;
          if (tm) col(c).time = tm;
        });
      } else if (cur && tier) {
        cells.forEach((v, c) => { if (typeof v === 'string' && v.trim()) col(c)[tier] = v.trim(); });
      } else if (typeof a === 'string' && a.trim() && !/^[<\[(]/.test(a.trim())) {
        cur = { name: a.trim().replace(/^\d+\s*[.)]\s*/, ''), cols: {} };
        targets.push(cur);
      }
    }
    return targets.map(t => {
      const cs = Object.keys(t.cols).map(Number).sort((x, y) => x - y).map(c => t.cols[c]);
      // 병합 칸처럼 날짜가 빈 회차는 왼쪽 회차의 날짜를 이어받는다
      cs.forEach((s, i) => { if (!s.date && i) s.date = cs[i - 1].date; });
      return { id: uid(), name: t.name, dive: true, sessions: cs.length ? cs : [this.newSession()] };
    });
  },

  // 같은 양식으로 저장: 맑은 고딕 11pt, 제목·날짜·시간·구분은 굵게, 같은 날짜는 병합, 타겟마다 10줄 간격.
  async buildWorkbook() {
    const Excel = await this.loadExcel();
    const wb = new Excel.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    const font = { name: '맑은 고딕', size: 11 };
    const bold = { ...font, bold: true };
    const center = { horizontal: 'center', vertical: 'middle', wrapText: true };
    const maxN = Math.max(1, ...this.d.targets.map(t => t.sessions.length));
    ws.getColumn(1).width = 13;
    for (let c = 2; c <= maxN + 1; c++) ws.getColumn(c).width = c === 2 ? 64.6 : 47.4;
    const put = (r, c, v, f, al) => {
      const cell = ws.getCell(r, c);
      cell.value = v;
      cell.font = f;
      if (al) cell.alignment = al;
      return cell;
    };
    put(2, 1, '<타겟 레퍼런스 향취 분석>', font, { vertical: 'middle' });
    let r = 4;
    this.d.targets.forEach((t, i) => {
      put(r, 1, `${i + 1}. ${t.name.trim()}`, bold, { vertical: 'middle' });
      const ss = t.sessions;
      // 날짜 줄: 같은 날이 이어지면 병합
      let start = 0;
      for (let j = 0; j <= ss.length; j++) {
        if (j < ss.length && ss[j].date === ss[start].date) continue;
        if (ss[start].date) {
          const [y, m, d] = ss[start].date.split('-').map(Number);
          put(r + 1, start + 2, new Date(Date.UTC(y, m - 1, d)), bold, center).numFmt = 'mm-dd-yy';
        }
        if (j - 1 > start) ws.mergeCells(r + 1, start + 2, r + 1, j + 1);
        start = j;
      }
      ss.forEach((s, j) => {
        if (!s.time) return;
        const [h, mi] = s.time.split(':').map(Number);
        put(r + 2, j + 2, new Date(Date.UTC(1899, 11, 30, h, mi)), bold, center).numFmt = 'h:mm';
      });
      ROWS.forEach((row, k) => {
        const rr = r + 3 + k;
        put(rr, 1, ROW_MARK[row], bold, center);
        let lines = 1;
        ss.forEach((s, j) => {
          put(rr, j + 2, s[row] || null, font, center);
          lines = Math.max(lines, (s[row] || '').split('\n').length);
        });
        if (lines > 1) ws.getRow(rr).height = 16.5 * lines;
      });
      r += 10;
    });
    return wb;
  },

  async exportXlsx() {
    let wb;
    try { wb = await this.buildWorkbook(); } catch (e) { toast(e.message || '엑셀을 만들지 못했어요'); return; }
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    const proj = (this.d.project || '').trim();
    a.href = URL.createObjectURL(blob);
    a.download = `${proj ? proj + '_' : ''}타겟 레퍼런스 관능 결과.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

/* ───────── 물질 ───────── */
const dive = {
  get s() { return store.data.dive; },

  start(mode, notes, title) {
    const prev = store.data.dive;
    store.data.dive = {
      mode,
      // 다시 물질하러 와도 같은 모드면 적어 둔 컨셉은 남긴다
      concept: prev && prev.mode === mode ? (prev.concept || '') : '',
      title: mode === 'free' ? store.data.free.concept : (title || ''),
      // 레퍼런스: 처음 단계별로 띄운 조각 목록 (레시피에서 몇 개 건졌는지 비교)
      target: mode === 'ref' ? Object.fromEntries(TIERS.map(t => [t, notes.filter(n => n.orig === t).map(n => n.label)])) : null,
      notes: notes.map((n, i) => ({ id: i + 1, label: n.label, tier: n.tier, orig: n.orig || null, src: n.src || [], caught: false, at: 0 })),
    };
    store.save();
    location.hash = '#dive';
  },

  init() {
    $('#diveBack').addEventListener('click', () => { location.hash = this.s && this.s.mode === 'ref' ? '#ref' : '#free'; });
    $('#sceneSeg').addEventListener('click', e => {
      const b = e.target.closest('button[data-scene]');
      if (!b) return;
      store.data.scene = b.dataset.scene;
      store.save();
      Sea.setScene(store.data.scene);
      this.renderScene();
    });
    $('#diveDone').addEventListener('click', () => lab.fromDive());
    // 지금 망사리로 만들고 싶은 컨셉 (레시피에 같이 남는다)
    $('#netConcept').addEventListener('input', e => {
      if (!this.s) return;
      this.s.concept = e.target.value;
      store.save();
    });
    // 조각 직접 만들기: 물에 띄우거나 망사리에 바로 담는다
    $('#netAddTier').addEventListener('click', e => {
      const b = e.target.closest('button[data-t]');
      if (!b) return;
      $('#netAddTier').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    });
    const addNote = to => {
      const label = $('#netAddLabel').value.trim();
      if (!label) { $('#netAddLabel').focus(); return; }
      const s = this.s;
      if (s.notes.some(n => n.label.toLowerCase() === label.toLowerCase())) { toast('이미 있는 조각이에요'); return; }
      const tier = ($('#netAddTier .on') || {}).dataset?.t || 'middle';
      const n = { id: s.notes.reduce((m, x) => Math.max(m, x.id), 0) + 1, label, tier, orig: null, src: ['직접 추가'], caught: to === 'net', at: to === 'net' ? Date.now() : 0 };
      s.notes.push(n);
      store.save();
      if (to === 'sea') Sea.release(n);
      this.renderNet(n.id);
      $('#netAddLabel').value = '';
      $('#netAddLabel').focus();
    };
    $('#netAdd').addEventListener('submit', e => { e.preventDefault(); addNote('sea'); });
    $('#netAdd').addEventListener('click', e => { if (e.target.closest('button[data-to="net"]')) addNote('net'); });
    $('#diveRandom').addEventListener('click', () => {
      if (!Sea.catchRandom()) toast('물에 남은 향조가 없어요');
    });
    $('#netList').addEventListener('click', e => {
      const li = e.target.closest('.net-item');
      if (!li) return;
      const n = this.s.notes.find(x => x.id === +li.dataset.id);
      if (!n) return;
      const tb = e.target.closest('button[data-t]');
      if (tb) { n.tier = tb.dataset.t; store.save(); this.renderNet(); return; }
      if (e.target.closest('.rel')) {
        n.caught = false;
        store.save();
        Sea.release(n);
        this.renderNet();
      }
    });
  },

  show() {
    if (!this.s) { location.hash = ''; return; }
    const title = this.s.mode === 'free' ? '🫧 ' + (this.s.title || '자유 조향') : '🧭 ' + (this.s.title || '이름 없는 타겟');
    $('#diveTitle').textContent = title;
    $('#diveTitle').title = title;
    this.renderScene();
    this.renderNet();
    $('#netConcept').value = this.s.concept || '';
    const fontReady = document.fonts ? document.fonts.load('12px "Galmuri11"').catch(() => {}) : Promise.resolve();
    const token = this.token = (this.token || 0) + 1;   // 연달아 불려도 마지막 한 번만 띄운다
    fontReady.then(() => {
      if (location.hash !== '#dive' || token !== this.token) return;
      Sea.mount($('#sea'), this.s.notes, {
        scene: store.data.scene,
        onCatch: note => {
          note.caught = true;
          note.at = Date.now();
          store.save();
          this.renderNet(note.id);
        },
        caughtTiers: () => this.s.notes.filter(n => n.caught).sort((a, b) => a.at - b.at).map(n => n.tier),
        total: () => this.s.notes.length,
      });
    });
  },

  renderScene() {
    document.querySelectorAll('#sceneSeg button').forEach(b => b.classList.toggle('on', b.dataset.scene === store.data.scene));
  },

  renderNet() {
    const caught = this.s.notes.filter(n => n.caught);
    $('#netCount').textContent = `${caught.length} / ${this.s.notes.length}`;
    if (!caught.length) {
      $('#netList').innerHTML = '<p class="empty">아직 빈 망사리예요.<br>떠다니는 향조를 눌러 담아 보세요!</p>';
    } else {
      $('#netList').innerHTML = TIERS.map(t => {
        const list = caught.filter(n => n.tier === t).sort((a, b) => a.at - b.at);
        return `<div class="net-group ${t}"><h4>${TIER_NAME[t]}</h4>${list.length ? `<ul>${list.map(n => `
          <li class="net-item" data-id="${n.id}">
            <span class="nm">${esc(n.label)}${n.src.length ? `<small>${esc(n.src.join(', '))}</small>` : ''}</span>
            <span class="tier-btns" role="group" aria-label="단계 바꾸기">${TIERS.map(x => `<button type="button" data-t="${x}" class="${n.tier === x ? 'on' : ''}" title="${TIER_NAME[x]}">${TIER_NAME[x][0]}</button>`).join('')}</span>
            <button type="button" class="rel" title="망사리에서 빼서 물에 다시 띄우기">빼기</button>
          </li>`).join('')}</ul>` : '<p class="net-empty">—</p>'}</div>`;
      }).join('');
    }
    const left = this.s.notes.length - caught.length;
    $('#netLeft').textContent = left ? `물에 남은 향조 ${left}개` : '모두 건졌어요 🎉';
  },
};

/* ───────── 실험노트 ─────────
   사용자의 실험노트 엑셀과 같은 구조:
   머리(날짜·업무 종류·의뢰인·의뢰사/제품·수출국·단가·타겟·DESCRIPTION·특이사항)
   → 처방표: 줄 = 향료(NO·CODE·COMPANY·PRICE·비고), 칸 = 시안 A, B, C…(칸마다 도합 100%),
     시안마다 변경 메모·LAB 향료명·원가·평가, 확정 시안은 노란색.
   망사리 조각은 향료에 묶는다(한 조각을 여러 향료에). 노트는 store.data.recipes 에 저장한다. */
const INFO_FIELDS = [
  ['date', '날짜'], ['kind', '업무 종류'], ['client', '의뢰인'], ['product', '의뢰사/의뢰 제품'],
  ['country', '수출국'], ['price', '단가'], ['target', '타겟'], ['concept', 'DESCRIPTION'], ['special', '특이사항'],
];

const lab = {
  id: null,          // 열려 있는 노트 id
  sel: new Set(),    // ①에서 고른 조각 이름

  get r() { return store.data.recipes.find(x => x.id === this.id) || null; },

  uid() { return Math.random().toString(36).slice(2, 9); },
  // 0 → A, 25 → Z, 26 → AA …
  letter(i) { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; },
  nextLabel(r) {
    const used = new Set(r.trials.map(t => t.label));
    for (let i = 0; ; i++) if (!used.has(this.letter(i))) return this.letter(i);
  },
  frags(r) { return TIERS.flatMap(t => r.tiers[t].map(n => ({ ...n, tier: t }))); },
  num(v) { const x = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(x) ? x : 0; },
  fmt(x) { return (Math.round(x * 1000) / 1000).toString(); },
  won(x) { return Math.round(x).toLocaleString('ko-KR'); },
  sum(r, tr) { return r.materials.reduce((a, m) => a + this.num(tr.amt[m.id]), 0); },
  // 원가(원/kg) = Σ 향료 단가 × 함량% / 100
  cost(r, tr) { return r.materials.reduce((a, m) => a + this.num(m.price) * this.num(tr.amt[m.id]) / 100, 0); },
  hasPrice(r) { return r.materials.some(m => this.num(m.price)); },

  /* 망사리 → 노트: 이번 물질에서 만든 노트가 있으면 조각만 새로 맞추고, 향료·처방은 그대로 둔다 */
  fromDive() {
    const s = dive.s;
    const caught = s.notes.filter(n => n.caught);
    if (!caught.length) { toast('먼저 향조를 하나 이상 담아 주세요'); return; }
    const tiers = Object.fromEntries(TIERS.map(t => [t, caught.filter(n => n.tier === t).sort((a, b) => a.at - b.at).map(n => ({ label: n.label, src: n.src }))]));
    let r = store.data.recipes.find(x => x.id === s.noteId);
    if (r) {
      const labels = new Set(caught.map(n => n.label));
      r.tiers = tiers;
      if ((s.concept || '').trim()) r.concept = s.concept.trim();
      r.materials.forEach(m => { m.frags = m.frags.filter(l => labels.has(l)); });
    } else {
      r = store.normalizeRecipe({
        id: Date.now().toString(36),
        name: s.mode === 'free'
          ? (s.title || '자유 조향').slice(0, 20) + (s.title && s.title.length > 20 ? '…' : '')
          : `${s.title || '타겟'} 따라잡기`,
        mode: s.mode,
        context: s.title || '',
        concept: (s.concept || '').trim(),
        target: s.target,
        tiers,
        at: Date.now(),
      });
      store.data.recipes.unshift(r);
      s.noteId = r.id;
    }
    store.save();
    location.hash = '#note=' + r.id;
  },

  init() {
    const pg = $('#page-note');
    pg.addEventListener('input', e => {
      const r = this.r;
      if (!r) return;
      const el = e.target;
      const f = el.dataset.f;
      if (el.id === 'labName') r.name = el.value;
      else if (el.dataset.info) {
        if (el.dataset.info === 'concept') r.concept = el.value; else r.info[el.dataset.info] = el.value;
      } else if (el.dataset.mat && !el.dataset.trial) {
        const m = r.materials.find(x => x.id === el.dataset.mat);
        if (!m) return;
        m[f] = el.value;
        if (f === 'price') r.trials.forEach(tr => this.renderFoot(r, tr));
      } else if (el.dataset.trial) {
        const tr = r.trials.find(x => x.id === el.dataset.trial);
        if (!tr) return;
        if (el.dataset.mat) { tr.amt[el.dataset.mat] = el.value; this.renderFoot(r, tr); }
        else tr[f] = el.value;
      } else return;
      store.save();
    });
    // 처방 칸에서 Enter → 아래 향료 칸
    pg.addEventListener('keydown', e => {
      const el = e.target;
      if (e.key !== 'Enter' || !el.dataset.trial || !el.dataset.mat || e.isComposing) return;
      e.preventDefault();
      const r = this.r;
      const i = r.materials.findIndex(m => m.id === el.dataset.mat);
      const next = r.materials[i + 1];
      if (next) pg.querySelector(`input[data-trial="${el.dataset.trial}"][data-mat="${next.id}"]`)?.focus();
    });
    pg.addEventListener('click', e => {
      const r = this.r;
      if (!r) return;
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      const act = b.dataset.act;
      const mat = () => r.materials.find(x => x.id === b.dataset.mat);
      const trial = () => r.trials.find(x => x.id === b.dataset.trial);
      if (act === 'sel') {
        const l = b.dataset.label;
        this.sel.has(l) ? this.sel.delete(l) : this.sel.add(l);
        this.renderFrags(r);
        return;
      }
      if (act === 'clear-sel') { this.sel.clear(); this.renderFrags(r); return; }
      if (act === 'new-mat') {
        const name = $('#labMatName').value.trim();
        if (!name && !this.sel.size) { $('#labMatName').focus(); toast('향료 이름을 적거나 조각을 골라 주세요'); return; }
        r.materials.push({ id: this.uid(), name, no: '', company: '', price: '', memo: '', frags: [...this.sel] });
        $('#labMatName').value = '';
        this.sel.clear();
      } else if (act === 'add-to') {
        const m = mat();
        if (!this.sel.size) { toast('위에서 넣을 조각을 먼저 골라 주세요'); return; }
        this.sel.forEach(l => { if (!m.frags.includes(l)) m.frags.push(l); });
        this.sel.clear();
      } else if (act === 'unlink') {
        const m = mat();
        m.frags = m.frags.filter(l => l !== b.dataset.label);
      } else if (act === 'del-mat') {
        const m = mat();
        const used = r.trials.some(t => this.num(t.amt[m.id]));
        if (used && !confirm(`"${m.name || '이름 없는 향료'}"에 적은 처방 숫자도 함께 지울까요?`)) return;
        r.materials = r.materials.filter(x => x !== m);
        r.trials.forEach(t => { delete t.amt[m.id]; });
      } else if (act === 'mat-up' || act === 'mat-down') {
        const i = r.materials.findIndex(x => x.id === b.dataset.mat);
        const j = act === 'mat-up' ? i - 1 : i + 1;
        if (j < 0 || j >= r.materials.length) return;
        [r.materials[i], r.materials[j]] = [r.materials[j], r.materials[i]];
      } else if (act === 'add-trial') {
        // 새 시안은 빈 칸으로 시작한다
        r.trials.push({ id: this.uid(), label: this.nextLabel(r), amt: {}, lab: '', change: '', memo: '', pick: false });
      } else if (act === 'del-trial') {
        if (r.trials.length <= 1) { toast('시안은 하나 이상 있어야 해요'); return; }
        const tr = trial();
        if (this.sum(r, tr) && !confirm(`시안 ${tr.label}를 지울까요?`)) return;
        r.trials = r.trials.filter(x => x !== tr);
      } else if (act === 'choose') {
        // 확정 시안(엑셀에서 노란 칸)은 하나만
        const tr = trial();
        const on = !tr.pick;
        r.trials.forEach(t => { t.pick = false; });
        tr.pick = on;
      } else if (act === 'fill') {
        // 남은 % 를 이 칸에 채운다
        const tr = trial(), m = mat();
        const rest = 100 - (this.sum(r, tr) - this.num(tr.amt[m.id]));
        if (rest < 0) { toast('이미 100%를 넘었어요'); return; }
        tr.amt[m.id] = this.fmt(rest);
      } else if (act === 'copy') { this.copy(r); return; }
      else if (act === 'print') { this.print(r); return; }
      else if (act === 'export') { this.exportXlsx(r); return; }
      else if (act === 'del-note') {
        if (!confirm('이 실험노트를 지울까요? 되돌릴 수 없어요.')) return;
        store.data.recipes = store.data.recipes.filter(x => x !== r);
        store.save();
        location.hash = '';
        return;
      } else if (act === 'back-dive') {
        location.hash = dive.s && dive.s.noteId === r.id ? '#dive' : '';
        return;
      } else return;
      store.save();
      this.render();
    });
  },

  show(id) {
    if (id !== this.id) this.sel.clear();
    this.id = id;
    if (!this.r) { location.hash = ''; return; }
    this.render();
  },

  render() {
    const r = this.r;
    $('#labBackDive').hidden = !(dive.s && dive.s.noteId === r.id);
    $('#labName').value = r.name;
    $('#labMeta').textContent = `${r.mode === 'free' ? '🫧 자유 조향' : '🧭 타겟 레퍼런스'}에서 건진 조각 · ${new Date(r.at).toLocaleDateString('ko-KR')}`;
    $('#labContext').hidden = !r.context;
    $('#labContext').textContent = r.context ? (r.mode === 'free' ? '💭 ' : '🧭 ') + r.context : '';
    this.renderInfo(r);
    this.renderFrags(r);
    this.renderTable(r);
  },

  // 노트 머리: 엑셀 A1:B9 와 같은 칸
  renderInfo(r) {
    $('#labInfo').innerHTML = INFO_FIELDS.map(([k, name]) => {
      const v = k === 'concept' ? r.concept : r.info[k];
      const wide = k === 'concept' || k === 'special';
      const input = k === 'date'
        ? `<input class="field" type="date" data-info="date" value="${esc(v)}">`
        : wide
          ? `<textarea class="field" data-info="${k}" rows="2" spellcheck="false" placeholder="${k === 'concept' ? '만들고 싶은 컨셉' : ''}">${esc(v)}</textarea>`
          : `<input class="field" data-info="${k}" value="${esc(v)}" spellcheck="false">`;
      return `<label class="info-row${wide ? ' wide' : ''}"><span>${name}</span>${input}</label>`;
    }).join('');
  },

  // ① 조각 고르기: 고른 조각은 ✓, 아직 어느 향료에도 안 들어간 조각은 점선
  renderFrags(r) {
    const count = {};
    r.materials.forEach(m => m.frags.forEach(l => { count[l] = (count[l] || 0) + 1; }));
    const all = this.frags(r);
    const left = all.filter(n => !count[n.label]).length;
    $('#labFrags').innerHTML = TIERS.map(t => {
      const list = all.filter(n => n.tier === t);
      if (!list.length) return '';
      return `<div class="lab-tier ${t}"><h4>${TIER_NAME[t]}</h4><div class="lab-pills">${list.map(n => `
        <button type="button" class="lab-frag ${t}${this.sel.has(n.label) ? ' sel' : ''}${count[n.label] ? '' : ' free'}" data-act="sel" data-label="${esc(n.label)}"
          title="${esc(n.label)}${n.src && n.src.length ? ' — ' + esc(n.src.join(', ')) : ''}">${esc(n.label)}${count[n.label] ? `<i>${count[n.label]}</i>` : ''}</button>`).join('')}</div></div>`;
    }).join('') || '<p class="empty">담은 조각이 없어요.</p>';
    $('#labSelInfo').innerHTML = this.sel.size
      ? `고른 조각 <b>${this.sel.size}개</b> <button type="button" class="kbtn" data-act="clear-sel">고르기 취소</button>`
      : `<span class="muted">향료에 안 들어간 조각 ${left}개</span>`;
    document.querySelectorAll('#labTable [data-act="add-to"]').forEach(b => { b.disabled = !this.sel.size; });
  },

  // ② 처방표: 줄 = 향료, 칸 = 시안 A, B, C… (칸마다 도합 100%)
  renderTable(r) {
    const wrap = $('#labTable');
    $('#labMatCount').textContent = r.materials.length ? `향료 ${r.materials.length}개 · 시안 ${r.trials.length}개` : '';
    if (!r.materials.length) {
      wrap.innerHTML = '<p class="empty">①에서 향료를 만들면 여기에 줄이 생겨요.</p>';
      return;
    }
    const tierOf = Object.fromEntries(this.frags(r).map(n => [n.label, n.tier]));
    const pk = tr => (tr.pick ? ' pick' : '');
    const T = r.trials;
    wrap.innerHTML = `<table class="ftable">
      <thead>
        <tr class="r-sub"><th colspan="3" class="lab-k">변경 메모</th>
          ${T.map(tr => `<td class="${pk(tr)}"><input data-trial="${tr.id}" data-f="change" value="${esc(tr.change)}" placeholder="예) B에서 ○○ UP" aria-label="${tr.label} 변경 메모"></td>`).join('')}
          <td class="c-addcol" rowspan="3"><button type="button" class="kbtn" data-act="add-trial" title="빈 시안 추가">＋<br>시안</button></td>
          <td colspan="3" class="blank"></td></tr>
        <tr class="r-sub"><th colspan="3" class="lab-k">LAB 향료명</th>
          ${T.map(tr => `<td class="${pk(tr)}"><input data-trial="${tr.id}" data-f="lab" value="${esc(tr.lab)}" placeholder="예) LAB-001" aria-label="${tr.label} LAB 향료명"></td>`).join('')}
          <td colspan="3" class="blank"></td></tr>
        <tr class="r-head">
          <th class="y c-no">NO</th><th class="y c-code">CODE</th><th class="y c-comp">COMPANY</th>
          ${T.map(tr => `<th class="c-tr${pk(tr)}">
            <button type="button" class="tr-label" data-act="choose" data-trial="${tr.id}" title="확정 시안으로 표시 (엑셀에서 노란 칸)">${tr.pick ? '★' : '☆'} ${esc(tr.label)}</button>
            <span class="tr-acts"><button type="button" data-act="del-trial" data-trial="${tr.id}" title="시안 ${esc(tr.label)} 지우기">×</button></span>
          </th>`).join('')}
          <th class="y c-price">PRICE</th><th class="c-memo">비고</th><th class="c-act"></th>
        </tr>
      </thead>
      <tbody>${r.materials.map((m, i) => `
        <tr>
          <td class="c-no"><input data-mat="${m.id}" data-f="no" value="${esc(m.no)}" placeholder="신규" aria-label="NO"></td>
          <td class="c-code">
            <input data-mat="${m.id}" data-f="name" value="${esc(m.name)}" placeholder="향료 이름 / 코드" aria-label="CODE">
            <div class="mat-frags">${m.frags.map(l => `<span class="lab-chip ${tierOf[l] || ''}">${esc(l)}<button type="button" data-act="unlink" data-mat="${m.id}" data-label="${esc(l)}" title="이 조각 빼기">×</button></span>`).join('')}
              <button type="button" class="add-frag" data-act="add-to" data-mat="${m.id}"${this.sel.size ? '' : ' disabled'} title="①에서 고른 조각을 이 향료에 넣어요">＋ 조각</button></div>
          </td>
          <td class="c-comp"><input data-mat="${m.id}" data-f="company" value="${esc(m.company)}" aria-label="COMPANY"></td>
          ${T.map(tr => `<td class="c-amt${pk(tr)}"><span class="amt"><input type="number" inputmode="decimal" min="0" step="any" data-trial="${tr.id}" data-mat="${m.id}" value="${esc(tr.amt[m.id] ?? '')}" aria-label="${esc(tr.label)} ${esc(m.name)} %"><button type="button" class="fill" data-act="fill" data-trial="${tr.id}" data-mat="${m.id}" title="남은 %를 이 칸에 채우기">↵</button></span></td>`).join('')}
          <td class="c-addcol"></td>
          <td class="c-price"><input type="number" inputmode="numeric" min="0" step="any" data-mat="${m.id}" data-f="price" value="${esc(m.price)}" placeholder="원/kg" aria-label="PRICE"></td>
          <td class="c-memo"><input data-mat="${m.id}" data-f="memo" value="${esc(m.memo)}" placeholder="예) 알러젠 프리" aria-label="비고"></td>
          <td class="c-act">
            <button type="button" class="kbtn icon" data-act="mat-up" data-mat="${m.id}" title="위로"${i ? '' : ' disabled'}>▲</button><button type="button" class="kbtn icon" data-act="mat-down" data-mat="${m.id}" title="아래로"${i < r.materials.length - 1 ? '' : ' disabled'}>▼</button><button type="button" class="kbtn icon" data-act="del-mat" data-mat="${m.id}" title="향료 지우기">×</button>
          </td>
        </tr>`).join('')}
      </tbody>
      <tfoot>
        <tr><th colspan="3" class="lab-k">합계</th>${T.map(tr => `<td class="c-sum${pk(tr)}" data-sum="${tr.id}"></td>`).join('')}<td colspan="4" class="blank"></td></tr>
        <tr><th colspan="3" class="lab-k">원가 <small>(원/kg)</small></th>${T.map(tr => `<td class="c-cost${pk(tr)}" data-cost="${tr.id}"></td>`).join('')}<td colspan="4" class="blank"></td></tr>
        <tr class="r-sub"><th colspan="3" class="lab-k">평가</th>${T.map(tr => `<td class="${pk(tr)}"><textarea data-trial="${tr.id}" data-f="memo" rows="2" placeholder="-> 평가" aria-label="${esc(tr.label)} 평가">${esc(tr.memo)}</textarea></td>`).join('')}<td colspan="4" class="blank"></td></tr>
      </tfoot>
    </table>`;
    T.forEach(tr => this.renderFoot(r, tr));
  },

  renderFoot(r, tr) {
    const td = $(`#labTable [data-sum="${tr.id}"]`);
    if (td) {
      const s = this.sum(r, tr);
      const d = Math.round((100 - s) * 1000) / 1000;
      td.className = `c-sum${tr.pick ? ' pick' : ''} ` + (!s ? 'none' : d === 0 ? 'ok' : d < 0 ? 'over' : 'under');
      td.innerHTML = s ? `<b>${this.fmt(s)}%</b><small>${d === 0 ? '✓ 100%' : d > 0 ? `${this.fmt(d)} 남음` : `${this.fmt(-d)} 넘침`}</small>` : '<small>—</small>';
    }
    const tc = $(`#labTable [data-cost="${tr.id}"]`);
    if (tc) tc.textContent = this.hasPrice(r) && this.sum(r, tr) ? '₩' + this.won(this.cost(r, tr)) : '';
  },

  text(r) {
    const lines = [`[${r.name}]`];
    INFO_FIELDS.forEach(([k, name]) => { const v = k === 'concept' ? r.concept : r.info[k]; if (String(v || '').trim()) lines.push(`${name}: ${v}`); });
    if (r.materials.length) {
      const T = r.trials;
      lines.push('', ['NO', 'CODE', 'COMPANY', ...T.map(t => t.label + (t.pick ? '★' : '')), 'PRICE', '비고', '조각'].join('\t'));
      r.materials.forEach(m => lines.push([m.no, m.name, m.company, ...T.map(t => t.amt[m.id] ?? ''), m.price, m.memo, m.frags.join(', ')].join('\t')));
      lines.push(['', '합계', '', ...T.map(t => this.fmt(this.sum(r, t)))].join('\t'));
      if (this.hasPrice(r)) lines.push(['', '원가', '', ...T.map(t => Math.round(this.cost(r, t)))].join('\t'));
      if (T.some(t => t.memo)) lines.push(['', '평가', '', ...T.map(t => (t.memo || '').replace(/\s+/g, ' '))].join('\t'));
    }
    return lines.join('\n');
  },

  /* 처방표만 인쇄: 입력칸·버튼 없이 글자만 담은 표를 따로 만들어 인쇄한다 */
  print(r) {
    if (!r.materials.length) { toast('먼저 향료를 만들어 주세요'); return; }
    const T = r.trials, M = r.materials;
    const pk = t => (t.pick ? ' class="pick"' : '');
    const info = [['날짜', r.info.date], ['의뢰사/의뢰 제품', r.info.product], ['타겟', r.info.target], ['업무 종류', r.info.kind], ['의뢰인', r.info.client]]
      .filter(([, v]) => String(v || '').trim());
    const hasPrice = this.hasPrice(r);
    const row = (label, cells, cls = '') => `<tr class="${cls}"><th colspan="3" class="k">${label}</th>${cells}<td colspan="2" class="blank"></td></tr>`;
    $('#printArea').innerHTML = `
      <h1>${esc(r.name)}</h1>
      ${info.length ? `<p class="p-info">${info.map(([k, v]) => `<span><b>${k}</b> ${esc(v)}</span>`).join('')}</p>` : ''}
      ${r.concept.trim() ? `<p class="p-desc"><b>DESCRIPTION</b> ${esc(r.concept)}</p>` : ''}
      <table>
        <thead>
          ${T.some(t => t.change) ? row('변경 메모', T.map(t => `<td${pk(t)}>${esc(t.change)}</td>`).join(''), 'sub') : ''}
          ${T.some(t => t.lab) ? row('LAB 향료명', T.map(t => `<td${pk(t)}>${esc(t.lab)}</td>`).join(''), 'sub') : ''}
          <tr class="head"><th class="y">NO</th><th class="y">CODE</th><th class="y">COMPANY</th>${T.map(t => `<th${pk(t)}>${esc(t.label)}${t.pick ? ' ★' : ''}</th>`).join('')}<th class="y">PRICE</th><th>비고</th></tr>
        </thead>
        <tbody>${M.map(m => `
          <tr><td>${esc(m.no)}</td><td class="code">${esc(m.name)}</td><td>${esc(m.company)}</td>
            ${T.map(t => `<td class="num${t.pick ? ' pick' : ''}">${esc(t.amt[m.id] ?? '')}</td>`).join('')}
            <td class="num">${m.price !== '' ? '₩' + this.won(this.num(m.price)) : ''}</td><td class="memo">${esc(m.memo)}</td></tr>`).join('')}
        </tbody>
        <tfoot>
          ${row('합계', T.map(t => `<td class="num${t.pick ? ' pick' : ''}">${this.sum(r, t) ? this.fmt(this.sum(r, t)) : ''}</td>`).join(''))}
          ${hasPrice ? row('원가 (원/kg)', T.map(t => `<td class="num${t.pick ? ' pick' : ''}">${this.sum(r, t) ? '₩' + this.won(this.cost(r, t)) : ''}</td>`).join('')) : ''}
          ${T.some(t => t.memo) ? row('평가', T.map(t => `<td class="memo${t.pick ? ' pick' : ''}">${t.memo ? '-> ' + esc(t.memo) : ''}</td>`).join('')) : ''}
        </tfoot>
      </table>`;
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  },

  copy(r) {
    const txt = this.text(r);
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject())
      .then(() => toast('실험노트를 복사했어요 (표는 엑셀에 붙여 넣을 수 있어요)'))
      .catch(() => { prompt('아래 글을 복사해 주세요', txt); });
  },

  /* 엑셀: 사용자의 실험노트 시트와 같은 모양 (맑은 고딕 11pt, A1:B9 머리, NO·CODE·COMPANY·A~I·PRICE, 확정 시안 노란 칸) */
  async exportXlsx(r) {
    let Excel;
    try { Excel = await ref.loadExcel(); } catch (e) { toast(e.message); return; }
    const sheetName = (r.info.product || r.name || '실험노트').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || '실험노트';
    const wb = new Excel.Workbook();
    const ws = wb.addWorksheet(sheetName);
    const FONT = { name: '맑은 고딕', size: 11 };
    const YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
    const put = (row, col, v, o = {}) => {
      const c = ws.getCell(row, col);
      c.value = v;
      c.font = { ...FONT, bold: !!o.bold };
      if (o.fill) c.fill = YELLOW;
      if (o.fmt) c.numFmt = o.fmt;
      if (o.wrap) c.alignment = { wrapText: true, vertical: 'top' };
      return c;
    };
    // 머리
    INFO_FIELDS.forEach(([k, name], i) => {
      put(i + 1, 1, name, { bold: true });
      const v = k === 'concept' ? r.concept : r.info[k];
      if (k === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(v || '')) {
        const [y, mo, d] = v.split('-').map(Number);
        put(i + 1, 2, new Date(Date.UTC(y, mo - 1, d)), { fmt: 'mm-dd-yy' });
      } else if (String(v || '').trim()) put(i + 1, 2, v);
    });
    // 처방 블록
    const T = r.trials, M = r.materials;
    const nT = Math.max(9, T.length);
    const C0 = 4, priceCol = C0 + nT, memoCol = priceCol + 1, fragCol = memoCol + 1;
    let row = 11;
    put(row, 1, `1. ${r.name}`);
    row++;
    if (T.some(t => t.change)) { T.forEach((t, j) => { if (t.change) put(row, C0 + j, t.change); }); row++; }
    const head = row + 2, first = head + 1, last = head + M.length;
    if (this.hasPrice(r) && M.length) {
      put(row, 3, '원가');
      T.forEach((t, j) => {
        const L = ws.getColumn(C0 + j).letter, P = ws.getColumn(priceCol).letter;
        put(row, C0 + j, { formula: `SUMPRODUCT(${L}${first}:${L}${last},${P}${first}:${P}${last})/100`, result: Math.round(this.cost(r, t)) }, { fmt: '"₩"#,##0' });
      });
    }
    row++;
    put(row, 1, 'LAB 향료명', { bold: true });
    T.forEach((t, j) => { if (t.lab) put(row, C0 + j, t.lab, { fill: t.pick }); });
    row++;
    put(row, 1, 'NO', { bold: true, fill: true });
    put(row, 2, 'CODE', { bold: true, fill: true });
    put(row, 3, 'COMPANY', { bold: true, fill: true });
    for (let j = 0; j < nT; j++) put(row, C0 + j, T[j] ? T[j].label : this.letter(j), { bold: true, fill: !!(T[j] && T[j].pick) });
    put(row, priceCol, 'PRICE', { bold: true, fill: true });
    if (M.some(m => m.frags.length)) put(row, fragCol, '조각(숨비)', { bold: true });
    M.forEach((m, i) => {
      const rr = first + i;
      if (m.no) put(rr, 1, /^\d+$/.test(m.no) ? Number(m.no) : m.no);
      if (m.name) put(rr, 2, m.name);
      if (m.company) put(rr, 3, m.company);
      T.forEach((t, j) => {
        const v = t.amt[m.id];
        const has = v !== undefined && v !== '';
        if (has || t.pick) put(rr, C0 + j, has ? this.num(v) : null, { fill: t.pick });
      });
      if (m.price !== '' && m.price != null) put(rr, priceCol, this.num(m.price), { fmt: '"₩"#,##0_);[Red]\\("₩"#,##0\\)' });
      if (m.memo) put(rr, memoCol, m.memo);
      if (m.frags.length) put(rr, fragCol, m.frags.join(', '));
    });
    T.forEach((t, j) => { if (t.memo) put(last + 1, C0 + j, '-> ' + t.memo.trim()); });
    // 열 너비(원본과 같게)
    ws.getColumn(1).width = 15.5;
    ws.getColumn(2).width = 31.75;
    ws.getColumn(3).width = 13.25;
    for (let j = 0; j < nT; j++) ws.getColumn(C0 + j).width = 8.75;
    ws.getColumn(priceCol).width = 9.75;
    ws.getColumn(memoCol).width = 21.125;
    ws.getColumn(fragCol).width = 24;

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `실험노트_${sheetName}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

/* ───────── 랜딩 ───────── */
const home = {
  init() {
    $('#savedList').addEventListener('click', e => {
      const b = e.target.closest('.saved-item');
      if (!b) return;
      location.hash = '#note=' + b.dataset.id;
    });
  },
  render() {
    const list = store.data.recipes;
    $('#savedCount').textContent = list.length ? `${list.length}개` : '';
    $('#savedList').innerHTML = list.length
      ? list.map(r => {
        const notes = TIERS.flatMap(t => r.tiers[t].map(n => n.label));
        const info = r.materials.length ? `향료 ${r.materials.length}개 · 시안 ${r.trials.map(t => t.label + (t.pick ? '★' : '')).join(', ')}` : '';
        return `<button type="button" class="saved-item" data-id="${esc(r.id)}"><b>${r.mode === 'free' ? '🫧' : '🧭'} ${esc(r.name)}</b><small>${esc(notes.slice(0, 6).join(' · '))}${notes.length > 6 ? ' …' : ''}</small>${info ? `<small class="saved-lab">🧪 ${esc(info)}</small>` : ''}</button>`;
      }).join('')
      : '<p class="saved-empty">아직 실험노트가 없어요. 첫 물질을 떠나 볼까요?</p>';
  },
};

/* ───────── 화면 전환 ───────── */
function route() {
  const raw = location.hash.replace('#', '') || 'home';
  const [h, arg] = raw.split('=');
  const page = ['home', 'free', 'ref', 'dive', 'note'].includes(h) ? h : 'home';
  if (page !== 'dive') Sea.unmount();
  document.querySelectorAll('.page').forEach(p => { p.hidden = p.id !== 'page-' + page; });
  window.scrollTo(0, 0);
  if (page === 'home') { home.render(); Sea.hero($('#heroSea')); }
  if (page === 'free') free.render();
  if (page === 'ref') ref.render();
  if (page === 'dive') dive.show();
  if (page === 'note') lab.show(decodeURIComponent(arg || ''));
}

store.load();
free.init();
ref.init();
dive.init();
home.init();
lab.init();
window.addEventListener('hashchange', route);
if (document.fonts) document.fonts.load('12px "Galmuri11"').finally(route); else route();
