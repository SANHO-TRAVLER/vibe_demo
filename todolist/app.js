'use strict';

// ---------- storage ----------
const storage = (() => {
  const QUESTS_KEY = 'todayTodo.v1.todos';
  let available = true;
  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

  // 이전 버전 데이터 보정: type 없으면 단기, 단기인데 난이도 없으면 풀뽑기,
  // 마감(due)과 일자별 기록(schedule)이 없으면 빈 값
  function normalize(q) {
    const type = q.type === 'story' ? 'story' : 'daily';
    const info = {};
    journal.FIELDS.forEach((f) => { info[f.id] = typeof q[f.id] === 'string' ? q[f.id] : ''; });
    return {
      ...q,
      ...info,
      category: journal.CATEGORIES.some((c) => c.id === q.category) ? q.category : '',
      type,
      difficulty: type === 'daily' ? (q.difficulty === 'hunt' ? 'hunt' : 'weed') : undefined,
      due: type === 'daily' && typeof q.due === 'string' ? q.due : null,
      steps: Array.isArray(q.steps) ? q.steps : [],
      schedule: Array.isArray(q.schedule)
        ? q.schedule.map((e) => ({
          ...e,
          steps: Array.isArray(e.steps) ? e.steps : [],
          memo: typeof e.memo === 'string' ? e.memo : '',
        }))
        : [],
      // ⏳ 대기: 요청하고 회신을 기다리는 일 (업무일지에는 안 들어간다)
      waits: Array.isArray(q.waits)
        ? q.waits.map((w) => ({
          id: String(w.id),
          text: typeof w.text === 'string' ? w.text : '',
          place: typeof w.place === 'string' ? w.place : '',
          waiter: typeof w.waiter === 'string' ? w.waiter : '',
          memo: typeof w.memo === 'string' ? w.memo : '',
          requestedAt: isDay(w.requestedAt) ? w.requestedAt : (q.createdAt ? dateUtil.dayOf(q.createdAt) : dateUtil.key()),
          expectedAt: isDay(w.expectedAt) ? w.expectedAt : '',
          receivedAt: isDay(w.receivedAt) ? w.receivedAt : null,
          steps: Array.isArray(w.steps) ? w.steps : [],
          // 🔔 리마인드 기록: 언제 다시 물어봤고, 새 예상일은 언제인지
          reminders: Array.isArray(w.reminders)
            ? w.reminders.filter((r) => r && isDay(r.date)).map((r) => ({
              id: String(r.id),
              date: r.date,
              expectedAt: isDay(r.expectedAt) ? r.expectedAt : '',
              note: typeof r.note === 'string' ? r.note : '',
            }))
            : [],
        }))
        : [],
      // 🧪 안정도 시험: 시작일로부터 정해진 날짜마다 확인
      stabs: Array.isArray(q.stabs)
        ? q.stabs.filter((t) => t && isDay(t.startAt)).map((t) => ({
          id: String(t.id),
          text: typeof t.text === 'string' && t.text.trim() ? t.text : '안정도 시험',
          startAt: t.startAt,
          memo: typeof t.memo === 'string' ? t.memo : '',
          checks: Array.isArray(t.checks)
            ? t.checks.filter((c) => c && isDay(c.date)).map((c) => ({
              id: String(c.id),
              label: typeof c.label === 'string' ? c.label : '',
              date: c.date,
              days: Number.isFinite(c.days) ? c.days : null,
              months: Number.isFinite(c.months) ? c.months : null,
              custom: !!c.custom,
              done: !!c.done,
              doneAt: isDay(c.doneAt) ? c.doneAt : null,
              note: typeof c.note === 'string' ? c.note : '',
            }))
            : [],
        }))
        : [],
    };
  }

  function load() {
    let raw;
    try {
      raw = localStorage.getItem(QUESTS_KEY);
    } catch {
      available = false;
      return [];
    }
    if (!raw) return [];
    try {
      const quests = JSON.parse(raw);
      if (!Array.isArray(quests)) throw new Error('not an array');
      return quests.map(normalize);
    } catch {
      // 손상된 데이터는 백업해 두고 빈 목록으로 시작
      try { localStorage.setItem(QUESTS_KEY + '.corrupt', raw); } catch {}
      return [];
    }
  }

  // 저장할 때마다 불리는 함수들 (DB 모드에서는 sync 가 여기에 붙어 바뀐 것을 서버로 보낸다)
  const hooks = [];

  function save(quests) {
    hooks.forEach((fn) => fn(quests));
    if (!available) return;
    try {
      localStorage.setItem(QUESTS_KEY, JSON.stringify(quests));
    } catch {
      available = false;
    }
  }

  // 브라우저에만 있던 데이터를 따로 떼어 보관 (DB 로 옮기지 않기로 했을 때)
  function backup(quests, suffix) {
    try { localStorage.setItem(`${QUESTS_KEY}.${suffix}`, JSON.stringify(quests)); } catch {}
  }

  return {
    load, save, backup, normalize,
    onSave: (fn) => hooks.push(fn),
    isAvailable: () => available,
    KEY: QUESTS_KEY,
  };
})();

// ---------- journal ----------
// 업무 일지 양식의 항목. 퀘스트 내용(text)은 일지의 '세부사항' 칸이 된다.
const journal = {
  // minRows: 엑셀로 뽑을 때 구분마다 최소로 그려 둘 줄 수 (원래 양식과 같은 모양)
  CATEGORIES: [
    { id: 'fragrance-client', label: '향료개발 (고객사 대응)', minRows: 14 },
    { id: 'fragrance-tech', label: '향료개발 (기술 개발)', minRows: 3 },
    { id: 'documents', label: '자료대응', minRows: 5 },
    { id: 'copy-review', label: '문안 검수', minRows: 2 },
    { id: 'issue', label: '이슈 대응', minRows: 4 },
    { id: 'sales', label: '영업 지원', minRows: 4 },
    { id: 'research', label: '연구 지원', minRows: 6 },
  ],
  FIELDS: [
    { id: 'company', label: '업체명' },
    { id: 'product', label: '제품명' },
    { id: 'researcher', label: '담당 연구원' },
    { id: 'bm', label: '담당 BM/영업' },
    { id: 'qa', label: '품질보증 담당자' },
    { id: 'note', label: '비고' },
  ],
  categoryLabel(id) {
    return journal.CATEGORIES.find((c) => c.id === id)?.label ?? '';
  },
};

// ---------- dateUtil ----------
const dateUtil = {
  formatToday(date = new Date()) {
    const day = date.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' });
    const weekday = date.toLocaleDateString('ko-KR', { weekday: 'short' });
    return `${day} (${weekday})`;
  },
  // 두 날짜('YYYY-MM-DD') 사이의 날 수
  daysBetween(from, to) {
    return Math.round((dateUtil.fromKey(to) - dateUtil.fromKey(from)) / 86400000);
  },
  // 그 날짜의 시각 기록: 오늘이면 지금, 다른 날이면 그날의 '지금 시각'
  stamp(day = dateUtil.key()) {
    const now = new Date();
    if (day === dateUtil.key(now)) return now.toISOString();
    const d = dateUtil.fromKey(day);
    d.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
    return d.toISOString();
  },
  // ISO 시각 → 그 시각의 로컬 날짜
  dayOf(iso) {
    return dateUtil.key(new Date(iso));
  },
  // 'YYYY-MM-DD' + n일 / n달 (달 끝을 넘으면 그 달 마지막 날)
  addDays(key, n) {
    const d = dateUtil.fromKey(key);
    d.setDate(d.getDate() + n);
    return dateUtil.key(d);
  },
  addMonths(key, n) {
    const d = dateUtil.fromKey(key);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return dateUtil.key(d);
  },
  shortKey(key) {
    const [, m, d] = key.split('-').map(Number);
    return `${m}/${d}`;
  },
  // 로컬 날짜 'YYYY-MM-DD' (toISOString은 UTC라 자정 근처에 하루 밀린다)
  key(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  },
  fromKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  },
  formatKey(key) {
    const date = dateUtil.fromKey(key);
    const weekday = date.toLocaleDateString('ko-KR', { weekday: 'short' });
    return `${date.getMonth() + 1}월 ${date.getDate()}일 (${weekday})`;
  },
  // 마감 표시: due는 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:MM'
  dueLabel(due, now = new Date()) {
    const [day, time] = due.split('T');
    const diff = Math.round((dateUtil.fromKey(day) - dateUtil.fromKey(dateUtil.key(now))) / 86400000);
    const end = time ? new Date(`${day}T${time}`) : new Date(dateUtil.fromKey(day).getTime() + 86400000);
    const overdue = now >= end;
    let text;
    if (overdue) text = '마감 지남';
    else if (diff === 0) text = time ? `오늘 ${time}까지` : '오늘까지';
    else if (diff === 1) text = time ? `내일 ${time}` : '내일까지';
    else text = `D-${diff}`;
    return { text, overdue, title: `마감 ${dateUtil.formatKey(day)}${time ? ' ' + time : ''}` };
  },
};

// ---------- daybook ----------
// 하루 단위 보드 규칙.
// 어떤 날의 보드 = 그날까지 수주했고, 아직 안 끝냈거나 그날 이후에 끝낸 퀘스트.
// 그래서 오늘 못 끝낸 일만 내일로 넘어가고, 끝낸 일은 끝낸 날짜에서 다시 볼 수 있다.
const daybook = {
  on(q, day) {
    if (dateUtil.dayOf(q.createdAt) > day) return false;
    if (!q.completed) return true;
    return dateUtil.dayOf(q.completedAt || q.createdAt) >= day;
  },
  // 그날 기준으로 본 모습: 그 뒤에 끝낸 퀘스트는 그날엔 아직 진행 중
  asOf(q, day) {
    return q.completed && dateUtil.dayOf(q.completedAt || q.createdAt) > day ? { ...q, completed: false } : q;
  },
  quests(all, day) {
    return all.filter((q) => daybook.on(q, day)).map((q) => daybook.asOf(q, day));
  },
};

// ---------- pixel ----------
// 문자 지도로 도트 그림(SVG)을 만든다. '.'은 투명.
const pixel = (() => {
  const COLORS = {
    // 공용
    k: '#5b4636', e: '#2b2420', w: '#ffffff', p: '#ffb3c1',
    // 아이콘
    G: '#3f9b4f', g: '#8fd48a', b: '#9a6a44',
    R: '#e2667a', r: '#ffb3c1', y: '#ffd35c', Y: '#e8a93a',
    // 캐릭터
    v: '#8db8e3', u: '#fbf1c6', a: '#aab2bd', A: '#dde2e8', h: '#fbf0cf', o: '#c99478',
    O: '#8f5a40', c: '#a8673f', C: '#d39a6a', m: '#ecd2a2', q: '#f29aaa', P: '#fde6df',
    Q: '#f7b8c0', s: '#d3e7f8', S: '#93c0e8', l: '#f6e7c9', K: '#c9b08e', L: '#9a7b55',
    // 곰돌이 포셰트 털색 (달력에서 퀘스트 색으로 바꿔 칠함)
    F: '#f7a8c0',
    // 크리스마스 (트리 초록·그늘·반짝임, 오너먼트 빨강·파랑)
    T: '#2f7d4a', U: '#1f5c36', V: '#4fa865', D: '#d23b44', B: '#5b8fd0',
    // 오브제
    W: '#d9a66b', X: '#b98450',
  };

  const ART = {
    sprout: [
      '.........',
      '.GG...GG.',
      'GggG.GggG',
      '.GggGggG.',
      '..GG.GG..',
      '....G....',
      '....G....',
      '..bbbbb..',
      '.bbbbbbb.',
    ],
    sword: [
      '......kkk',
      '.....kwak',
      '....kwak.',
      '...kwak..',
      'k.kwak...',
      '.kkak....',
      '..Yk.....',
      '.YkY.....',
      'Yk.......',
    ],
    flag: [
      '.k.......',
      '.kRRRRR..',
      '.kRrrrRR.',
      '.kRrrRR..',
      '.kRR.....',
      '.k.......',
      '.k.......',
      '.k.......',
      'kkk......',
    ],
    star: [
      '....Y....',
      '...YyY...',
      'YYYYyYYYY',
      '.YyyyyyY.',
      '..YyyyY..',
      '..YyYyY..',
      '.YyY.YyY.',
      '.YY...YY.',
    ],
    chiikawa: [
      '........................',
      '........................',
      '....kk....kkkk....kk....',
      '...kwwkkkkwwwwkkkkwwk...',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '...kwwwwwwwwwwwwwwwwk...',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '.kwwwwwwwwwwwwwwwwwwwwk.',
      '.kwwwwweewwwwwweewwwwwk.',
      '.kwwwwweewwwwwweewwwwwk.',
      '.kwpppwwwwkRRkwwwwpppwk.',
      '..kwwwwwwwkRRkwwwwwwwk..',
      '..kwwwwwwwwkkwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '...kkkwwwwwwwwwwwwkkk...',
      '....kwwwwwwwwwwwwwwk....',
      '....kwwwwwwwwwwwwwwk....',
      '.....kwwwwwwwwwwwwk.....',
      '......kwwwwwwwwwwk......',
      '.......kkkkkkkkkk.......',
      '........................',
    ],
    hachiware: [
      '........................',
      '....kkkkkk....kkkkkk....',
      '...kvvvvvvkkkkvvvvvvk...',
      '..kvvvvvvvvwwvvvvvvvvk..',
      '..kvvvvvvvvwwvvvvvvvvk..',
      '..kvvvvvvvvwwvvvvvvvvk..',
      '...kvvvvvvvwwvvvvvvvk...',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '.kwwwwwewwwwwwwewwwwwwk.',
      '.kwwwwweewwwwwweewwwwwk.',
      '.kwwwwwwwwwwwwwwwwwwwwk.',
      '.kwpppwwwwkwwkwwwwpppwk.',
      '..kwwwwwwwwkkwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '...kkkwwwwwwwwwwwwkkk...',
      '....kwwwwwwwwwwwwwwkkkk.',
      '....kwwwwwwwwwwwwwwvvvvk',
      '.....kwwwwwwwwwwwwkkvvvk',
      '......kwwwwwwwwwwk..kkk.',
      '.......kkkkkkkkkk.......',
      '........................',
    ],
    usagi: [
      '.......kuk....kuk.......',
      '.......kuuk..kuuk.......',
      '......kuuuk..kuuuk......',
      '......kuuuk..kuuuk......',
      '......kuuuk..kuuuk......',
      '......kuuuk..kuuuk......',
      '......kuuukkkkuuuk......',
      '......kuuuuuuuuuuk......',
      '.....kkuuuuuuuuuukk.....',
      '....kuuuuuuuuuuuuuuk....',
      '....kuuuuuuuuuuuuuuk....',
      '...kuuuueuuuuuueuuuuk...',
      '...kuuuueuuuuuueuuuuk...',
      '...kupppuuuuuuuupppuk...',
      '...kuuuuuuukkuuuuuuuk...',
      '....kuuuuuuuuuuuuuuk....',
      '.....kuuuuuuuuuuuuk.....',
      '....kuuuuuuuuuuuuuuk....',
      '.....kuuuuuuuuuuuuk.....',
      '......kuuuuuuuuuuk......',
      '......kuuuuuuuuuuk......',
      '.......kuuuuuuuuk.......',
      '........kkkkkkkk........',
      '........................',
    ],
    armor: [
      '........................',
      '.........kkkkkk.........',
      '.......kkaaAAaakk.......',
      '......kaaaaAAaaaak......',
      '.....kaAAaaAAaaaaak.....',
      '.....kaAAaaAAaaaaak.....',
      '.....kaaaaaaaaaaaak.....',
      '....kaakkkkkkkkkkaak....',
      '.....kakkkkkkkkkkak.....',
      '.....kaaakakakakaak.....',
      '.....kaaaaaaaaaaaak.....',
      '.....kkaaaaaaaaaakk.....',
      '....kakkkaaaaaakkkak....',
      '...kaakkkkkkkkkkkkaak...',
      '...kaaaaaaaaaaaaaaaak...',
      '...kaaaaaaaaaaaaaaaak...',
      '...kaaaaaaaaaaaaaaaak...',
      '....kaaaaaaaaaaaaaak....',
      '.....kaabbbbbbbbaak.....',
      '......kaaaaaaaaaak......',
      '.......kaaaaaaaak.......',
      '.......kaaakkaaak.......',
      '.......kaaakkaaak.......',
      '........kkk..kkk........',
    ],
    shisa: [
      '........................',
      '.....kk..........kk.....',
      '....khhk...kk...khhk....',
      '...khohhkkkhhkkkhhohk...',
      '..kkhhohhhhhhhhhhohhkk..',
      '.kookhhhhhhhhhhhhhhkook.',
      'koooohohohhhhhhohohooook',
      'kooohhhohhhhhhhhohhhoook',
      'koOohhhhhhhhhhhhhhhhoOok',
      'koohhhhewhhhhhhewhhhhook',
      'koohhhheehhhhhheehhhhook',
      'koOhppphhhkRRkhhhppphOok',
      'koohhhhhhhkRRkhhhhhhhook',
      'kooohhhhhhhkkhhhhhhhoook',
      'kooohhhhhhhhhhhhhhhhoook',
      '.kkhhhhhhhhhhhhhhhhhhkk.',
      '..kRRRRRRRhhhhRRRRRRRk..',
      '...kkkRwRRhhhhRRRwkkk...',
      '....kRRRRRhhhhRRRRRk....',
      '....kRRRwRhhhhRRwRRk....',
      '.....kRRRRhhhhRRRRk.....',
      '......khhhhhhhhhhk......',
      '.......kkkkookkkk.......',
      '...........kk...........',
    ],
    kurimanju: [
      '........................',
      '........................',
      '........................',
      '........kkkkkkkk........',
      '.......kcCCccccck.......',
      '......kcCcccccccck......',
      '....kkmccccccccccmkk....',
      '...kmmmmccccccccmmmmk...',
      '..kmmmmmmmccccmmmmmmmk..',
      '.kmmmmmmmmmmmmmmmmmmmmk.',
      '.kmmmmmmmmmmmmmmmmmmmmk.',
      '.kmmmmmeemmmmmmeemmmmmk.',
      '.kmmmmmeemmmmmmeemmmmmk.',
      '.kmmpppmmmmmmmmmmpppmmk.',
      '.kmmmmmmmmmkkmmmmmmmmmk.',
      '.kmmmmmmmmmmmmmmmmmmmmk.',
      '..kmmmmmmmmmmmmmmmmmmk..',
      '...kmmmmmmmmmmmmmmmmk...',
      '....kkmmmmmmmmmmmmkk....',
      '......kmmmmmmmmmmk......',
      '......kmmmkkkkmmmk......',
      '......kmmmk..kmmmk......',
      '.......kkk....kkk.......',
      '........................',
    ],
    momonga: [
      '...............kskkk....',
      '..............ksssssk...',
      '....kkkk....kksssssskk..',
      '...kwwwwk..ksswwwwssssk.',
      '..kwwSwwkkkssswSwwwSsssk',
      '..kwwSwwwwwwwwwSwwwssskk',
      '...kwwwwwwwwwwwwwwSsSsss',
      '...kwwwwwwwwwwwwwwsSssss',
      '..kwwwwwwwwwwwwwwwwssSss',
      '..kwwwwwwwwwwwwwwwwSsssk',
      '.kwwwkkkwwwwwkkkwwwwssss',
      '.kwwweewwwwwweewwwwwSSss',
      '.kkkwwwwwwwwwwwwwwkksssk',
      '.kwwppwwwkwkwwppwwwwkSsk',
      '..wwwwwwwwkwwwwwwwwwssss',
      '...kwwwwwwwwwwwwwwSsssss',
      '....kwwwwwwwwwwwwsssSskk',
      '.....kwwwwwwwwwwssSsssk.',
      '....kwwwwwwwwwwwwSssssk.',
      '....kwwwwwwwwwwwwssskk..',
      '.....kwwwwwwwwwwssssk...',
      '.....kwwwwwwwwwsskkk....',
      '......kkkkkkkkkkk.......',
      '........................',
    ],
    kani: [
      '.....k.k........k.k.....',
      '....kqkqk......kqkqk....',
      '...kqqkqqk....kqqkqqk...',
      '...kqqqqqk....kqqqqqk...',
      '...kqqqqqkkkkkkqqqqqk...',
      '....kqqqQQQQQQQQqqqk....',
      '.....kQQQQQQQQQQQQk.....',
      '....kQQQQQQQQQQQQQQk....',
      '...kPPPPPPPPPPPPPPPPk...',
      '..kPPPPPPPPPPPPPPPPPPk..',
      '..kPPPPPPPPPPPPPPPPPPk..',
      '..kPPPPPewPPPPewPPPPPk..',
      '.kPPPPPPeePPPPeePPPPPPk.',
      '.kPPPPPPPPPPPPPPPPPPPPk.',
      '..kPPpppPPkPPkPPpppPPk..',
      '..kPPPPPPPPkkPPPPPkPPk..',
      '..kkPPPPPPPPPPPPPPPkPk..',
      '.kggPPPPPPPPPPPPPPPPk...',
      'kgggkPPPPPPPPPPPPPPk....',
      'kgggkkPPPPPPPPPPPPk.....',
      '.kggk.kPPPPPPPPPPk......',
      '..kk...kPPPPPPPPk.......',
      '........kkkkkkkk........',
      '........................',
    ],
    rakko: [
      '........................',
      '........................',
      '........KkKkKkKk........',
      '......kKllllllllkK......',
      '.....kllllllllllllK.....',
      '....kllllllllllllllK....',
      '...kllllllllllllllllK...',
      '..kllllllllllllllllllK..',
      '..Klellllllllllllllllk..',
      '..keeelllllllllllllllK..',
      '.kllelllllllllllllllllK.',
      '.Klllllleelllleellllllk.',
      '.klllpplllllllllppllllK.',
      '.Kllllllllkllkllllllllk.',
      '..Kkkkkkkkkkkkkkkkkkkk..',
      '..kwwwwwwwwwwwwwwwwwwk..',
      '..Kwwwwwwwwwwwwwwwwwwkk.',
      '...Kkkkkkkeeeekkkkkkkkwk',
      '....Klllllleellllllwwwwk',
      '.....Kllllllllllllkkkwk.',
      '......KkllllllllKk...k..',
      '........kKkKkKkK........',
      '........................',
      '........................',
    ],
    weeds2: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '............k...........',
      '...........kGk..........',
      '......k..k.kgk....k.....',
      '.....kgkkgkkgk.k.kgk....',
      '....kkGk.kkkGkkGkkGk....',
      '...kgkgkkkgkgkkggkgkk...',
      '...kkkgkggkkgkggkkgkgk..',
      '..kGgkGkkGgkGgkGgkGkkGk.',
      '.kkgkkgkGgkkgkGgkGgkGgk.',
      'kGkgGkgGkgGkgGkgGkgGkgkk',
      '.kkGkgGkgGkgGkgGkgGkgGkg',
      '.kGgkGgkGgkGgkGgkGgkGgkk',
      '..kgGkgGkgGkgGkgGkgGkgGk',
      '.kgGkgGkgGkgGkgGkgGkgGk.',
      '.kkggkggkggkggkggkggkggk',
      'kbbbbbbbbbbbbbbbbbbbbbbk',
      'kbbbbbbbbbbbbbbbbbbbbbbk',
      '.kkkkkkkkkkkkkkkkkkkkkk.',
      '........................',
    ],
    weeds1: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '..............k.........',
      '....k........kGk........',
      '...kGk...k...kgk...k....',
      '...kgk..kGk..kgk..kgk...',
      '..kggk..kgk.kgGk..kgk...',
      '...kGgk.kgk..kggk.kGk...',
      '..kGgk.kgGk.kggk.kGgk...',
      '.kkkgGkkkggkkkGgkkkgGkk.',
      'kbbbbbbbbbbbbbbbbbbbbbbk',
      'kbbbbbbbbbbbbbbbbbbbbbbk',
      '.kkkkkkkkkkkkkkkkkkkkkk.',
      '........................',
    ],
    weeds0: [
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
      '..................k.k...',
      '.................kGkgk..',
      '.....kkkkkkkkkkkk.kgk...',
      '....kggGggGggGggGkkGk...',
      '...kggGggGggGggGggGgk...',
      '.kkkkkggGggGggGggGkgkkk.',
      'kbbbbbbbbbbbbbbbbbbbbbbk',
      'kbbbbbbbbbbbbbbbbbbbbbbk',
      '.kkkkkkkkkkkkkkkkkkkkkk.',
      '........................',
    ],
    board0: [
      '........................',
      '........................',
      '..kkkkkkkkkkkkkkkkkkkk..',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWXXXXXXXXXXXXXXXXXXWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWXXXXXXXXXXXXXXXXXXWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '..kkkbbkkkkkkkkkkbbkkk..',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '.....kk..........kk.....',
    ],
    board1: [
      '........................',
      '........................',
      '..kkkkkkkkkkkkkkkkkkkk..',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWwRwwWWWWWWWWWWWWWWk.',
      '.kWXwwwwXXXXXXXXXXXXXWk.',
      '.kWWwKKwWWWWWWWWWWWWWWk.',
      '.kWWwwwwWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWXXXXXXXXXXXXXXXXXXWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '..kkkbbkkkkkkkkkkbbkkk..',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '.....kk..........kk.....',
    ],
    board2: [
      '........................',
      '........................',
      '..kkkkkkkkkkkkkkkkkkkk..',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWwRwwWWwRwwWWWWWWWWk.',
      '.kWXwwwwXXwwwwXXXXXXXWk.',
      '.kWWwKKwWWwKKwWWWWWWWWk.',
      '.kWWwwwwWWwwwwWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWXXXXXXXXXXXXXXXXXXWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '..kkkbbkkkkkkkkkkbbkkk..',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '.....kk..........kk.....',
    ],
    board3: [
      '........................',
      '........................',
      '..kkkkkkkkkkkkkkkkkkkk..',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWwRwwWWwRwwWWwRwwWWk.',
      '.kWXwwwwXXwwwwXXwwwwXWk.',
      '.kWWwKKwWWwKKwWWwKKwWWk.',
      '.kWWwwwwWWwwwwWWwwwwWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWXXXXXXXXXXXXXXXXXXWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '..kkkbbkkkkkkkkkkbbkkk..',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '.....kk..........kk.....',
    ],
    board4: [
      '........................',
      '........................',
      '..kkkkkkkkkkkkkkkkkkkk..',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWWwRwwWWwRwwWWwRwwWWk.',
      '.kWXwwwwXXwwwwXXwwwwXWk.',
      '.kWWwKKwWWwKKwWWwKKwWWk.',
      '.kWWwwwwWWwwwwWWwwwwWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '.kWXXXXwRwwXXXXXXXXXXWk.',
      '.kWWWWWwwwwWWWWWWWWWWWk.',
      '.kWWWWWwKKwWWWWWWWWWWWk.',
      '.kWWWWWwwwwWWWWWWWWWWWk.',
      '.kWWWWWWWWWWWWWWWWWWWWk.',
      '..kkkbbkkkkkkkkkkbbkkk..',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '....kbbk........kbbk....',
      '.....kk..........kk.....',
    ],
    beer: [
      '........................',
      '........................',
      '........................',
      '........................',
      '......kkkkkkkkk.........',
      '.....kwwwwwwwwwk........',
      '....kwwwwwwwwwwwk.......',
      '...kwwwwwwwwwwwwwk......',
      '....kwwwwwwwwwwwk.......',
      '....kwAwAwAwAwAwkkkk....',
      '....kyyyyyyyyYYYAAAAk...',
      '....kyuyyyyyyYYYA..Ak...',
      '....kyuyyywyyYYYA..Ak...',
      '....kyuwyyyyyYYYA..Ak...',
      '....kyuyyyyyyYYYA..Ak...',
      '....kyuyyyyywYYYA..Ak...',
      '....kyuywyyyyYYYA..Ak...',
      '....kyuyyyyyyYYYA..Ak...',
      '....kyuyyyywyYYYAAAAk...',
      '....kyuyyyyyyYYYkkkk....',
      '....kyyyywyyyYYYk.......',
      '....kyyyyyyyyYYYk.......',
      '.....kkkkkkkkkkk........',
      '........................',
    ],
    ramen: [
      '........................',
      '........................',
      '........................',
      '...........s............',
      '............s...........',
      '.......s...s.........k..',
      '......s.....s....s..kbk.',
      '.......s...s....s..kbkbk',
      '......s...........kbkbk.',
      '.................kbkbk..',
      '......kkkkkkkkkkkbkbk...',
      '...kkkuuuuuyyyuGGubkk...',
      '..kuuuppwuuyYyuGGbuuuk..',
      '.kuuuuwwwuuuuuuGGuuuuuk.',
      '.kRuuuuuuuuuuuuuuuuuuRk.',
      '.kRRRRuuuuuuuuuuuuRRRRk.',
      '.kRwwRwwwRwwwRwwwRwwwRk.',
      '..kRRRRRRRRRRRRRRRRRRk..',
      '...kRRRRRRRRRRRRRRRRk...',
      '....kRRRRRRRRRRRRRRk....',
      '.....kkRRRRRRRRRRkk.....',
      '.......kRRRRRRRRk.......',
      '........kkkkkkkk........',
      '........................',
    ],
    bear: [
      '..kk......kk..',
      '.kFFk....kFFk.',
      '.kFFFkkkkFFFk.',
      'kFFFFFFFFFFFFk',
      'kFFeFFFFFFeFFk',
      'kFFFFweewFFFFk',
      'kFFFwwwwwwFFFk',
      'kFFFwewwewFFFk',
      'kFFFwweewwFFFk',
      '.kFFFwwwwFFFk.',
      '..kkFFFFFFkk..',
      '....kkkkkk....',
    ],
    xmasTree: [
      '...............................kk...............................',
      '..............................kyyk..............................',
      '..............................kyyk..............................',
      '.............................kyyyyk.............................',
      '............................kkyyyykk............................',
      '........................kkkkyyyyyyyykkkk........................',
      '.......................kyyyyyyyyyyyyyyyyk.......................',
      '........................kyyywwwyyywwwyyk........................',
      '.........................kyywewyyywewyk.........................',
      '..........................kywwwyyywwwk..........................',
      '.......................k..kyyyyyyyyyyk..k.......................',
      '......................kyk.kyykkkkkkkYk.kyk......................',
      '......................kyykkyykwkwkwkYkkyyk......................',
      '.....................kyyyykyykkkkkkkYkyyyyk.....................',
      '....................kkyyyykyyykkkkyYYkyyyykk....................',
      '................kkkkyyyyyyykkkkkkkkkkyyyyyyykkkk................',
      '...............kyyyyyyyyyyyyyyykyyyyyyyyyyyyyyyyk...............',
      '................kyywwwyyywwwyyykkyyywwwyyywwwyyk................',
      '.................kywewyyywewyyk..kyywewyyywewyk.................',
      '.................kywwwyyywwwyk....kywwwyyywwwyk.................',
      '..................kyyyyyyyyyyk....kyyyyyyyyyyk..................',
      '..................kykkkkkkkYYk....kyykkkkkkkYk..................',
      '..................kykwkwkwkYYk....kyykwkwkwkYk..................',
      '..................kykkkkkkkYYk....kyykkkkkkkYk..................',
      '..................kyyyykkyYYYk....kyyyykkyyYYk..................',
      '..................kykkk..kkkYkkkkkkykkk..kkkYk..................',
      '...................k........kkTTTTkk........k...................',
      '............................kTTTTTUk............................',
      '............................kTTTTwDk............................',
      '...........................kTTTTTDDUk...........................',
      '..........................kVTTTTTTTUUk..........................',
      '..........................kTTTwATTTUUk..........................',
      '.........................kTTTTAATTTUwBk.........................',
      '........................kTYTYTTTTTTUBBUk........................',
      '.......................kTTTTTTYTYTTTUUUUk.......................',
      '.......................kTVTTwDTTTTYTUUUUk.......................',
      '......................kTVTTTDDTTTAwTYUYUUk......................',
      '.....................kTVTTTTTTTTTwwTUUwyYUk.....................',
      '.....................kVTTTTTTTTTTTTTUUyyUUk.....................',
      '....................kVTTVwDTTTwBTTTTTUUUUUUk....................',
      '.....................kkkkDDTTTBBTTTTTUUkkkk.....................',
      '.......................kTTTTTTTTTTTTTUUUk.......................',
      '......................kTTTTTTTTTTTTTTUUUUk......................',
      '.....................kwyYTYTTTTTTTTTTUUUUUk.....................',
      '....................kTyyTTTTYTYTTTTTAwUUUUUk....................',
      '...................kTVTTTTTTTAwTYTYTwwUUUUUUk...................',
      '..................kwyTTTTTTTTwwTTTTTYTYUUAwUUk..................',
      '..................kyyTTTTwyTTTTTTTTTTTUUYwwUUk..................',
      '.................kVTTVTTTyyTTTTTwBTTTTUUUUYUYUk.................',
      '................kVTTVTTTTTTTTTTTBBTTTTTUUUUUUUYk................',
      '...............kwATVTTwDTTTTTTTTTTTTTTTUUUUUUUwDk...............',
      '..............kVAAVTTTDDTTTTTwDTTTTTTTTwAUUUUUDDUk..............',
      '...............kkkkkkTTTTTTTTDDTTTTTTTTAAUUkkkkkk...............',
      '...................kYTYTTTTTTTTTTTTTTTTUUUUUk...................',
      '..................kTTTTTYTYTTTTTTTwDTTTTUUwyUk..................',
      '.................kTTTTTTTTwyYTYTTTDDTTTTUUyyUUk.................',
      '................kwDTTTTTTTyyTTTTYTTTTTwAUUUUUUUk................',
      '...............kTDDTTTTTTTTTTTwyTTYTYTAAUUUUUwBUk...............',
      '.............kkTTVTTTTwyTTTTTTyyTTTTTTYTYUUUUBBUUkk.............',
      '............kVTTVTTTTTyyTTTTTTTTTTwyTTTTTUYUYUUUUwyk............',
      '...........kVTTVTTTTTTTTTTTTTTTTTTyyTTTTTUUUUUYUYyyUk...........',
      '..........kVwyVTTVTwDTTTTTTTTTTTTTTTTTTTTUUUUUUUUUYUUk..........',
      '.........kVTyyTTVTTDDTTTTwDTTTwBTTTTTTTTTUUUwAUUUUUUYUk.........',
      '........kVYTVTTVTTTTTTTTTDDTTTBBTTTTTTTAwUUUAAUUUUUUUUUk........',
      '.........kkkkkkkkkkTTTTTTTTTTTTTTTTTTTTwwTUUUkkkkkkkkkk.........',
      '.................kYTTTTTTTTTTTTTTTTTTTTTTTUUUUk.................',
      '...............kkTTTYTYTTTTAwTTTTTTTTTTTTTUUUUUkk...............',
      '..............kTwATTTTAwYTTwwTTTwATTTwDTTTUUUUUUUk..............',
      '.............kTTAATTTTwwTTYTYTTTAATTTDDTTTUUUUUUUUk.............',
      '...........kkTTTTTTTTTTTTTTTTTYTYTTTTTTTTwDUUUUUwDUkk...........',
      '..........kAwTVTTTTwBTTTTTTTTwyTTTYTYTTTTDDUUUUUDDUUUk..........',
      '.........kVwwVTTTTTBBTTTwDTTTyyTTTTTTTYTYTTUUUUUUUUUUUk.........',
      '.......kkVTTVTTTTTTTTTTTDDTTTTTTTwATTTTTTTYUUUUUUUUUwBUkk.......',
      '......kTVTTVTTTTTTTTTTTTTTTTTTTTTAATTTTTTTTUYUYUUUUUBBUUUk......',
      '.....kTVTTVTTVTwDTTTTTTTTTTTTTTTTTTTTTTTTTTTUUUUYUYUUUUUwyk.....',
      '...kkTVTwyTTVTTDDTTTTwDTTTwyTTTTTTTTwyTTTTwBUUUUUwDUYUYUyyUkk...',
      '..kTTVTTyyTVTTTTTTTTTDDTTTyyTTTTTTTTyyTTTTBBUUUUUDDUUUUUYUYUUk..',
      '.kTTVTTVTTVTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTUUUUUUUUUUUUUUUUYUk.',
      '..kkkkkkkkkkkkkkkkkkkkkkkkkkbbbbbbbbkkkkkkkkkkkkkkkkkkkkkkkkkk..',
      '...........................kbbbbbbbbk...........................',
      '...........................kbbbbbbbbk...........................',
      '...........................kbbbbbbbbk...........................',
      '...........................kbbbbbbbbk...........................',
      '...........................kbbbbbbbbk...........................',
      '...........................kbbbbbbbbk...........................',
      '...........................kbbbbbbbbk...........................',
      '............................kkkkkkkk............................',
      '................................................................',
    ],
    xmasGifts: [
      '........................................................................',
      '........................................................................',
      '........................................................................',
      '.................................................k....k.................',
      '................................................ky....yk................',
      '..................................................yyyy..................',
      '................................k....k.........kkkkkkkkkk...............',
      '...............................kw....wk........kTTTyyTTTk...............',
      '...................k....k........wwww..........kTTTyyTTTk...............',
      '..................kD....Dk....kkkkkkkkkkk......kyyyyyyyyk...............',
      '....................DDDD......kDDDwwDDDDk......kkyyyykyyk...............',
      '................kkkkkkkkkkkk..kDDDwwDDDDk......kTTTyyTkTk...............',
      '.......k....k...kTTTTDDTTTTk..kwwwwwwwwwk......kTTTTTTTTk...............',
      '......ky....yk..kTTTTDDTTTTk..kwwwwwwwwwk...kkkkkkkkkkkkkk..............',
      '........yyyy....kTTTTDDTTTTk..kDDkwwDDkDk...kyyyyyTTyyyyyk..............',
      '..kkkkkkkkkkkkkkkTTTTDDTTTTk..kDkDwwDDDkk...kyyyyyTTyyyyyk..k....k......',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTk..kkkkDDDDkkk...kyyyyyTTyyyyyk.kw....wk.....',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTkkkkkkkkkkkkkkkkkkyyyyyTTyyyyyk...wwww.......',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTkwwwwwwwDDwwwwwwwkyyyyyTTyyyyykkkkkkkkkkkkk..',
      '..kDDDDDDyyDDDDDkDDDDDDDDDDkwwwwwwwDDwwwwwwwkyyyyyTTyyyyykBBBBwwBBBBBk..',
      '..kDDDDDDyyDDDDDkDDDDDDDDDDkwwwwwwwDDwwwwwwwkTTTTTTTTTTTTkBBBBwwBBBBBk..',
      '..kyyyyyyyyyyyyykTTTTDDTTTTkwwwwwwwDDwwwwwwwkTTTTTTTTTTTTkBBBBwwBBBBBk..',
      '..kyyyyyyyyyyyyykTTTTDDTTTTkDDDDDDDDDDDDDDDDkyyyyyTTyyyyykwwwwwwwwwwwk..',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTkDDDDDDDDDDDDDDDDkyyyyyTTyyyyykwwwwwwwwwwwk..',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTkwwwwwwwDDwwwwwwwkyyyyyTTyyyyykBBBBwwBBBBBk..',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTkwwwwwwwDDwwwwwwwkyyyyyTTyyyyykBBBBwwBBBBBk..',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTkwwwwwwwDDwwwwwwwkyyyyyTTyyyyykBBBBwwBBBBBk..',
      '..kDDDDDDyyDDDDDkTTTTDDTTTTkwwwwwwwDDwwwwwwwkyyyyyTTyyyyykBBBBwwBBBBBk..',
      '..kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk..',
      '........................................................................',
    ],
    snowflake: [
      '.SSS.',
      'SwwwS',
      'SwwwS',
      'SwwwS',
      '.SSS.',
    ],
  };

  // recolor: 특정 색 글자만 바꿔 칠할 때 (예: 곰돌이 털 F → 퀘스트 색)
  function svg(name, size = 18, recolor = {}) {
    const rows = ART[name];
    const w = rows[0].length;
    const h = rows.length;
    const ns = 'http://www.w3.org/2000/svg';
    const el = document.createElementNS(ns, 'svg');
    el.setAttribute('viewBox', `0 0 ${w} ${h}`);
    el.setAttribute('width', size);
    el.setAttribute('height', Math.round((size * h) / w));
    el.setAttribute('shape-rendering', 'crispEdges');
    el.setAttribute('aria-hidden', 'true');
    el.classList.add('pixel-icon');
    rows.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c === '.') return;
        const rect = document.createElementNS(ns, 'rect');
        rect.setAttribute('x', x);
        rect.setAttribute('y', y);
        rect.setAttribute('width', 1);
        rect.setAttribute('height', 1);
        rect.setAttribute('fill', recolor[c] || COLORS[c]);
        el.appendChild(rect);
      });
    });
    return el;
  }

  return { svg };
})();

// ---------- store ----------
const store = (() => {
  const MAX_LENGTH = 100;
  const MEMO_MAX = 2000;
  const state = { quests: storage.load() };
  const listeners = [];

  function newId() {
    if (window.crypto && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function clean(text) {
    return String(text).trim().slice(0, MAX_LENGTH);
  }

  function find(id) {
    return state.quests.find((q) => q.id === id);
  }

  function findEntry(questId, entryId) {
    return find(questId)?.schedule.find((e) => e.id === entryId);
  }

  const DAY = /^\d{4}-\d{2}-\d{2}$/;

  // 안정도 확인 계획: 시작 다음 날이 1일차
  const STAB_PLAN = [
    { label: '1일차', days: 1 }, { label: '3일차', days: 3 }, { label: '5일차', days: 5 }, { label: '7일차', days: 7 },
    { label: '2주', days: 14 }, { label: '3주', days: 21 }, { label: '4주', days: 28 },
    { label: '2달', months: 2 }, { label: '3달', months: 3 },
  ];
  const planDate = (start, days, months) => (months != null ? dateUtil.addMonths(start, months) : dateUtil.addDays(start, days ?? 0));

  function findStab(questId, stabId) {
    return find(questId)?.stabs.find((t) => t.id === stabId);
  }

  function findWait(questId, waitId) {
    return find(questId)?.waits.find((w) => w.id === waitId);
  }

  function commit() {
    storage.save(state.quests);
    listeners.forEach((fn) => fn(state));
  }

  const actions = {
    // day: 수주한 날짜 (지난 날 빠뜨린 일, 앞으로 할 일을 그 날짜로 적을 수 있다)
    addQuest(type, text, difficulty, due = null, info = {}, day = dateUtil.key()) {
      const trimmed = clean(text);
      if (!trimmed) return false;
      const fields = {};
      journal.FIELDS.forEach((f) => { fields[f.id] = String(info[f.id] ?? '').trim().slice(0, f.id === 'note' ? 2000 : 200); });
      state.quests.unshift({
        id: newId(),
        ...fields,
        category: journal.CATEGORIES.some((c) => c.id === info.category) ? info.category : '',
        type,
        difficulty: type === 'daily' ? (difficulty === 'hunt' ? 'hunt' : 'weed') : undefined,
        due: type === 'daily' ? due : null,
        text: trimmed,
        completed: false,
        steps: [],
        schedule: [],
        waits: [],
        stabs: [],
        createdAt: dateUtil.stamp(day),
        completedAt: null,
      });
      commit();
      return true;
    },
    // day: 보고 있는 날짜. 그날 화면에서 안 끝난 걸로 보이면 그날 끝낸 것으로, 끝난 걸로 보이면 되돌린다
    toggleQuest(id, day = dateUtil.key()) {
      const quest = find(id);
      if (!quest) return;
      if (daybook.asOf(quest, day).completed) {
        quest.completed = false;
        quest.completedAt = null;
      } else {
        quest.completed = true;
        quest.completedAt = dateUtil.stamp(day);
      }
      commit();
    },
    renameQuest(id, text) {
      const quest = find(id);
      const trimmed = clean(text);
      if (!quest || !trimmed) return false;
      quest.text = trimmed;
      commit();
      return true;
    },
    deleteQuest(id) {
      state.quests = state.quests.filter((q) => q.id !== id);
      commit();
    },
    addStep(questId, text) {
      const quest = find(questId);
      const trimmed = clean(text);
      if (!quest || !trimmed) return false;
      quest.steps.push({ id: newId(), text: trimmed, done: false });
      commit();
      return true;
    },
    toggleStep(questId, stepId) {
      const step = find(questId)?.steps.find((s) => s.id === stepId);
      if (!step) return;
      step.done = !step.done;
      commit();
    },
    renameStep(questId, stepId, text) {
      const step = find(questId)?.steps.find((s) => s.id === stepId);
      const trimmed = clean(text);
      if (!step || !trimmed) return false;
      step.text = trimmed;
      commit();
      return true;
    },
    deleteStep(questId, stepId) {
      const quest = find(questId);
      if (!quest) return;
      quest.steps = quest.steps.filter((s) => s.id !== stepId);
      commit();
    },
    // 스토리 퀘스트 달력: 날짜별 할 일 기록
    addEntry(questId, date, text) {
      const quest = find(questId);
      const trimmed = clean(text);
      if (!quest || quest.type !== 'story' || !trimmed || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
      const entry = { id: newId(), date, text: trimmed, done: false, steps: [], memo: '' };
      quest.schedule.push(entry);
      commit();
      return entry.id;
    },
    toggleEntry(questId, entryId) {
      const entry = findEntry(questId, entryId);
      if (!entry) return;
      entry.done = !entry.done;
      commit();
    },
    // 일지 정보 수정. 글자 칸은 타이핑마다 저장만(silent), 구분 선택은 화면도 갱신
    setQuestField(questId, field, value, silent = false) {
      const quest = find(questId);
      if (!quest) return;
      if (field === 'category') {
        quest.category = journal.CATEGORIES.some((c) => c.id === value) ? value : '';
      } else if (journal.FIELDS.some((f) => f.id === field)) {
        quest[field] = String(value).slice(0, field === 'note' ? 2000 : 200);
      } else {
        return;
      }
      if (silent) storage.save(state.quests);
      else commit();
    },
    // 일정 밑의 세부 퀘스트
    addEntryStep(questId, entryId, text) {
      const entry = findEntry(questId, entryId);
      const trimmed = clean(text);
      if (!entry || !trimmed) return false;
      entry.steps.push({ id: newId(), text: trimmed, done: false });
      commit();
      return true;
    },
    toggleEntryStep(questId, entryId, stepId) {
      const step = findEntry(questId, entryId)?.steps.find((s) => s.id === stepId);
      if (!step) return;
      step.done = !step.done;
      commit();
    },
    renameEntryStep(questId, entryId, stepId, text) {
      const step = findEntry(questId, entryId)?.steps.find((s) => s.id === stepId);
      const trimmed = clean(text);
      if (!step || !trimmed) return false;
      step.text = trimmed;
      commit();
      return true;
    },
    deleteEntryStep(questId, entryId, stepId) {
      const entry = findEntry(questId, entryId);
      if (!entry) return;
      entry.steps = entry.steps.filter((s) => s.id !== stepId);
      commit();
    },
    // 메모는 타이핑마다 저장만 하고 화면은 다시 그리지 않는다 (입력 중 커서가 튀지 않게)
    setEntryMemo(questId, entryId, memo) {
      const entry = findEntry(questId, entryId);
      if (!entry) return;
      entry.memo = String(memo).slice(0, MEMO_MAX);
      storage.save(state.quests);
    },
    deleteEntry(questId, entryId) {
      const quest = find(questId);
      if (!quest) return;
      quest.schedule = quest.schedule.filter((e) => e.id !== entryId);
      commit();
    },
    // ⏳ 대기: 요청하고 회신을 기다리는 일. 회신을 받아도 지우지 않고 기록으로 남긴다
    addWait(questId, fields, day = dateUtil.key()) {
      const quest = find(questId);
      const text = clean(fields.text ?? '');
      if (!quest || !text) return false;
      const wait = {
        id: newId(),
        text,
        place: String(fields.place ?? '').trim().slice(0, 200),
        waiter: String(fields.waiter ?? '').trim().slice(0, 200),
        memo: '',
        requestedAt: DAY.test(fields.requestedAt) ? fields.requestedAt : day,
        expectedAt: DAY.test(fields.expectedAt) ? fields.expectedAt : '',
        receivedAt: null,
        steps: [],
        reminders: [],
      };
      quest.waits.push(wait);
      commit();
      return wait.id;
    },
    // 대기 칸 고치기. 글자 칸은 타이핑마다 저장만(silent) 하고 화면은 view 가 부분만 고친다
    setWaitField(questId, waitId, field, value, silent = false) {
      const wait = findWait(questId, waitId);
      if (!wait) return false;
      const v = String(value);
      if (field === 'text') {
        if (!clean(v)) return false; // 이름은 비울 수 없다
        wait.text = clean(v);
      } else if (field === 'place' || field === 'waiter') {
        wait[field] = v.slice(0, 200);
      } else if (field === 'memo') {
        wait.memo = v.slice(0, MEMO_MAX);
      } else if (field === 'requestedAt') {
        if (!DAY.test(v)) return false;
        wait.requestedAt = v;
      } else if (field === 'expectedAt') {
        wait.expectedAt = DAY.test(v) ? v : '';
      } else if (field === 'receivedAt') {
        if (!DAY.test(v) || !wait.receivedAt) return false;
        wait.receivedAt = v;
      } else {
        return false;
      }
      if (silent) storage.save(state.quests);
      else commit();
      return true;
    },
    // 회신 받음 ↔ 되돌리기
    toggleWaitReceived(questId, waitId, day = dateUtil.key()) {
      const wait = findWait(questId, waitId);
      if (!wait) return;
      wait.receivedAt = wait.receivedAt ? null : day;
      commit();
    },
    deleteWait(questId, waitId) {
      const quest = find(questId);
      if (!quest) return;
      quest.waits = quest.waits.filter((w) => w.id !== waitId);
      commit();
    },
    // 🔔 리마인드 기록: 리마인드한 날 + 새 예상일(있으면 대기 예상일도 바꾼다) + 한 줄 메모
    addReminder(questId, waitId, fields, day = dateUtil.key()) {
      const wait = findWait(questId, waitId);
      if (!wait) return false;
      const expectedAt = DAY.test(fields.expectedAt) ? fields.expectedAt : '';
      wait.reminders.push({ id: newId(), date: day, expectedAt, note: String(fields.note ?? '').trim().slice(0, 200) });
      if (expectedAt) wait.expectedAt = expectedAt;
      commit();
      return true;
    },
    setReminderField(questId, waitId, reminderId, field, value, silent = false) {
      const wait = findWait(questId, waitId);
      const rem = wait?.reminders.find((r) => r.id === reminderId);
      if (!rem) return false;
      const v = String(value);
      if (field === 'note') rem.note = v.slice(0, 200);
      else if (field === 'date') { if (!DAY.test(v)) return false; rem.date = v; }
      else if (field === 'expectedAt') {
        rem.expectedAt = DAY.test(v) ? v : '';
        // 마지막 리마인드의 새 예상일을 고치면 대기 예상일도 따라간다
        if (rem.expectedAt && rem === wait.reminders[wait.reminders.length - 1]) wait.expectedAt = rem.expectedAt;
      } else return false;
      if (silent) storage.save(state.quests);
      else commit();
      return true;
    },
    deleteReminder(questId, waitId, reminderId) {
      const wait = findWait(questId, waitId);
      if (!wait) return;
      wait.reminders = wait.reminders.filter((r) => r.id !== reminderId);
      commit();
    },
    // 🧪 안정도 시험: 시작하면 1·3·5·7일차, 2·3·4주, 2·3달 확인일이 저절로 생긴다
    addStab(questId, fields, day = dateUtil.key()) {
      const quest = find(questId);
      if (!quest) return false;
      const startAt = DAY.test(fields.startAt) ? fields.startAt : day;
      const stab = {
        id: newId(),
        text: clean(fields.text ?? '') || '안정도 시험',
        startAt,
        memo: '',
        checks: STAB_PLAN.map(({ label, days = null, months = null }) => ({
          id: newId(), label, days, months, custom: false, done: false, doneAt: null, note: '',
          date: planDate(startAt, days, months),
        })),
      };
      quest.stabs.push(stab);
      commit();
      return stab.id;
    },
    setStabField(questId, stabId, field, value, silent = false) {
      const stab = findStab(questId, stabId);
      if (!stab) return false;
      const v = String(value);
      if (field === 'text') { if (!clean(v)) return false; stab.text = clean(v); }
      else if (field === 'memo') stab.memo = v.slice(0, MEMO_MAX);
      else if (field === 'startAt') {
        if (!DAY.test(v)) return false;
        stab.startAt = v;
        // 시작일이 바뀌면 직접 고치지 않았고 아직 확인 안 한 날짜를 다시 계산
        stab.checks.forEach((c) => {
          if (!c.custom && !c.done && (c.days != null || c.months != null)) c.date = planDate(v, c.days, c.months);
        });
      } else return false;
      if (silent) storage.save(state.quests);
      else commit();
      return true;
    },
    deleteStab(questId, stabId) {
      const quest = find(questId);
      if (!quest) return;
      quest.stabs = quest.stabs.filter((t) => t.id !== stabId);
      commit();
    },
    toggleStabCheck(questId, stabId, checkId, day = dateUtil.key()) {
      const check = findStab(questId, stabId)?.checks.find((c) => c.id === checkId);
      if (!check) return;
      check.done = !check.done;
      check.doneAt = check.done ? day : null;
      commit();
    },
    setStabCheckField(questId, stabId, checkId, field, value, silent = false) {
      const check = findStab(questId, stabId)?.checks.find((c) => c.id === checkId);
      if (!check) return false;
      const v = String(value);
      if (field === 'label') check.label = v.slice(0, 40);
      else if (field === 'note') check.note = v.slice(0, 500);
      else if (field === 'date') { if (!DAY.test(v)) return false; check.date = v; check.custom = true; }
      else return false;
      if (silent) storage.save(state.quests);
      else commit();
      return true;
    },
    addStabCheck(questId, stabId, label, date) {
      const stab = findStab(questId, stabId);
      if (!stab || !DAY.test(date)) return false;
      stab.checks.push({
        id: newId(), label: String(label).trim().slice(0, 40) || '추가 확인', date,
        days: null, months: null, custom: true, done: false, doneAt: null, note: '',
      });
      commit();
      return true;
    },
    deleteStabCheck(questId, stabId, checkId) {
      const stab = findStab(questId, stabId);
      if (!stab) return;
      stab.checks = stab.checks.filter((c) => c.id !== checkId);
      commit();
    },
    // 회신 뒤 할 일
    addWaitStep(questId, waitId, text) {
      const wait = findWait(questId, waitId);
      const trimmed = clean(text);
      if (!wait || !trimmed) return false;
      wait.steps.push({ id: newId(), text: trimmed, done: false });
      commit();
      return true;
    },
    toggleWaitStep(questId, waitId, stepId) {
      const step = findWait(questId, waitId)?.steps.find((s) => s.id === stepId);
      if (!step) return;
      step.done = !step.done;
      commit();
    },
    renameWaitStep(questId, waitId, stepId, text) {
      const step = findWait(questId, waitId)?.steps.find((s) => s.id === stepId);
      const trimmed = clean(text);
      if (!step || !trimmed) return false;
      step.text = trimmed;
      commit();
      return true;
    },
    deleteWaitStep(questId, waitId, stepId) {
      const wait = findWait(questId, waitId);
      if (!wait) return;
      wait.steps = wait.steps.filter((s) => s.id !== stepId);
      commit();
    },
  };

  return {
    getState: () => state,
    subscribe: (fn) => listeners.push(fn),
    // 목록을 통째로 바꾼다 (DB 에서 받아 온 내용, 다른 탭에서 고친 내용, 백업 불러오기)
    // background: 사용자가 한 일이 아니라 바깥에서 온 변경 → 쓰는 중이면 화면은 나중에 다시 그린다
    // save: false 면 브라우저 사본은 이미 같은 내용이라 다시 저장하지 않는다
    replaceAll(quests, { background = false, save = true } = {}) {
      state.quests = quests.map(storage.normalize);
      if (save) storage.save(state.quests);
      listeners.forEach((fn) => fn(state, { background }));
    },
    ...actions,
  };
})();

// ---------- view ----------
const view = (() => {
  const DIFFICULTY = {
    weed: { label: '풀뽑기', icon: 'sprout' },
    hunt: { label: '토벌', icon: 'sword' },
  };

  const el = {
    warning: document.getElementById('storage-warning'),
    today: document.getElementById('today'),
    dailyCount: document.getElementById('daily-count'),
    dailyTrack: document.getElementById('daily-track'),
    dailyBar: document.getElementById('daily-bar'),
    dailyList: document.getElementById('daily-list'),
    dailyEmpty: document.getElementById('daily-empty'),
    dailyClear: document.getElementById('daily-clear'),
    storyCount: document.getElementById('story-count'),
    storyList: document.getElementById('story-list'),
    storyEmpty: document.getElementById('story-empty'),
    calTitle: document.getElementById('cal-title'),
    calDays: document.getElementById('cal-days'),
    calDayTitle: document.getElementById('cal-day-title'),
    calEntries: document.getElementById('cal-entries'),
    calEmpty: document.getElementById('cal-empty'),
    entryForm: document.getElementById('entry-form'),
    entryQuest: document.getElementById('entry-quest'),
    dayPicker: document.getElementById('day-picker'),
    dayToday: document.querySelector('.day-nav [data-day="today"]'),
    upcoming: document.getElementById('upcoming'),
    pastBanner: document.getElementById('past-banner'),
    pastBannerText: document.getElementById('past-banner-text'),
    remind: document.getElementById('remind'),
  };

  // 달력에서 퀘스트를 구분하는 색 (먼저 수주한 퀘스트부터 차례로)
  const QUEST_COLORS = ['#f7a8c0', '#8db8e3', '#8fd48a', '#ffd35c', '#c9a3e6', '#ef9a5a'];

  // 카드에서 펼쳐 둔 일정·일지 정보 (다시 그려도 펼침 상태 유지, 저장하지 않음)
  const openEntries = new Set();
  // 접어 둔 ⏳ 대기 묶음 (퀘스트 id). 새로고침해도 남도록 브라우저에 저장
  const FOLD_KEY = 'todayTodo.v1.waitsFolded';
  const foldedWaits = new Set((() => {
    try { return JSON.parse(localStorage.getItem(FOLD_KEY) || '[]'); } catch { return []; }
  })());
  function setWaitsOpen(questId, open) {
    if (open) foldedWaits.delete(questId); else foldedWaits.add(questId);
    try { localStorage.setItem(FOLD_KEY, JSON.stringify([...foldedWaits])); } catch {}
  }

  // 달력 화면 상태 (저장하지 않음)
  const cal = {
    month: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
    selected: dateUtil.key(),
  };

  const calendar = {
    shift(delta) {
      cal.month = new Date(cal.month.getFullYear(), cal.month.getMonth() + delta, 1);
    },
    today() {
      const d = new Date();
      cal.month = new Date(d.getFullYear(), d.getMonth(), 1);
      cal.selected = dateUtil.key(d);
    },
    pick(key) {
      cal.selected = key;
      const d = dateUtil.fromKey(key);
      cal.month = new Date(d.getFullYear(), d.getMonth(), 1);
    },
    selected: () => cal.selected,
  };

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text; // 사용자 입력은 textContent로만 (XSS 방지)
    return node;
  }

  function checkbox(checked, label, action) {
    const box = make('input', 'pixel-check');
    box.type = 'checkbox';
    box.checked = checked;
    box.dataset.action = action;
    box.setAttribute('aria-label', label);
    return box;
  }

  function deleteButton(label, action) {
    const btn = make('button', 'icon-btn', '✕');
    btn.type = 'button';
    btn.dataset.action = action;
    btn.setAttribute('aria-label', label);
    return btn;
  }

  // 카드에 ⏳ 대기 추가 폼 열기 (기다리는 중이면 개수도 보여 준다)
  function waitButton(quest) {
    const active = quest.waits.filter((w) => !w.receivedAt).length;
    const btn = make('button', 'wait-btn' + (active ? ' has' : ''), active ? `⏳ 대기 ${active}` : '⏳ 대기');
    btn.type = 'button';
    btn.dataset.action = 'open-wait-form';
    btn.title = '대기 추가 (요청하고 회신 기다리는 일)';
    btn.setAttribute('aria-label', `${quest.text}에 대기 추가`);
    return btn;
  }

  // ⏳ 대기 · 🧪 안정도 버튼을 세로로 묶어 할 일 글자 자리를 넓게 둔다
  function tools(...btns) {
    const box = make('span', 'quest-tools');
    box.append(...btns);
    return box;
  }

  // 카드에 🧪 안정도 추가 폼 열기 (진행 중인 시험이 있으면 개수, 오늘 확인할 게 있으면 🔔)
  function stabButton(quest) {
    const active = quest.stabs.filter((t) => t.checks.some((c) => !c.done)).length;
    const due = quest.stabs.some((t) => stabState(t).due.length);
    const btn = make('button', 'wait-btn stab-btn' + (active ? ' has' : '') + (due ? ' due' : ''),
      `${due ? '🔔' : '🧪'} 안정도${active ? ` ${active}` : ''}`);
    btn.type = 'button';
    btn.dataset.action = 'open-stab-form';
    btn.title = '안정도 시험 추가 (1·3·5·7일차, 2·3·4주, 2·3달 확인일 자동)';
    btn.setAttribute('aria-label', `${quest.text}에 안정도 시험 추가`);
    return btn;
  }

  // 오늘의 노동·세부 목표 글자 고치기 (글자를 더블클릭해도 된다)
  function editButton(label, action) {
    const btn = deleteButton(label, action);
    btn.textContent = '✎';
    btn.title = '수정 (글자를 더블클릭해도 돼요)';
    return btn;
  }

  // 일지 정보 입력 칸 묶음. 수주 폼(새 퀘스트)과 퀘스트 편집에서 같이 쓴다.
  // action이 있으면 편집용(바로 저장), 없으면 수주 폼용(제출할 때 읽음)
  function journalFields(values, idPrefix, action) {
    const grid = make('div', 'journal-grid');
    const field = (id, label, control) => {
      control.id = `${idPrefix}-${id}`;
      control.dataset.field = id;
      if (action) control.dataset.action = action;
      const wrap = make('div', `journal-field jf-${id}`);
      const lab = make('label', '', label);
      lab.htmlFor = control.id;
      wrap.append(lab, control);
      grid.append(wrap);
    };
    const select = make('select');
    select.append(new Option('구분 선택', ''), ...journal.CATEGORIES.map((c) => new Option(c.label, c.id)));
    select.value = values.category || '';
    field('category', '구분', select);
    journal.FIELDS.forEach((f) => {
      const control = make(f.id === 'note' ? 'textarea' : 'input');
      if (f.id === 'note') control.rows = 2;
      else control.type = 'text';
      control.maxLength = f.id === 'note' ? 2000 : 200;
      if (['researcher', 'bm', 'qa'].includes(f.id)) control.placeholder = '여러 명은 쉼표로';
      control.value = values[f.id] || '';
      field(f.id, f.label, control);
    });
    return grid;
  }

  // 퀘스트에 붙는 📋 일지 정보 (펼쳐서 편집)
  function renderJournal(quest) {
    const details = make('details', 'journal');
    details.dataset.openKey = `j:${quest.id}`;
    details.open = openEntries.has(details.dataset.openKey);
    details.append(
      make('summary', 'journal-summary', journalSummary(quest)),
      journalFields(quest, `q-${quest.id}`, 'journal-field'),
    );
    return details;
  }

  function journalSummary(quest) {
    const filled = journal.FIELDS.filter((f) => quest[f.id].trim()).length + (quest.category ? 1 : 0);
    return `📋 일지 정보 ${filled ? `(${filled}/7)` : '— 비어 있음'}`;
  }

  // 일지 글자 칸을 고치는 동안 입력창은 건드리지 않고 요약 줄만 바꿔 끼운다
  function refreshJournalMeta(quest) {
    const li = document.querySelector(`.quest[data-id="${quest.id}"]`);
    if (!li) return;
    li.querySelector(':scope > .journal > .journal-summary').textContent = journalSummary(quest);
    const holder = quest.type === 'daily' ? li.querySelector('.quest-body') : li;
    holder.querySelector(':scope > .journal-line')?.remove();
    const line = journalLine(quest);
    if (!line) return;
    if (quest.type === 'daily') holder.append(line);
    else li.querySelector(':scope > .story-head').after(line);
  }

  // 퀘스트 이름 아래 한 줄: [구분] 업체명 · 제품명
  function journalLine(quest) {
    const parts = [quest.company, quest.product].map((v) => v.trim()).filter(Boolean);
    if (!quest.category && !parts.length) return null;
    const line = make('span', 'journal-line');
    if (quest.category) line.append(make('span', 'journal-cat', journal.categoryLabel(quest.category)));
    if (parts.length) line.append(make('span', '', parts.join(' · ')));
    return line;
  }

  function renderDaily(quest, day) {
    const diff = DIFFICULTY[quest.difficulty];
    const li = make('li', `quest daily ${quest.difficulty}` + (quest.completed ? ' completed' : ''));
    li.dataset.id = quest.id;
    const tag = make('span', 'diff-tag');
    tag.append(pixel.svg(diff.icon, 12), make('span', '', diff.label));
    // 할 일과 마감은 한 묶음: 좁으면 마감이 할 일 아래로 내려간다
    const body = make('span', 'quest-body');
    body.append(make('span', 'quest-text', quest.text));
    // 전날에서 넘어온 일
    const since = dateUtil.dayOf(quest.createdAt);
    if (since < day) body.append(make('span', 'carry-tag', `↪ ${dateUtil.shortKey(since)}부터`));
    if (quest.due) {
      const due = dateUtil.dueLabel(quest.due);
      const badge = make('span', 'due-tag' + (due.overdue && !quest.completed ? ' overdue' : ''), `⏰ ${due.text}`);
      badge.title = due.title;
      body.append(badge);
    }
    const line = journalLine(quest);
    if (line) body.append(line);
    li.append(
      checkbox(quest.completed, `${diff.label}: ${quest.text} 완료`, 'toggle-quest'),
      tag,
      body,
      tools(waitButton(quest), stabButton(quest)),
      editButton(`${quest.text} 수정`, 'edit-quest'),
      deleteButton(`${quest.text} 삭제`, 'delete-quest'),
      renderJournal(quest),
    );
    const waits = renderWaits(quest);
    if (waits) li.append(waits);
    const stabs = renderStabs(quest);
    if (stabs) li.append(stabs);
    return li;
  }

  // 일정 날짜 상태: 완료 / 오늘 / 지남 / D-n
  function entryWhen(entry, today) {
    if (entry.done) return { text: '✓ 완료', cls: 'done' };
    if (entry.date === today) return { text: '오늘', cls: 'today' };
    if (entry.date < today) return { text: '지남', cls: 'overdue' };
    const diff = Math.round((dateUtil.fromKey(entry.date) - dateUtil.fromKey(today)) / 86400000);
    return { text: `D-${diff}`, cls: '' };
  }

  // 스토리 카드의 📅 일정 체크리스트. 완료해도 사라지지 않고 날짜순으로 남는다.
  // 각 일정을 펼치면 세부 퀘스트와 메모가 나온다.
  function renderSchedule(quest) {
    const today = dateUtil.key();
    const box = make('div', 'schedule');
    const done = quest.schedule.filter((e) => e.done).length;
    box.append(make('p', 'schedule-title', `📅 일정 ${done}/${quest.schedule.length}`));

    const list = make('ul', 'sched-list');
    [...quest.schedule].sort((a, b) => a.date.localeCompare(b.date)).forEach((entry) => {
      const when = entryWhen(entry, today);
      const item = make('li', 'sched' + (entry.done ? ' done' : ''));
      item.dataset.entryId = entry.id;

      const details = make('details', 'sched-detail');
      details.dataset.openKey = entry.id;
      details.open = openEntries.has(entry.id);
      const summary = make('summary', 'sched-summary');
      const stepsDone = entry.steps.filter((s) => s.done).length;
      const extra = [
        entry.steps.length ? `세부 ${stepsDone}/${entry.steps.length}` : '',
        entry.memo.trim() ? '📝' : '',
      ].filter(Boolean).join(' · ');
      summary.append(
        make('span', 'sched-date', dateUtil.formatKey(entry.date)),
        make('span', 'sched-text', entry.text),
        make('span', `sched-when ${when.cls}`, when.text),
      );
      if (extra) summary.append(make('span', 'sched-extra', extra));

      // 세부 퀘스트
      const subList = make('ul', 'sched-steps');
      entry.steps.forEach((step) => {
        const s = make('li', 'sched-step' + (step.done ? ' done' : ''));
        s.dataset.schedStepId = step.id;
        s.append(
          checkbox(step.done, `${step.text} 완료`, 'toggle-entry-step'),
          make('span', 'step-text', step.text),
          editButton(`${step.text} 수정`, 'edit-entry-step'),
          deleteButton(`${step.text} 삭제`, 'delete-entry-step'),
        );
        subList.append(s);
      });
      const subForm = make('form', 'step-form sched-step-form');
      subForm.dataset.action = 'add-entry-step';
      subForm.autocomplete = 'off';
      const subInput = make('input');
      subInput.type = 'text';
      subInput.maxLength = 100;
      subInput.placeholder = '+ 세부 퀘스트 추가';
      draft(subInput, `es:${entry.id}`);
      subInput.setAttribute('aria-label', `${entry.text}에 세부 퀘스트 추가`);
      subForm.append(subInput);

      // 메모
      const memoLabel = make('label', 'sched-memo-label', '메모');
      const memo = make('textarea', 'sched-memo');
      memo.id = `memo-${entry.id}`;
      memoLabel.htmlFor = memo.id;
      memo.rows = 3;
      memo.maxLength = 2000;
      memo.placeholder = '이 날 일정에 대한 메모를 남겨요';
      memo.value = entry.memo;
      memo.dataset.action = 'entry-memo';

      const remove = make('button', 'sched-remove', '일정 삭제');
      remove.type = 'button';
      remove.dataset.action = 'delete-entry';

      const body = make('div', 'sched-body');
      body.append(make('p', 'sched-sub-title', '세부 퀘스트'), subList, subForm, memoLabel, memo, remove);
      details.append(summary, body);

      // 체크는 이 체크리스트에서만 한다
      item.append(checkbox(entry.done, `${dateUtil.formatKey(entry.date)} ${entry.text} 완료`, 'toggle-entry'), details);
      list.append(item);
    });
    box.append(list);
    return box;
  }

  // ---- ⏳ 대기 ----
  // 예상일 빠른 버튼 (요청일로부터)
  const WAIT_QUICK = [['+3일', 3], ['+1주', 7], ['+2주', 14], ['+4주', 28]];

  function addDays(key, n) {
    const d = dateUtil.fromKey(key);
    d.setDate(d.getDate() + n);
    return dateUtil.key(d);
  }

  // 대기 상태: 회신 받음 / 리마인드하기(예상일이 오늘이거나 지남) / D-n / 요청 n일째
  function waitWhen(wait, today = dateUtil.key()) {
    if (wait.receivedAt) return { text: `✓ ${dateUtil.shortKey(wait.receivedAt)} 회신`, cls: 'done' };
    if (wait.expectedAt && wait.expectedAt <= today) {
      const late = dateUtil.daysBetween(wait.expectedAt, today);
      return { text: `🔔 리마인드하기${late ? ` (${late}일 지남)` : ' (오늘)'}`, cls: 'overdue', remind: true };
    }
    if (wait.expectedAt) return { text: `D-${dateUtil.daysBetween(today, wait.expectedAt)}`, cls: '' };
    return { text: `요청 ${dateUtil.daysBetween(wait.requestedAt, today) + 1}일째`, cls: '' };
  }

  // 리마인드할 대기 (회신 전이고 예상일이 오늘이거나 지남), 오래된 것부터
  function dueWaits(quests, today = dateUtil.key()) {
    const list = [];
    quests.forEach((quest) => quest.waits.forEach((wait) => {
      if (!wait.receivedAt && wait.expectedAt && wait.expectedAt <= today) list.push({ quest, wait });
    }));
    return list.sort((a, b) => a.wait.expectedAt.localeCompare(b.wait.expectedAt));
  }

  // 날짜 칸 + 빠른 버튼 묶음. 편집용이면 data-action 을 붙인다
  function waitDateRow(value, base, action, label) {
    const row = make('span', 'wait-date-row');
    const input = make('input', 'wait-date');
    input.type = 'date';
    input.value = value || '';
    input.setAttribute('aria-label', label);
    if (action) { input.dataset.action = action; input.dataset.waitField = 'expectedAt'; }
    row.append(input);
    WAIT_QUICK.forEach(([text, n]) => {
      const btn = make('button', 'wait-quick', text);
      btn.type = 'button';
      btn.dataset.action = 'wait-quick';
      btn.dataset.days = String(n);
      if (base) btn.title = `요청일(${dateUtil.formatKey(base)})로부터 ${text.slice(1)}`;
      row.append(btn);
    });
    return row;
  }

  function waitInput(id, label, value, field, opts = {}) {
    const wrap = make('div', `wait-field wf-${field}`);
    const control = make(opts.textarea ? 'textarea' : 'input');
    if (opts.textarea) control.rows = 2;
    else control.type = opts.type || 'text';
    control.id = id;
    control.value = value;
    if (opts.max) control.maxLength = opts.max;
    if (opts.placeholder) control.placeholder = opts.placeholder;
    control.dataset.action = 'wait-field';
    control.dataset.waitField = field;
    const lab = make('label', '', label);
    lab.htmlFor = id;
    wrap.append(lab, control);
    return wrap;
  }

  function waitSummary(wait, summary) {
    const when = waitWhen(wait);
    const stepsDone = wait.steps.filter((s) => s.done).length;
    const extra = [
      wait.place.trim() ? `📮 ${wait.place.trim()}` : '',
      wait.waiter.trim() ? `🙋 ${wait.waiter.trim()}` : '',
      wait.expectedAt && !wait.receivedAt && !when.remind ? `예상 ${dateUtil.formatKey(wait.expectedAt)}` : '',
      wait.reminders.length ? `🔔 리마인드 ${wait.reminders.length}회` : '',
      wait.steps.length ? `할 일 ${stepsDone}/${wait.steps.length}` : '',
      wait.memo.trim() ? '📝' : '',
    ].filter(Boolean).join(' · ');
    summary.replaceChildren(
      make('span', 'wait-text', `⏳ ${wait.text}`),
      make('span', `sched-when ${when.cls}`, when.text),
    );
    if (extra) summary.append(make('span', 'sched-extra', extra));
  }

  // 🔔 리마인드 기록 목록 (모든 칸을 그 자리에서 고친다) + [🔔 리마인드했어요] 입력 줄
  function renderReminderLog(wait) {
    const box = make('div', 'reminders');
    box.append(make('p', 'sched-sub-title', `🔔 리마인드 기록${wait.reminders.length ? ` ${wait.reminders.length}회` : ''}`));
    const list = make('ul', 'reminder-list');
    [...wait.reminders].sort((a, b) => a.date.localeCompare(b.date)).forEach((rem) => {
      const li = make('li', 'reminder');
      li.dataset.reminderId = rem.id;
      const input = (type, field, value, label, cls) => {
        const c = make('input', cls);
        c.type = type;
        c.value = value;
        c.dataset.action = 'reminder-field';
        c.dataset.remField = field;
        c.setAttribute('aria-label', label);
        if (type === 'text') { c.maxLength = 200; c.placeholder = '메모 (어떻게 리마인드했는지, 언제 준다고 했는지)'; }
        return c;
      };
      li.append(
        input('date', 'date', rem.date, '리마인드한 날', 'wait-date rem-date'),
        input('text', 'note', rem.note, '리마인드 메모', 'rem-note'),
        make('span', 'rem-arrow', '→ 예상'),
        input('date', 'expectedAt', rem.expectedAt, '새 예상일', 'wait-date rem-date'),
        deleteButton('리마인드 기록 삭제', 'delete-reminder'),
      );
      list.append(li);
    });
    box.append(list);

    const add = make('details', 'remind-new');
    add.dataset.openKey = `rf:${wait.id}`;
    add.open = openEntries.has(add.dataset.openKey);
    add.append(make('summary', '', '🔔 리마인드했어요'));
    const form = make('form', 'remind-form');
    form.dataset.action = 'add-reminder';
    form.autocomplete = 'off';
    const expLab = make('label', '', '새 예상일 (오늘로부터)');
    const row = waitDateRow('', null, null, '새 예상일');
    const exp = row.querySelector('input');
    exp.name = 'expectedAt';
    exp.id = `rf-${wait.id}-exp`;
    expLab.htmlFor = exp.id;
    draft(exp, `rf:${wait.id}:expectedAt`);
    const noteLab = make('label', '', '메모 (선택)');
    const note = make('input', 'rem-note');
    note.type = 'text';
    note.name = 'note';
    note.id = `rf-${wait.id}-note`;
    noteLab.htmlFor = note.id;
    note.maxLength = 200;
    note.placeholder = '예: 메일로 재요청, 다음 주 화요일에 준다고 함';
    draft(note, `rf:${wait.id}:note`);
    const submit = make('button', 'pixel-btn wait-submit', '기록');
    submit.type = 'submit';
    form.append(expLab, row, noteLab, note, submit);
    add.append(form);
    box.append(add);
    return box;
  }

  // 대기 묶음 제목: 기다리는 수 · 회신 수 · 리마인드할 수
  function waitsHead(quest, head) {
    const active = quest.waits.filter((w) => !w.receivedAt).length;
    const due = quest.waits.filter((w) => waitWhen(w).remind).length;
    head.replaceChildren(make('span', '', quest.waits.length
      ? `⏳ 대기 ${active ? `${active}건 기다리는 중` : '— 모두 회신 받음'}${quest.waits.length > active ? ` · 회신 ${quest.waits.length - active}` : ''}`
      : '⏳ 대기'));
    if (due) head.append(make('span', 'sched-when overdue', `🔔 ${due}`));
  }

  // 카드의 ⏳ 대기 묶음: 대기 목록 + [⏳ 대기 추가]. 대기가 없고 추가 폼도 닫혀 있으면 안 그린다
  function renderWaits(quest) {
    if (!quest.waits.length && !openEntries.has(`wn:${quest.id}`)) return null;
    // 접고 펴는 묶음. 접은 상태는 브라우저에 기억한다 (접혀 있어도 리마인드할 게 있으면 제목에 🔔)
    const box = make('details', 'waits');
    box.dataset.openKey = `wl:${quest.id}`;
    box.open = !foldedWaits.has(quest.id);
    const head = make('summary', 'waits-summary');
    waitsHead(quest, head);
    box.append(head);
    // 기다리는 것 먼저(예상일 순), 회신 받은 건 아래에 기록으로
    const order = (w) => (w.receivedAt ? `1${w.receivedAt}` : `0${w.expectedAt || '9999'}`);
    const list = make('ul', 'wait-list');
    [...quest.waits].sort((a, b) => order(a).localeCompare(order(b))).forEach((wait) => {
      const item = make('li', 'wait' + (wait.receivedAt ? ' done' : '') + (waitWhen(wait).remind ? ' remind' : ''));
      item.dataset.waitId = wait.id;
      const details = make('details', 'sched-detail wait-detail');
      details.dataset.openKey = `w:${wait.id}`;
      details.open = openEntries.has(details.dataset.openKey);
      const summary = make('summary', 'sched-summary wait-summary');
      waitSummary(wait, summary);

      const p = `w-${wait.id}`;
      const grid = make('div', 'wait-grid');
      const dates = make('div', 'wait-field wf-dates');
      const reqLab = make('label', '', '요청일');
      const req = make('input', 'wait-date');
      req.type = 'date';
      req.id = `${p}-req`;
      reqLab.htmlFor = req.id;
      req.value = wait.requestedAt;
      req.dataset.action = 'wait-field';
      req.dataset.waitField = 'requestedAt';
      const expLab = make('label', '', '예상일');
      const exp = waitDateRow(wait.expectedAt, wait.requestedAt, 'wait-field', `${wait.text} 예상일`);
      exp.querySelector('input').id = `${p}-exp`;
      expLab.htmlFor = `${p}-exp`;
      const clearExp = make('button', 'wait-quick', '없음');
      clearExp.type = 'button';
      clearExp.dataset.action = 'wait-clear-expected';
      clearExp.title = '예상일 지우기';
      exp.append(clearExp);
      dates.append(reqLab, req, expLab, exp);
      if (wait.receivedAt) {
        const recLab = make('label', '', '회신일');
        const rec = make('input', 'wait-date');
        rec.type = 'date';
        rec.id = `${p}-rec`;
        recLab.htmlFor = rec.id;
        rec.value = wait.receivedAt;
        rec.dataset.action = 'wait-field';
        rec.dataset.waitField = 'receivedAt';
        dates.append(recLab, rec);
      }
      grid.append(
        waitInput(`${p}-text`, '무엇을 기다리나', wait.text, 'text', { max: 100 }),
        waitInput(`${p}-place`, '어디에 요청했나', wait.place, 'place', { max: 200, placeholder: '예: ○○향료' }),
        waitInput(`${p}-waiter`, '다음에 기다리는 사람', wait.waiter, 'waiter', { max: 200, placeholder: '여러 명은 쉼표로' }),
        dates,
        waitInput(`${p}-memo`, '메모', wait.memo, 'memo', { textarea: true, max: 2000 }),
      );

      // 회신 뒤 할 일
      const subList = make('ul', 'sched-steps');
      wait.steps.forEach((step) => {
        const s = make('li', 'sched-step wait-step' + (step.done ? ' done' : ''));
        s.dataset.waitStepId = step.id;
        s.append(
          checkbox(step.done, `${step.text} 완료`, 'toggle-wait-step'),
          make('span', 'step-text', step.text),
          editButton(`${step.text} 수정`, 'edit-wait-step'),
          deleteButton(`${step.text} 삭제`, 'delete-wait-step'),
        );
        subList.append(s);
      });
      const subForm = make('form', 'step-form sched-step-form');
      subForm.dataset.action = 'add-wait-step';
      subForm.autocomplete = 'off';
      const subInput = make('input');
      subInput.type = 'text';
      subInput.maxLength = 100;
      subInput.placeholder = '+ 회신 뒤 할 일 추가';
      draft(subInput, `ws:${wait.id}`);
      subInput.setAttribute('aria-label', `${wait.text} 회신 뒤 할 일 추가`);
      subForm.append(subInput);

      const actions = make('div', 'wait-actions');
      const receive = make('button', 'wait-receive' + (wait.receivedAt ? ' undo' : ''), wait.receivedAt ? '↩ 회신 전으로 되돌리기' : '✓ 회신 받음');
      receive.type = 'button';
      receive.dataset.action = 'toggle-wait-received';
      const remove = make('button', 'sched-remove', '대기 삭제');
      remove.type = 'button';
      remove.dataset.action = 'delete-wait';
      actions.append(receive, remove);

      const body = make('div', 'sched-body wait-body');
      body.append(grid, renderReminderLog(wait), make('p', 'sched-sub-title', '회신 뒤 할 일'), subList, subForm, actions);
      details.append(summary, body);
      item.append(details);
      list.append(item);
    });
    box.append(list);

    // 새 대기 추가 (접어 둔 작은 폼)
    const add = make('details', 'wait-new');
    add.dataset.openKey = `wn:${quest.id}`;
    add.open = openEntries.has(add.dataset.openKey);
    add.append(make('summary', '', '⏳ 대기 추가'));
    const form = make('form', 'wait-form');
    form.dataset.action = 'add-wait';
    form.autocomplete = 'off';
    const p = `wn-${quest.id}`;
    const exp = make('div', 'wait-field wf-dates');
    const expLab = make('label', '', '예상일 (선택)');
    const row = waitDateRow('', null, null, '예상일');
    row.querySelector('input').id = `${p}-exp`;
    row.querySelector('input').name = 'expectedAt';
    draft(row.querySelector('input'), `wn:${quest.id}:expectedAt`);
    expLab.htmlFor = `${p}-exp`;
    exp.append(expLab, row);
    const field = (name, label, placeholder) => {
      const wrap = make('div', `wait-field wf-${name}`);
      const input = make('input');
      input.type = 'text';
      input.name = name;
      input.id = `${p}-${name}`;
      input.maxLength = name === 'text' ? 100 : 200;
      input.placeholder = placeholder;
      draft(input, `wn:${quest.id}:${name}`);
      const lab = make('label', '', label);
      lab.htmlFor = input.id;
      wrap.append(lab, input);
      return wrap;
    };
    const grid = make('div', 'wait-grid');
    grid.append(
      field('text', '무엇을 기다리나', '예: 향료사 매칭 회신, 안정도 4주'),
      field('place', '어디에 요청했나', '예: ○○향료'),
      field('waiter', '다음에 기다리는 사람', '여러 명은 쉼표로'),
      exp,
    );
    const submit = make('button', 'pixel-btn wait-submit', '⏳ 대기 시작');
    submit.type = 'submit';
    form.append(grid, submit);
    add.append(form);
    box.append(add);
    return box;
  }

  // ---- 🧪 안정도 ----
  // due: 확인 안 했고 날짜가 오늘이거나 지난 확인일, next: 그다음 확인일
  function stabState(stab, today = dateUtil.key()) {
    const open = [...stab.checks].filter((c) => !c.done).sort((a, b) => a.date.localeCompare(b.date));
    return { due: open.filter((c) => c.date <= today), next: open.find((c) => c.date > today) || null, left: open.length };
  }

  function stabWhen(stab, today = dateUtil.key()) {
    const st = stabState(stab, today);
    if (!stab.checks.length) return { text: '확인일 없음', cls: '' };
    if (st.due.length) {
      const first = st.due[0];
      const late = dateUtil.daysBetween(first.date, today);
      return { text: `🔔 확인하기: ${st.due.map((c) => c.label).join('·')}${late ? ` (${late}일 지남)` : ' (오늘)'}`, cls: 'overdue', remind: true };
    }
    if (st.next) return { text: `다음 ${st.next.label} · D-${dateUtil.daysBetween(today, st.next.date)}`, cls: '' };
    return { text: '✓ 모두 확인', cls: 'done' };
  }

  function checkWhen(check, today = dateUtil.key()) {
    if (check.done) return { text: `✓ ${dateUtil.shortKey(check.doneAt || check.date)} 확인`, cls: 'done' };
    if (check.date === today) return { text: '🔔 오늘', cls: 'overdue' };
    if (check.date < today) return { text: `🔔 ${dateUtil.daysBetween(check.date, today)}일 지남`, cls: 'overdue' };
    return { text: `D-${dateUtil.daysBetween(today, check.date)}`, cls: '' };
  }

  function stabSummary(stab, summary) {
    const when = stabWhen(stab);
    const done = stab.checks.filter((c) => c.done).length;
    summary.replaceChildren(
      make('span', 'wait-text', `🧪 ${stab.text}`),
      make('span', `sched-when ${when.cls}`, when.text),
      make('span', 'sched-extra', `${dateUtil.shortKey(stab.startAt)} 시작 · ${dateUtil.daysBetween(stab.startAt, dateUtil.key())}일째 · 확인 ${done}/${stab.checks.length}${stab.memo.trim() ? ' · 📝' : ''}`),
    );
  }

  function stabsHead(quest, head) {
    const active = quest.stabs.filter((t) => t.checks.some((c) => !c.done)).length;
    const due = quest.stabs.filter((t) => stabState(t).due.length).length;
    head.replaceChildren(make('span', '', quest.stabs.length
      ? `🧪 안정도 ${active ? `${active}건 진행 중` : '— 모두 확인 끝'}${quest.stabs.length > active ? ` · 끝 ${quest.stabs.length - active}` : ''}`
      : '🧪 안정도'));
    if (due) head.append(make('span', 'sched-when overdue', `🔔 ${due}`));
  }

  function stabInput(type, field, value, label, cls, attr = 'stabField') {
    const c = make(type === 'textarea' ? 'textarea' : 'input', cls);
    if (type === 'textarea') c.rows = 2; else c.type = type;
    c.value = value;
    c.dataset.action = attr === 'stabField' ? 'stab-field' : 'stab-check-field';
    c.dataset[attr] = field;
    c.setAttribute('aria-label', label);
    return c;
  }

  // 카드의 🧪 안정도 묶음 (접고 펴기). 시험이 없고 추가 폼도 닫혀 있으면 안 그린다
  function renderStabs(quest) {
    if (!quest.stabs.length && !openEntries.has(`sn:${quest.id}`)) return null;
    const box = make('details', 'waits stabs');
    box.dataset.openKey = `sl:${quest.id}`;
    box.open = !foldedWaits.has(`s:${quest.id}`);
    const head = make('summary', 'waits-summary stabs-summary');
    stabsHead(quest, head);
    box.append(head);

    const order = (t) => { const st = stabState(t); return st.due.length ? `0${st.due[0].date}` : st.next ? `1${st.next.date}` : `2${t.startAt}`; };
    const list = make('ul', 'wait-list');
    [...quest.stabs].sort((a, b) => order(a).localeCompare(order(b))).forEach((stab) => {
      const when = stabWhen(stab);
      const item = make('li', 'wait stab' + (when.cls === 'done' ? ' done' : '') + (when.remind ? ' remind' : ''));
      item.dataset.stabId = stab.id;
      const details = make('details', 'sched-detail wait-detail');
      details.dataset.openKey = `s:${stab.id}`;
      details.open = openEntries.has(details.dataset.openKey);
      const summary = make('summary', 'sched-summary wait-summary stab-summary');
      stabSummary(stab, summary);

      const p = `t-${stab.id}`;
      const grid = make('div', 'wait-grid');
      const field = (label, control, cls) => {
        const wrap = make('div', `wait-field ${cls}`);
        control.id = `${p}-${cls}`;
        const lab = make('label', '', label);
        lab.htmlFor = control.id;
        wrap.append(lab, control);
        return wrap;
      };
      const start = stabInput('date', 'startAt', stab.startAt, '시작일', 'wait-date');
      grid.append(
        field('무엇의 안정도인가', stabInput('text', 'text', stab.text, '안정도 이름', ''), 'wf-text'),
        field('시작일 (바꾸면 아직 확인 안 한 날짜를 다시 계산해요)', start, 'wf-dates'),
        field('메모 (조건·보관 위치 등)', stabInput('textarea', 'memo', stab.memo, '안정도 메모', ''), 'wf-memo'),
      );
      grid.querySelectorAll('input[type="text"]').forEach((c) => { c.maxLength = 100; });

      // 확인일 목록: ✓ 체크 + 이름 + 날짜 + 확인 메모 (모두 그 자리에서 고침)
      const checks = make('ul', 'stab-checks');
      [...stab.checks].sort((a, b) => a.date.localeCompare(b.date)).forEach((check) => {
        const cw = checkWhen(check);
        const row = make('li', 'stab-check' + (check.done ? ' done' : '') + (cw.cls === 'overdue' ? ' remind' : ''));
        row.dataset.checkId = check.id;
        const label = stabInput('text', 'label', check.label, '확인 이름', 'stab-label', 'checkField');
        label.maxLength = 40;
        const note = stabInput('text', 'note', check.note, `${check.label} 확인 메모`, 'rem-note', 'checkField');
        note.maxLength = 500;
        note.placeholder = '확인 메모 (색·향·외관·분리…)';
        row.append(
          checkbox(check.done, `${stab.text} ${check.label} 확인`, 'toggle-stab-check'),
          label,
          stabInput('date', 'date', check.date, `${check.label} 날짜`, 'wait-date rem-date', 'checkField'),
          make('span', `sched-when ${cw.cls}`, cw.text),
          note,
          deleteButton(`${check.label} 확인일 삭제`, 'delete-stab-check'),
        );
        checks.append(row);
      });

      // 확인일 추가
      const addCheck = make('form', 'stab-add-check');
      addCheck.dataset.action = 'add-stab-check';
      addCheck.autocomplete = 'off';
      const addLabel = make('input', 'stab-label');
      addLabel.type = 'text';
      addLabel.name = 'label';
      addLabel.maxLength = 40;
      addLabel.placeholder = '예: 6달';
      addLabel.setAttribute('aria-label', '추가할 확인 이름');
      draft(addLabel, `tc:${stab.id}:label`);
      const addDate = make('input', 'wait-date rem-date');
      addDate.type = 'date';
      addDate.name = 'date';
      addDate.setAttribute('aria-label', '추가할 확인 날짜');
      draft(addDate, `tc:${stab.id}:date`);
      const addBtn = make('button', 'wait-quick', '＋ 확인일 추가');
      addBtn.type = 'submit';
      addCheck.append(addLabel, addDate, addBtn);

      const actions = make('div', 'wait-actions');
      const remove = make('button', 'sched-remove', '안정도 삭제');
      remove.type = 'button';
      remove.dataset.action = 'delete-stab';
      actions.append(remove);

      const body = make('div', 'sched-body wait-body stab-body');
      body.append(grid, make('p', 'sched-sub-title', '확인일 (체크하면 확인한 날이 찍혀요)'), checks, addCheck, actions);
      details.append(summary, body);
      item.append(details);
      list.append(item);
    });
    box.append(list);

    // 새 안정도 시험
    const add = make('details', 'wait-new');
    add.dataset.openKey = `sn:${quest.id}`;
    add.open = openEntries.has(add.dataset.openKey);
    add.append(make('summary', '', '🧪 안정도 추가'));
    const form = make('form', 'wait-form stab-form');
    form.dataset.action = 'add-stab';
    form.autocomplete = 'off';
    const g = make('div', 'wait-grid');
    const nameWrap = make('div', 'wait-field wf-text');
    const name = make('input');
    name.type = 'text';
    name.name = 'text';
    name.id = `sn-${quest.id}-text`;
    name.maxLength = 100;
    name.placeholder = '예: 시안 B 안정도, ○○ 샴푸 부향 안정도';
    draft(name, `sn:${quest.id}:text`);
    const nameLab = make('label', '', '무엇의 안정도인가');
    nameLab.htmlFor = name.id;
    nameWrap.append(nameLab, name);
    const startWrap = make('div', 'wait-field wf-dates');
    const st = make('input', 'wait-date');
    st.type = 'date';
    st.name = 'startAt';
    st.id = `sn-${quest.id}-start`;
    st.value = currentDay();
    draft(st, `sn:${quest.id}:startAt`);
    const stLab = make('label', '', '시작일');
    stLab.htmlFor = st.id;
    startWrap.append(stLab, st);
    g.append(nameWrap, startWrap);
    const hint = make('p', 'stab-hint', '시작하면 1·3·5·7일차, 2·3·4주, 2·3달 확인일이 저절로 생겨요 (1일차 = 시작 다음 날). 날짜는 나중에 고칠 수 있어요.');
    const submit = make('button', 'pixel-btn wait-submit', '🧪 안정도 시작');
    submit.type = 'submit';
    form.append(g, hint, submit);
    add.append(form);
    box.append(add);
    return box;
  }

  // 안정도 칸을 고치는 동안: 요약 줄·리마인드·달력만 바꾼다
  function refreshStab(quest, stabId) {
    const stab = quest.stabs.find((t) => t.id === stabId);
    const item = document.querySelector(`.quest[data-id="${quest.id}"] .stab[data-stab-id="${stabId}"]`);
    if (stab && item) {
      stabSummary(stab, item.querySelector('.stab-summary'));
      item.querySelectorAll('.stab-check').forEach((row) => {
        const check = stab.checks.find((c) => c.id === row.dataset.checkId);
        if (!check) return;
        const date = row.querySelector('[data-check-field="date"]');
        if (date && document.activeElement !== date) date.value = check.date;
        const cw = checkWhen(check);
        const tag = row.querySelector('.sched-when');
        tag.className = `sched-when ${cw.cls}`;
        tag.textContent = cw.text;
      });
      const head = item.closest('.stabs')?.querySelector(':scope > .stabs-summary');
      if (head) stabsHead(quest, head);
    }
    const all = store.getState().quests;
    renderReminders(all);
    renderCalendar(all);
  }

  // 대기 글자·날짜를 고치는 동안: 입력창은 그대로 두고 요약 줄·리마인드·달력만 바꾼다
  function refreshWait(quest, waitId) {
    const wait = quest.waits.find((w) => w.id === waitId);
    const item = document.querySelector(`.quest[data-id="${quest.id}"] .wait[data-wait-id="${waitId}"]`);
    if (wait && item) {
      waitSummary(wait, item.querySelector('.wait-summary'));
      item.classList.toggle('remind', !!waitWhen(wait).remind);
      const exp = item.querySelector('[data-wait-field="expectedAt"]');
      if (exp && document.activeElement !== exp) exp.value = wait.expectedAt;
      const head = item.closest('.waits')?.querySelector(':scope > .waits-summary');
      if (head) waitsHead(quest, head);
      item.querySelectorAll('.wait-quick[data-days]').forEach((b) => {
        b.title = `요청일(${dateUtil.formatKey(wait.requestedAt)})로부터 ${b.textContent.slice(1)}`;
      });
    }
    const all = store.getState().quests;
    renderReminders(all);
    renderCalendar(all);
  }

  // 보드 맨 위 🔔 리마인드 줄: 예상일이 오늘이거나 지난 대기만 (없으면 숨김)
  // 보드 맨 위 🔔 리마인드 줄: 예상일이 오늘이거나 지난 대기 + 확인할 날이 된 안정도 (없으면 숨김)
  function renderReminders(all) {
    const today = dateUtil.key();
    const items = dueWaits(all, today).map(({ quest, wait }) => ({
      quest, date: wait.expectedAt, action: 'goto-wait', id: ['waitId', wait.id],
      text: `⏳ ${wait.text}`, meta: wait.place.trim(),
    }));
    all.forEach((quest) => quest.stabs.forEach((stab) => {
      const st = stabState(stab, today);
      if (!st.due.length) return;
      items.push({
        quest, date: st.due[0].date, action: 'goto-stab', id: ['stabId', stab.id],
        text: `🧪 ${stab.text}`, meta: `${st.due.map((c) => c.label).join('·')} 확인`,
      });
    }));
    items.sort((x, y) => x.date.localeCompare(y.date));
    el.remind.hidden = !items.length;
    if (!items.length) return;
    const list = make('span', 'remind-list');
    items.forEach((it) => {
      const btn = make('button', 'remind-item');
      btn.type = 'button';
      btn.dataset.action = it.action;
      btn.dataset.questId = it.quest.id;
      btn.dataset[it.id[0]] = it.id[1];
      const late = dateUtil.daysBetween(it.date, today);
      btn.append(
        make('span', 'remind-text', it.text),
        make('span', 'remind-meta', [it.meta, late ? `${late}일 지남` : '오늘'].filter(Boolean).join(' · ')),
      );
      btn.title = `${it.quest.text} — 카드에서 열기`;
      list.append(btn);
    });
    el.remind.replaceChildren(make('span', 'remind-title', `🔔 리마인드 ${items.length}건`), list);
  }

  function renderStory(quest, day) {
    const done = quest.steps.filter((s) => s.done).length;
    const total = quest.steps.length;
    const percent = quest.completed ? 100 : total ? Math.round((done / total) * 100) : 0;

    const li = make('li', 'quest story' + (quest.completed ? ' completed' : ''));
    li.dataset.id = quest.id;

    const head = make('div', 'story-head');
    const title = make('div', 'story-title');
    title.append(pixel.svg('flag', 16), make('span', 'quest-text', quest.text));
    head.append(
      checkbox(quest.completed, `${quest.text} 퀘스트 완료`, 'toggle-quest'),
      title,
      waitButton(quest),
      stabButton(quest),
      deleteButton(`${quest.text} 퀘스트 삭제`, 'delete-quest'),
    );

    const meta = make('div', 'story-meta');
    meta.append(
      make('span', 'story-day', `${dateUtil.daysBetween(dateUtil.dayOf(quest.createdAt), day) + 1}일째`),
      make('span', 'story-ratio', total ? `목표 ${done}/${total}` : '세부 목표 없음'),
    );
    const track = make('div', 'pixel-track small');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', `${quest.text} 진행률`);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(percent));
    const bar = make('div', 'pixel-bar story-bar');
    bar.style.width = percent + '%';
    track.append(bar);

    const steps = make('ul', 'steps');
    quest.steps.forEach((step) => {
      const s = make('li', 'step' + (step.done ? ' done' : ''));
      s.dataset.stepId = step.id;
      s.append(
        checkbox(step.done, `${step.text} 완료`, 'toggle-step'),
        make('span', 'step-text', step.text),
        editButton(`${step.text} 수정`, 'edit-step'),
        deleteButton(`${step.text} 삭제`, 'delete-step'),
      );
      steps.append(s);
    });

    const form = make('form', 'step-form');
    form.dataset.action = 'add-step';
    form.autocomplete = 'off';
    const input = make('input');
    input.type = 'text';
    input.maxLength = 100;
    input.placeholder = '+ 세부 목표 추가';
    draft(input, `step:${quest.id}`);
    input.setAttribute('aria-label', `${quest.text}에 세부 목표 추가`);
    form.append(input);

    li.append(head);
    const line = journalLine(quest);
    if (line) li.append(line);
    li.append(meta, track, renderJournal(quest));
    if (quest.schedule.length) li.append(renderSchedule(quest));
    const waits = renderWaits(quest);
    if (waits) li.append(waits);
    const stabs = renderStabs(quest);
    if (stabs) li.append(stabs);
    li.append(steps);
    if (!quest.completed) li.append(form);
    if (quest.completed) {
      const stamp = make('div', 'stamp');
      stamp.append(pixel.svg('star', 14), make('span', '', 'CLEAR'));
      li.append(stamp);
    }
    return li;
  }

  function questColors(story) {
    const colors = new Map();
    [...story].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .forEach((q, i) => colors.set(q.id, QUEST_COLORS[i % QUEST_COLORS.length]));
    return colors;
  }

  // ---- 📅 업무 달력 (대시보드 맨 위) ----
  // 날짜별로 모은다: 오늘의 노동(마감일, 없으면 수주일) · 스토리 일정 · 대기 예상일 · 안정도 확인일
  const KIND_ORDER = { daily: 0, entry: 1, wait: 2, stab: 3 };
  function calendarItems(all, colors, today) {
    const byDate = new Map();
    const add = (date, item) => {
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push(item);
    };
    all.forEach((quest) => {
      const color = colors.get(quest.id) || 'var(--line)';
      if (quest.type === 'daily') {
        const date = quest.due ? quest.due.split('T')[0] : dateUtil.dayOf(quest.createdAt);
        add(date, {
          kind: 'daily', quest, color, done: quest.completed, text: quest.text,
          when: quest.completed ? { text: '✓ 완료', cls: 'done' }
            : quest.due ? { text: `⏰ ${dateUtil.dueLabel(quest.due).text}`, cls: dateUtil.dueLabel(quest.due).overdue ? 'overdue' : '' }
              : { text: '수주', cls: '' },
          target: { action: 'goto-quest' },
        });
      }
      quest.schedule.forEach((entry) => add(entry.date, {
        kind: 'entry', quest, color, done: entry.done, text: entry.text, when: entryWhen(entry, today),
        extra: [entry.steps.length ? `세부 ${entry.steps.filter((x) => x.done).length}/${entry.steps.length}` : '', entry.memo.trim() ? `📝 ${entry.memo.trim().split('\n')[0]}` : ''],
        target: { action: 'goto-entry', entryId: entry.id },
      }));
      quest.waits.forEach((wait) => {
        if (!wait.expectedAt) return;
        add(wait.expectedAt, {
          kind: 'wait', quest, color, done: !!wait.receivedAt, text: `⏳ ${wait.text}`, when: waitWhen(wait, today),
          extra: [wait.place.trim() && `📮 ${wait.place.trim()}`, wait.waiter.trim() && `🙋 ${wait.waiter.trim()}`],
          target: { action: 'goto-wait', waitId: wait.id },
        });
      });
      quest.stabs.forEach((stab) => stab.checks.forEach((check) => add(check.date, {
        kind: 'stab', quest, color, done: check.done, text: `🧪 ${stab.text} · ${check.label}`, when: checkWhen(check, today),
        extra: [check.note.trim() && `📝 ${check.note.trim()}`],
        target: { action: 'goto-stab', stabId: stab.id },
      })));
    });
    byDate.forEach((list) => list.sort((x, y) => KIND_ORDER[x.kind] - KIND_ORDER[y.kind] || Number(x.done) - Number(y.done)));
    return byDate;
  }

  function setTarget(btn, item) {
    btn.dataset.action = item.target.action;
    btn.dataset.questId = item.quest.id;
    if (item.target.entryId) btn.dataset.entryId = item.target.entryId;
    if (item.target.waitId) btn.dataset.waitId = item.target.waitId;
    if (item.target.stabId) btn.dataset.stabId = item.target.stabId;
  }

  function renderCalendar(all) {
    const story = all.filter((q) => q.type === 'story');
    const colors = questColors(story);
    const today = dateUtil.key();
    const byDate = calendarItems(all, colors, today);

    const year = cal.month.getFullYear();
    const month = cal.month.getMonth();
    el.calTitle.textContent = `${year}년 ${month + 1}월`;

    // 일요일부터 시작하는 6주 격자. 칸마다 그날 일을 작은 꼬리표로 (최대 3개 + 나머지 수)
    const start = new Date(year, month, 1 - cal.month.getDay());
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = dateUtil.key(d);
      const items = byDate.get(key) || [];
      const btn = make('button', 'cal-day');
      btn.type = 'button';
      btn.dataset.action = 'cal-pick';
      btn.dataset.date = key;
      if (d.getMonth() !== month) btn.classList.add('outside');
      if (d.getDay() === 0) btn.classList.add('sun');
      if (d.getDay() === 6) btn.classList.add('sat');
      if (key === today) btn.classList.add('today');
      if (key === cal.selected) btn.classList.add('selected');
      btn.setAttribute('aria-pressed', String(key === cal.selected));
      btn.setAttribute('aria-label', `${dateUtil.formatKey(key)}${items.length ? `, 할 일 ${items.length}개` : ''}`);
      btn.append(make('span', 'cal-num', String(d.getDate())));
      if (items.length) {
        const chips = make('span', 'cal-chips');
        items.slice(0, 3).forEach((it) => {
          const chip = make('span', `cal-chip chip-${it.kind}` + (it.done ? ' done' : '') + (it.when?.cls === 'overdue' ? ' late' : ''));
          if (it.kind === 'entry') chip.append(pixel.svg('bear', 12, { F: it.color }));
          if (it.kind === 'daily') chip.append(pixel.svg(it.quest.difficulty === 'hunt' ? 'sword' : 'sprout', 10));
          chip.append(make('span', 'cal-chip-text', it.text));
          chips.append(chip);
        });
        if (items.length > 3) chips.append(make('span', 'cal-more', `+${items.length - 3}`));
        btn.append(chips);
      }
      cells.push(btn);
    }
    el.calDays.replaceChildren(...cells);

    // 선택한 날의 일: 누르면 카드의 그 자리로 이동해 펼친다 (체크는 카드에서)
    const items = byDate.get(cal.selected) || [];
    el.calDayTitle.textContent = `${dateUtil.formatKey(cal.selected)} 할 일`;
    const KIND_LABEL = { daily: '오늘의 노동', entry: '스토리 일정', wait: '대기', stab: '안정도' };
    el.calEntries.replaceChildren(...items.map((it) => {
      const li = make('li', `cal-entry cal-${it.kind}-entry` + (it.done ? ' done' : ''));
      const btn = make('button', 'cal-entry-btn');
      btn.type = 'button';
      setTarget(btn, it);
      const line = make('span', 'cal-entry-line');
      line.append(make('span', `cal-kind kind-${it.kind}`, KIND_LABEL[it.kind]), make('span', 'entry-text', it.text));
      if (it.when) line.append(make('span', `sched-when ${it.when.cls}`, it.when.text));
      btn.append(line);
      if (it.kind !== 'daily') {
        const tag = make('span', 'entry-quest', it.quest.text);
        tag.style.setProperty('--quest', it.color);
        btn.append(tag);
      }
      const extra = (it.extra || []).filter(Boolean);
      if (extra.length) {
        const ex = make('span', 'cal-entry-extra');
        extra.forEach((t) => ex.append(make('span', 'cal-entry-memo', t)));
        btn.append(ex);
      }
      btn.setAttribute('aria-label', `${KIND_LABEL[it.kind]}: ${it.text}${it.when ? ` (${it.when.text})` : ''} — 카드에서 열기`);
      li.append(btn);
      return li;
    }));
    el.calEmpty.hidden = items.length > 0;
    el.calEmpty.textContent = '이 날 기록된 일이 없어요. 아래에서 이 날 할 일을 적을 수 있어요.';

    // 이 날 할 일 적기: 오늘의 노동(이 날 수주) 또는 진행 중인 스토리 퀘스트의 일정 (바뀔 때만 다시 그려 선택 유지)
    const active = story.filter((q) => !q.completed);
    const signature = active.map((q) => q.id + q.text).join('|');
    if (el.entryQuest.dataset.signature !== signature) {
      const previous = el.entryQuest.value;
      const daily = make('option', '', '🌱 오늘의 노동 (이 날 수주)');
      daily.value = '__daily__';
      el.entryQuest.replaceChildren(daily, ...active.map((q) => {
        const opt = make('option', '', `🚩 ${q.text} 일정`);
        opt.value = q.id;
        return opt;
      }));
      if ([...el.entryQuest.options].some((o) => o.value === previous)) el.entryQuest.value = previous;
      el.entryQuest.dataset.signature = signature;
    }
  }

  // 보고 있는 날짜. null이면 '오늘'을 따라간다 (자정이 지나면 저절로 다음 날)
  let viewDay = null;
  const currentDay = () => viewDay ?? dateUtil.key();
  function setDay(key) {
    viewDay = key && key !== dateUtil.key() ? key : null;
  }

  // 오늘 보드 아래: 앞날로 미리 적어 둔 퀘스트 (오늘의 노동·스토리 퀘스트 모두)
  function renderUpcoming(all, today) {
    const ahead = all.filter((q) => !q.completed && dateUtil.dayOf(q.createdAt) > today);
    el.upcoming.hidden = !ahead.length;
    if (!ahead.length) return;
    const days = [...new Set(ahead.map((q) => dateUtil.dayOf(q.createdAt)))].sort();
    el.upcoming.dataset.date = days[0];
    el.upcoming.textContent = `📅 앞으로 예정된 일 ${ahead.length}건 · ${days.slice(0, 3).map(dateUtil.shortKey).join(', ')}${days.length > 3 ? ' …' : ''}`;
  }

  // ---- 쓰던 글 지키기 ----
  // 카드 안 입력칸(세부 목표·대기 추가 등)은 다시 그리면 새로 만들어진다.
  // 저장 전 글(초안)을 data-draft 열쇠로 기억해 두었다가 다시 그린 뒤 채워 넣는다.
  // 탭을 새로 열거나 새로고침해도 남도록 이 탭의 sessionStorage 에도 둔다.
  const DRAFT_KEY = 'todayTodo.v1.drafts';
  const drafts = new Map((() => {
    try { return Object.entries(JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '{}')); } catch { return []; }
  })());
  function keepDrafts() {
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(Object.fromEntries(drafts))); } catch {}
  }
  function setDraft(key, value) {
    if (value) drafts.set(key, value); else drafts.delete(key);
    keepDrafts();
  }
  // 열쇠가 prefix 로 시작하는 초안을 지운다 (제출에 성공했을 때)
  function clearDrafts(prefix) {
    [...drafts.keys()].filter((k) => k.startsWith(prefix)).forEach((k) => drafts.delete(k));
    keepDrafts();
  }
  function draft(control, key) {
    control.dataset.draft = key;
    if (drafts.has(key)) control.value = drafts.get(key);
    return control;
  }

  // 지금 보드 안에서 글을 쓰는 중인가 (글자 칸에 커서가 있거나 그 자리 수정 중)
  function typing() {
    const a = document.activeElement;
    if (document.querySelector('#board .step-edit')) return true;
    return !!a && !!a.closest('#board')
      && a.matches('textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])');
  }

  // 바깥에서 온 변경(다른 컴퓨터·다른 탭·1분 시계)은 쓰는 동안 미뤘다가 칸을 벗어나면 그린다
  let pending = false;
  document.addEventListener('focusout', () => setTimeout(() => {
    if (pending && !typing()) render(store.getState());
  }, 0));

  function render(state, { background = false } = {}) {
    if (background && typing()) { pending = true; return; }
    pending = false;
    // 다시 그린 뒤 커서를 같은 칸, 같은 자리로 돌려놓는다
    const active = document.activeElement;
    const again = active && active.closest('#board') && (active.dataset.draft
      ? `[data-draft="${CSS.escape(active.dataset.draft)}"]` : active.id ? `#${CSS.escape(active.id)}` : null);
    let range = null;
    try { range = again ? [active.selectionStart, active.selectionEnd] : null; } catch {}
    paint(state);
    if (!again || document.activeElement === active) return;
    const back = document.querySelector(again);
    if (!back) return;
    back.focus({ preventScroll: true });
    try { if (range && range[0] != null) back.setSelectionRange(range[0], range[1]); } catch {}
  }

  function paint(state) {
    const day = currentDay();
    const today = dateUtil.key();
    const isToday = day === today;
    const onBoard = daybook.quests(state.quests, day);
    const daily = onBoard.filter((q) => q.type === 'daily');
    const story = onBoard.filter((q) => q.type === 'story');
    const dailyDone = daily.filter((q) => q.completed).length;
    const percent = daily.length ? Math.round((dailyDone / daily.length) * 100) : 0;

    el.warning.hidden = storage.isAvailable();
    el.today.textContent = isToday ? dateUtil.formatToday()
      : `${dateUtil.formatKey(day)} · ${day < today ? '지난 날' : '앞날'}`;
    el.dayPicker.value = day;
    el.dayToday.disabled = isToday;
    el.pastBanner.hidden = isToday;
    el.pastBanner.classList.toggle('future', day > today);
    el.pastBannerText.textContent = day < today
      ? `📖 ${dateUtil.formatKey(day)} 보드예요. 여기서 적는 일은 이 날 수주한 것으로, 체크는 이 날 끝낸 것으로 기록돼요.`
      : `🗓️ ${dateUtil.formatKey(day)} 보드예요. 미리 적어 둔 일은 이 날부터 보드에 나타나요.`;

    el.dailyCount.textContent = `${dailyDone} / ${daily.length}`;
    el.dailyBar.style.width = percent + '%';
    el.dailyTrack.setAttribute('aria-valuenow', String(percent));
    el.dailyList.replaceChildren(...daily.map((q) => renderDaily(q, day)));
    el.dailyEmpty.hidden = daily.length > 0;
    el.dailyEmpty.textContent = isToday ? '게시판이 비어 있어요. 오늘의 노동을 받아 볼까요?'
      : day < today ? '이 날은 기록된 노동이 없어요. 빠뜨린 일이 있으면 적어 두세요.'
        : '이 날 할 일을 미리 적어 둘 수 있어요.';
    el.dailyClear.hidden = !(daily.length > 0 && dailyDone === daily.length);
    if (isToday) renderUpcoming(state.quests, today);
    else el.upcoming.hidden = true;

    const storyActive = story.filter((q) => !q.completed).length;
    el.storyCount.textContent = `진행 중 ${storyActive}`;
    el.storyList.replaceChildren(...story.map((q) => renderStory(q, day)));
    el.storyEmpty.hidden = story.length > 0;
    el.storyEmpty.textContent = isToday ? '아직 시작한 스토리 퀘스트가 없어요.' : '이 날 진행 중인 스토리 퀘스트가 없어요.';
    // 달력은 끝난 퀘스트의 일정까지 전부 보여 준다 (중요한 날짜는 사라지지 않게)
    renderCalendar(state.quests);
    renderReminders(state.quests);
  }

  return {
    render,
    calendar,
    currentDay,
    setDay,
    shiftDay(n) {
      const d = dateUtil.fromKey(currentDay());
      d.setDate(d.getDate() + n);
      setDay(dateUtil.key(d));
    },
    setEntryOpen(id, open) {
      if (id.startsWith('wl:')) return setWaitsOpen(id.slice(3), open);
      if (id.startsWith('sl:')) return setWaitsOpen(`s:${id.slice(3)}`, open);
      if (open) openEntries.add(id); else openEntries.delete(id);
    },
    setDraft,
    clearDrafts,
    journalFields,
    refreshJournalMeta,
    refreshWait,
    refreshStab,
    addDays,
  };
})();

// ---------- critters ----------
// 보드 가장자리를 둘러싼 캐릭터들. 한 번에 한 명씩 말풍선을 띄운다.
const critters = (() => {
  const SHOW_MS = 50_000;   // 자동 말풍선 유지 시간 = 다음 캐릭터로 바뀌는 간격
  const CLICK_MS = 10_000;  // 클릭해서 띄운 말풍선 유지 시간
  const FIRST_MS = 3_000;   // 첫 말풍선은 금방 띄워 준다

  const CAST = [
    { id: 'chiikawa', name: '치이카와', line: '시러~ 시이러~~' },
    { id: 'hachiware', name: '하치와레', line: '어떻게든 되어라~!' },
    { id: 'usagi', name: '우사기', line: '우라 야하야하' },
    { id: 'armor', name: '갑옷씨', line: '아이고~!' },
    { id: 'shisa', name: '시사', line: '샤부넴!' },
    { id: 'kurimanju', name: '쿠리만주', line: '키야아~~!!!' },
    { id: 'momonga', name: '모몽가', line: '상냥하게 까서 내 입에 쏘옥 넣어라!' },
    { id: 'kani', name: '카니', line: '활짝~~' },
    { id: 'rakko', name: '랏코', line: '(한정판 딸기 디저트가) 온다.' },
  ];

  // 하치와레 맞은편(아래 가운데)에 번갈아 놓이는 오브제.
  // 퀘스트 상태에 따라 그림과 대사가 바뀐다.
  const PROPS = [
    {
      name: '풀숲',
      look(quests) {
        const weeds = quests.filter((q) => q.type === 'daily' && q.difficulty === 'weed');
        const left = weeds.filter((q) => !q.completed).length;
        if (!weeds.length) return { art: 'weeds2', line: '오늘은 풀뽑기가 없어요. 풀이 무성해~' };
        if (!left) return { art: 'weeds0', line: '풀 다 뽑았다!' };
        return { art: left / weeds.length > 0.5 ? 'weeds2' : 'weeds1', line: `풀뽑기 ${left}개 남았어` };
      },
    },
    {
      name: '노동 게시판',
      look(quests) {
        const open = quests.filter((q) => !q.completed).length;
        return {
          art: `board${Math.min(open, 4)}`,
          line: open ? `남은 노동 ${open}건` : '오늘 일거리는 끝!',
        };
      },
    },
    {
      name: '맥주',
      look(quests) {
        const daily = quests.filter((q) => q.type === 'daily');
        return daily.length && daily.every((q) => q.completed)
          ? { art: 'beer', line: '노동 뒤의 한 잔! 키야아~' }
          : { art: 'beer', line: '노동이 끝나면 이 한 잔이 기다려요…' };
      },
    },
    {
      name: '라멘',
      look: () => ({ art: 'ramen', line: '라멘 한 그릇 어때? 후루룩' }),
    },
  ];

  // 자리
  // - 위·아래(top/bottom): 보드 가장자리의 몇 % 지점(at)에 걸터앉는다. dy로 높낮이를 조금씩 달리해 일직선이 되지 않게.
  // - 옆(left/right): 보드 옆 레일에 order 순서로 서서, 스크롤하면 화면을 따라 내려온다 (보드가 길어도 어정쩡하게 뜨지 않게).
  //   dx로 레일 안에서 살짝 비켜 선다.
  const RING_WIDE = [
    { side: 'top', at: 16, dy: 6 }, { side: 'top', at: 50, dy: -5 }, { side: 'top', at: 84, dy: 3 },
    { side: 'right', order: 0, dx: -6 }, { side: 'right', order: 1, dx: 8 },
    { side: 'bottom', at: 76, dy: -4 }, { side: 'bottom', at: 24, dy: 5 },
    { side: 'left', order: 1, dx: -6 }, { side: 'left', order: 0, dx: 7 },
  ];
  // 좁은 화면에서는 좌우 여백이 없으니 위·아래 두 줄로 (아래 가운데는 오브제 자리)
  const RING_NARROW = [
    { side: 'top', at: 10, dy: 3 }, { side: 'top', at: 30, dy: -3 }, { side: 'top', at: 50, dy: 4 },
    { side: 'top', at: 70, dy: -2 }, { side: 'top', at: 90, dy: 3 },
    { side: 'bottom', at: 90, dy: -3 }, { side: 'bottom', at: 70, dy: 3 },
    { side: 'bottom', at: 30, dy: -3 }, { side: 'bottom', at: 10, dy: 2 },
  ];
  const PROP_SLOT = { side: 'bottom', at: 50, dy: 0 };

  const nodes = [];
  const hideTimers = new Map();
  let lastIndex = -1;
  let prop = null;          // { node, art, bubble }
  let propIndex = -1;
  let quests = [];

  let stageEl = null;
  const rails = {};         // { left, right }: 레일 안의 sticky 상자

  // 위·아래 가장자리에 걸터앉히기
  function placeEdge(node, slot) {
    stageEl.append(node);
    node.classList.remove('in-rail');
    node.dataset.side = slot.side;
    node.style.left = `${slot.at}%`;
    const edge = slot.side === 'top' ? 'var(--edge)' : '(100% - var(--edge))';
    node.style.top = `calc(${edge} + ${slot.dy || 0}px)`;
    node.style.removeProperty('--dx');
    // 말풍선은 보드 바깥쪽 여백으로 펼친다
    node.dataset.bubble = slot.at < 55 ? 'right' : 'left';
  }

  // 옆 레일에 세우기 (append 순서 = 위에서부터)
  function placeRail(node, slot) {
    rails[slot.side].append(node);
    node.classList.add('in-rail');
    node.dataset.side = slot.side;
    node.style.left = '';
    node.style.top = '';
    node.style.setProperty('--dx', `${slot.dx || 0}px`);
    node.dataset.bubble = slot.side === 'left' ? 'up-right' : 'up-left';
  }

  function layout(narrow) {
    const ring = narrow ? RING_NARROW : RING_WIDE;
    const sideSlots = [];
    ring.forEach((slot, i) => {
      if (slot.side === 'top' || slot.side === 'bottom') placeEdge(nodes[i], slot);
      else sideSlots.push([slot, nodes[i]]);
    });
    sideSlots.sort((a, b) => a[0].order - b[0].order).forEach(([slot, node]) => placeRail(node, slot));
    placeEdge(prop.node, PROP_SLOT);
  }

  function show(node, ms = CLICK_MS) {
    clearTimeout(hideTimers.get(node));
    node.classList.add('talking');
    hideTimers.set(node, setTimeout(() => node.classList.remove('talking'), ms));
  }

  function hide(node) {
    clearTimeout(hideTimers.get(node));
    node.classList.remove('talking');
  }

  function pickNext() {
    let i;
    do { i = Math.floor(Math.random() * CAST.length); } while (i === lastIndex && CAST.length > 1);
    lastIndex = i;
    return i;
  }

  // 지금 오브제를 퀘스트 상태에 맞게 다시 그린다
  function renderProp() {
    if (propIndex < 0) return;
    const p = PROPS[propIndex];
    const { art, line } = p.look(quests);
    if (prop.art !== art) {
      prop.node.querySelector('svg')?.remove();
      prop.node.prepend(pixel.svg(art, 48));
      prop.art = art;
    }
    prop.node.title = p.name;
    prop.node.setAttribute('aria-label', `${p.name}: ${line}`);
    prop.bubble.textContent = line;
  }

  function nextProp() {
    propIndex = (propIndex + 1) % PROPS.length;
    prop.node.hidden = false;
    prop.node.classList.remove('talking');
    prop.node.classList.remove('appear');
    void prop.node.offsetWidth; // 등장 애니메이션 재시작
    prop.node.classList.add('appear');
    renderProp();
  }

  // 50초마다 말하는 캐릭터가 바뀌고, 그 순간 오브제도 다음 것으로 바뀐다
  function cycle() {
    if (lastIndex >= 0) hide(nodes[lastIndex]);
    show(nodes[pickNext()], SHOW_MS);
    nextProp();
    setTimeout(cycle, SHOW_MS);
  }

  function update(state) {
    // 오브제는 늘 오늘의 보드 기준 (지난 기록을 보고 있어도)
    quests = daybook.quests(state.quests, dateUtil.key());
    renderProp();
  }

  function bubbleOf(text) {
    const bubble = document.createElement('span');
    bubble.className = 'bubble';
    bubble.setAttribute('aria-hidden', 'true');
    bubble.textContent = text;
    return bubble;
  }

  function mount(stage) {
    stageEl = stage;
    ['left', 'right'].forEach((side) => {
      const rail = document.createElement('div');
      rail.className = `rail rail-${side}`;
      const inner = document.createElement('div');
      inner.className = 'rail-inner';
      rail.append(inner);
      stage.append(rail);
      rails[side] = inner;
    });

    CAST.forEach((c, i) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'critter';
      node.title = c.name;
      node.setAttribute('aria-label', `${c.name}: ${c.line}`);
      node.style.setProperty('--delay', `${(i * 0.37) % 1.2}s`);
      node.append(pixel.svg(c.id, 48), bubbleOf(c.line));
      // 클릭하면 바로 그 캐릭터의 말버릇을 들려준다 (자동 순서와는 별개)
      node.addEventListener('click', () => show(node));
      stage.append(node);
      nodes.push(node);
    });

    // 오브제는 첫 말풍선과 함께 등장한다
    const propNode = document.createElement('button');
    propNode.type = 'button';
    propNode.className = 'critter prop';
    propNode.hidden = true;
    prop = { node: propNode, art: null, bubble: bubbleOf('') };
    propNode.append(prop.bubble);
    propNode.addEventListener('click', () => show(propNode));
    stage.append(propNode);

    const narrow = window.matchMedia('(max-width: 699px)');
    layout(narrow.matches);
    narrow.addEventListener('change', (e) => layout(e.matches));

    setTimeout(cycle, FIRST_MS);
  }

  return { mount, update };
})();

// ---------- theme ----------
// 계절 테마. <html data-theme="...">로 색을 바꾸고, 테마마다 배경 장면을 붙인다.
// 고른 테마는 이 브라우저에만 기억한다.
const theme = (() => {
  const KEY = 'todayTodo.v1.theme';
  const THEMES = [
    { id: 'default', label: '기본' },
    { id: 'christmas', label: '🎄 크리스마스' },
  ];
  const SNOWFLAKES = 48;
  let scene = [];

  function load() {
    try { return localStorage.getItem(KEY) || 'default'; } catch { return 'default'; }
  }

  function save(id) {
    try { localStorage.setItem(KEY, id); } catch {}
  }

  // 쌓인 눈의 물결 무늬 한 칸 (32x10 도트) → 가로로 반복할 배경 그림
  function snowWave() {
    const w = 32;
    const h = 10;
    let rects = '';
    for (let x = 0; x < w; x++) {
      const top = Math.round(4 - 3 * Math.sin((2 * Math.PI * x) / w));
      for (let y = top; y < h; y++) {
        const fill = y === top ? '%2393c0e8' : y === top + 1 ? '%23e6f1fb' : '%23ffffff';
        rects += `<rect x='${x}' y='${y}' width='1' height='1' fill='${fill}'/>`;
      }
    }
    return `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' shape-rendering='crispEdges'>${rects}</svg>")`;
  }

  function christmas() {
    const wave = snowWave();

    // 뒤쪽 장면 (보드 뒤에 깔린다): 창 높이만 한 트리 → 그 밑동을 덮는 쌓인 눈 → 눈 위의 선물 더미
    const back = document.createElement('div');
    back.className = 'xmas-back';
    back.setAttribute('aria-hidden', 'true');
    const tree = pixel.svg('xmasTree', 240);
    tree.classList.add('xmas-tree');
    const ground = document.createElement('div');
    ground.className = 'xmas-ground';
    ground.style.setProperty('--snow-wave', wave);
    const gifts = pixel.svg('xmasGifts', 230);
    gifts.classList.add('xmas-gifts');
    back.append(tree, ground, gifts);

    // 앞쪽: 송송 내리는 눈 (클릭은 그대로 아래로 통과)
    const snow = document.createElement('div');
    snow.className = 'xmas-snow';
    snow.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < SNOWFLAKES; i++) {
      const flake = document.createElement('span');
      flake.className = 'flake';
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.animationDuration = `${9 + Math.random() * 10}s`;
      flake.style.animationDelay = `${-Math.random() * 19}s`;
      flake.style.setProperty('--sway', `${(Math.random() < 0.5 ? -1 : 1) * (10 + Math.random() * 24)}px`);
      flake.append(pixel.svg('snowflake', [8, 10, 14][i % 3]));
      snow.append(flake);
    }
    return [back, snow];
  }

  function apply(id) {
    if (!THEMES.some((t) => t.id === id)) id = 'default';
    document.documentElement.dataset.theme = id;
    scene.forEach((el) => el.remove());
    scene = id === 'christmas' ? christmas() : [];
    document.body.append(...scene);
    document.querySelectorAll('[data-theme-id]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.themeId === id));
    });
  }

  function mount(picker) {
    picker.append(...THEMES.map((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-btn';
      btn.dataset.themeId = t.id;
      btn.textContent = t.label;
      return btn;
    }));
    picker.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-theme-id]');
      if (!btn) return;
      save(btn.dataset.themeId);
      apply(btn.dataset.themeId);
    });
    apply(load());
  }

  return { mount };
})();

// ---------- search ----------
// 지난 업무 이력 검색. 띄어쓰기로 나눈 낱말이 퀘스트 어딘가에 모두 들어 있으면 찾는다.
const search = (() => {
  const LIMIT = 30;

  // 퀘스트에서 검색할 글자들 (어디서 찾았는지 보여 주려고 이름표를 붙인다)
  function fields(q) {
    const list = [
      { label: '세부사항', text: q.text },
      { label: '구분', text: journal.categoryLabel(q.category) },
      ...journal.FIELDS.map((f) => ({ label: f.label, text: q[f.id] })),
      ...q.steps.map((s) => ({ label: '세부 목표', text: s.text })),
    ];
    q.schedule.forEach((e) => {
      const when = dateUtil.formatKey(e.date);
      list.push({ label: `${when} 일정`, text: e.text, entryId: e.id });
      list.push({ label: `${when} 일정 메모`, text: e.memo, entryId: e.id });
      e.steps.forEach((s) => list.push({ label: `${when} 일정 세부 퀘스트`, text: s.text, entryId: e.id }));
    });
    q.waits.forEach((w) => {
      list.push({ label: '⏳ 대기', text: w.text, waitId: w.id });
      list.push({ label: '⏳ 대기 요청처', text: w.place, waitId: w.id });
      list.push({ label: '⏳ 대기 기다리는 사람', text: w.waiter, waitId: w.id });
      list.push({ label: '⏳ 대기 메모', text: w.memo, waitId: w.id });
      w.steps.forEach((s) => list.push({ label: '⏳ 회신 뒤 할 일', text: s.text, waitId: w.id }));
      w.reminders.forEach((r) => list.push({ label: `🔔 ${dateUtil.shortKey(r.date)} 리마인드`, text: r.note, waitId: w.id }));
    });
    q.stabs.forEach((t) => {
      list.push({ label: '🧪 안정도', text: t.text, stabId: t.id });
      list.push({ label: '🧪 안정도 메모', text: t.memo, stabId: t.id });
      t.checks.forEach((c) => list.push({ label: `🧪 ${c.label} 확인 메모`, text: c.note, stabId: t.id }));
    });
    return list.filter((f) => f.text && f.text.trim());
  }

  function terms(query) {
    return query.toLowerCase().split(/\s+/).filter(Boolean);
  }

  function run(quests, query) {
    const words = terms(query);
    if (!words.length) return [];
    const results = [];
    quests.forEach((q) => {
      const fs = fields(q);
      const hay = fs.map((f) => f.text.toLowerCase()).join('\n');
      if (!words.every((w) => hay.includes(w))) return;
      // 보여 줄 대표 근거: 첫 낱말이 들어 있는 칸 (세부사항이 먼저)
      const hit = fs.find((f) => f.text.toLowerCase().includes(words[0])) || fs[0];
      results.push({ quest: q, hit });
    });
    // 최근에 움직인 일부터
    const last = (q) => q.completedAt || q.createdAt;
    return results.sort((a, b) => last(b.quest).localeCompare(last(a.quest))).slice(0, LIMIT);
  }

  // 찾은 낱말을 <mark>로 감싼 조각 (사용자 글은 textContent로만 넣는다)
  function highlight(text, words) {
    const frag = document.createDocumentFragment();
    const lower = text.toLowerCase();
    let i = 0;
    while (i < text.length) {
      let at = -1;
      let len = 0;
      words.forEach((w) => {
        const j = lower.indexOf(w, i);
        if (j !== -1 && (at === -1 || j < at)) { at = j; len = w.length; }
      });
      if (at === -1) { frag.append(text.slice(i)); break; }
      if (at > i) frag.append(text.slice(i, at));
      const mark = document.createElement('mark');
      mark.textContent = text.slice(at, at + len);
      frag.append(mark);
      i = at + len;
    }
    return frag;
  }

  // 긴 글은 찾은 곳 앞뒤만 잘라 보여 준다
  function snippet(text, word) {
    const flat = text.replace(/\s+/g, ' ');
    const at = Math.max(0, flat.toLowerCase().indexOf(word));
    const start = Math.max(0, at - 20);
    const end = Math.min(flat.length, at + word.length + 40);
    return (start > 0 ? '…' : '') + flat.slice(start, end) + (end < flat.length ? '…' : '');
  }

  return { run, terms, highlight, snippet };
})();

// ---------- exporter ----------
// 오늘의 퀘스트를 업무 일지 양식(.xlsx)으로 뽑는다.
// ExcelJS는 버튼을 누를 때만 불러온다 (평소에는 인터넷 없이 동작).
const exporter = (() => {
  const EXCELJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
  const HEADERS = ['', '업체명', '제품명', '세부사항', '담당 연구원', '담당 BM/영업', '품질보증 담당자', '비고'];
  const WIDTHS = [12, 16, 30, 60, 11, 12, 30, 55];
  const FONT = { name: '맑은 고딕', size: 9 };
  const BORDER = { style: 'thin', color: { argb: 'FF808080' } };
  let loading = null;

  function loadExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    loading = loading || new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = EXCELJS_URL;
      script.onload = () => resolve(window.ExcelJS);
      script.onerror = () => { loading = null; script.remove(); reject(new Error('ExcelJS를 불러오지 못했어요')); };
      document.head.append(script);
    });
    return loading;
  }

  // 담당자 칸은 쉼표로 구분한 이름을 양식처럼 줄바꿈으로
  const people = (v) => v.split(/\s*[,/]\s*/).filter(Boolean).join('\n');

  // 스토리 퀘스트는 그날 한 일이 있을 때만 일지에 넣는다: 그날 일정이 있거나, 그날 시작했거나, 그날 끝냈을 때
  function workedOn(q, dayKey) {
    return q.schedule.some((e) => e.date === dayKey)
      || dateUtil.dayOf(q.createdAt) === dayKey
      || (q.completed && dateUtil.dayOf(q.completedAt || q.createdAt) === dayKey);
  }

  // 일지에 들어갈 줄: 그날의 보드 (그날 남아 있던 노동 + 그날 끝낸 노동 + 그날 한 일이 있는 스토리 퀘스트)
  function collect(quests, dayKey) {
    const byOld = (a, b) => a.createdAt.localeCompare(b.createdAt);
    const onBoard = daybook.quests(quests, dayKey);
    const daily = onBoard.filter((q) => q.type === 'daily').sort(byOld);
    const story = onBoard.filter((q) => q.type === 'story' && workedOn(q, dayKey)).sort(byOld);
    return [...daily, ...story].map((q) => {
      let detail = q.text;
      // 스토리 퀘스트는 오늘 날짜 일정을 세부사항 아래에 덧붙인다
      if (q.type === 'story') {
        q.schedule.filter((e) => e.date === dayKey)
          .forEach((e) => { detail += `\n· ${e.text}${e.done ? ' (완료)' : ''}`; });
      }
      return {
        category: q.category,
        values: [q.company, q.product, detail, people(q.researcher), people(q.bm), people(q.qa), q.note],
      };
    });
  }

  // 줄바꿈된 글이 잘리지 않게 대략적인 줄 높이를 잡는다 (한글은 폭이 넓어 2칸으로 셈)
  function rowHeight(values) {
    const lines = values.map((v, i) => String(v || '').split('\n').reduce((sum, line) => {
      const width = [...line].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
      return sum + Math.max(1, Math.ceil(width / (WIDTHS[i + 1] * 1.1)));
    }, 0));
    return Math.max(15, 12.5 * Math.max(...lines) + 3);
  }

  async function build(quests, dayKey) {
    const ExcelJS = await loadExcelJS();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(dayKey);
    ws.columns = WIDTHS.map((width) => ({ width }));
    ws.addRow(HEADERS);

    const items = collect(quests, dayKey);
    const groups = journal.CATEGORIES.map((c) => ({ label: c.label, minRows: c.minRows, items: items.filter((it) => it.category === c.id) }));
    const loose = items.filter((it) => !it.category);
    if (loose.length) groups.push({ label: '미분류', minRows: 1, items: loose });

    groups.forEach((g) => {
      const first = ws.rowCount + 1;
      const count = Math.max(g.minRows, g.items.length);
      for (let i = 0; i < count; i++) {
        const values = g.items[i]?.values ?? ['', '', '', '', '', '', ''];
        const row = ws.addRow([i === 0 ? g.label.replace(' (', '\n(') : '', ...values]);
        row.height = rowHeight(values);
      }
      if (count > 1) ws.mergeCells(first, 1, first + count - 1, 1);
    });

    ws.eachRow({ includeEmpty: true }, (row, r) => {
      for (let c = 1; c <= HEADERS.length; c++) {
        const cell = row.getCell(c);
        cell.font = r === 1 ? { ...FONT, bold: true } : FONT;
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
        if (r === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
      }
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    return wb.xlsx.writeBuffer();
  }

  async function download(quests, dayKey = dateUtil.key()) {
    const buffer = await build(quests, dayKey);
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const filename = `업무일지_${dayKey}.xlsx`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return filename;
  }

  return { download, build };
})();

// ---------- sync ----------
// Neon DB 와 맞추기. Vercel(또는 npm run dev)로 열면 /api 가 있어 'DB 모드'가 되고,
// python http.server 로 열면 /api 가 없어 지금처럼 브라우저 저장만 쓴다.
// 브라우저 저장(localStorage)은 DB 모드에서도 화면을 빨리 띄우기 위한 사본으로 남는다.
const sync = (() => {
  const SAVE_DELAY = 700;       // 마지막으로 고친 뒤 이만큼 조용하면 서버로 보낸다
  const PULL_EVERY = 90_000;    // 다른 컴퓨터에서 고친 내용 가져오기
  const CHUNK = 400;
  const SYNCED_FLAG = `${storage.KEY}.synced`;

  // local: DB 없음 / loading: 불러오는 중 / server: DB 와 맞추는 중 / locked: 로그인 필요
  let mode = 'local';
  let synced = new Map();       // 서버에 마지막으로 저장된 모습: id → JSON
  let timer = null;
  let inflight = false;
  let dirty = false;
  let retry = 0;

  const el = {
    row: document.getElementById('sync-row'),
    status: document.getElementById('sync-status'),
    logout: document.getElementById('logout-btn'),
    gate: document.getElementById('gate'),
    gateText: document.getElementById('gate-text'),
    form: document.getElementById('login-form'),
    password: document.getElementById('login-password'),
    error: document.getElementById('login-error'),
  };

  const snapshot = (quests) => new Map(quests.map((q) => [q.id, JSON.stringify(q)]));

  function setStatus(kind, text) {
    el.status.dataset.kind = kind;
    el.status.textContent = text;
  }

  function showGate(text, withLogin) {
    el.gate.hidden = false;
    el.gateText.textContent = text;
    el.form.hidden = !withLogin;
    if (withLogin) el.password.focus();
  }

  function locked() {
    mode = 'locked';
    clearTimeout(timer);
    synced = new Map();
    setStatus('locked', '🔒 로그인이 필요해요');
    showGate('🔒 노동 게시판에 들어가려면 비밀번호를 넣어 주세요.', true);
  }

  async function request(method, path, body) {
    const res = await fetch(path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 && path !== '/api/login') {
      locked();
      throw new Error('로그인이 필요해요');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `서버 오류 (${res.status})`);
    return data;
  }

  // 고친 뒤 잠깐 기다렸다가, 서버 사본과 달라진 퀘스트만 보낸다
  function schedule() {
    if (mode !== 'server') return;
    dirty = true;
    setStatus('saving', '☁️ 저장 중…');
    clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
  }

  async function flush() {
    if (mode !== 'server') return;
    if (inflight) { timer = setTimeout(flush, SAVE_DELAY); return; }
    const quests = store.getState().quests;
    const now = snapshot(quests);
    const upserts = quests.filter((q) => synced.get(q.id) !== now.get(q.id));
    const deletes = [...synced.keys()].filter((id) => !now.has(id));
    dirty = false;
    if (!upserts.length && !deletes.length) { setStatus('ok', '☁️ 저장됨'); return; }
    inflight = true;
    try {
      for (let i = 0; i < Math.max(upserts.length, deletes.length); i += CHUNK) {
        const up = upserts.slice(i, i + CHUNK);
        const del = deletes.slice(i, i + CHUNK);
        await request('PUT', '/api/quests', { upserts: up, deletes: del });
        up.forEach((q) => synced.set(q.id, now.get(q.id)));
        del.forEach((id) => synced.delete(id));
      }
      retry = 0;
      if (!dirty) setStatus('ok', '☁️ 저장됨');
    } catch (err) {
      if (mode !== 'server') return;
      dirty = true;
      retry++;
      setStatus('error', `⚠ 저장 실패 · 다시 시도 중 (${err.message})`);
      timer = setTimeout(flush, Math.min(30_000, 2000 * retry));
    } finally {
      inflight = false;
    }
  }

  // 서버 내용을 받아 화면을 바꾼다 (보내지 못한 변경이 있으면 먼저 보낸 뒤에)
  async function pull() {
    if (mode !== 'server' || dirty || inflight) return;
    try {
      const { quests } = await request('GET', '/api/quests');
      if (dirty || inflight) return;
      const next = quests.map(storage.normalize);
      synced = snapshot(next);
      setStatus('ok', '☁️ 저장됨');
      // 바뀐 게 없으면 화면을 건드리지 않는다
      if (JSON.stringify(next) === JSON.stringify(store.getState().quests)) return;
      store.replaceAll(quests, { background: true });
    } catch {}
  }

  async function load() {
    mode = 'loading';
    showGate('☁️ 노동 게시판을 불러오는 중…', false);
    try {
      const { quests } = await request('GET', '/api/quests');
      const local = store.getState().quests;
      let firstSync = false;
      try { firstSync = !localStorage.getItem(SYNCED_FLAG); } catch {}
      if (firstSync && !quests.length && local.length) {
        // 이 브라우저에서 쓰던 퀘스트를 처음으로 DB 에 올릴지 묻는다
        const upload = window.confirm(
          `이 브라우저에 있던 퀘스트 ${local.length}개를 DB(FOR COMPANY TASK)에 올릴까요?\n\n`
          + '취소하면 브라우저 쪽 데이터는 따로 보관해 두고, DB 의 빈 보드로 시작해요.',
        );
        mode = 'server';
        if (upload) {
          synced = new Map();
          schedule();
        } else {
          storage.backup(local, 'local-backup');
          synced = new Map();
          store.replaceAll([]);
        }
      } else {
        mode = 'server';
        synced = snapshot(quests.map(storage.normalize));
        store.replaceAll(quests);
        setStatus('ok', '☁️ 저장됨');
      }
      try { localStorage.setItem(SYNCED_FLAG, '1'); } catch {}
      el.gate.hidden = true;
    } catch (err) {
      if (mode === 'locked') return;
      mode = 'loading';
      showGate(`⚠ DB 에 연결하지 못했어요: ${err.message}\n잠시 뒤 새로고침해 주세요.`, false);
    }
  }

  // 브라우저 저장 모드면 true 를 돌려준다 (백업 버튼은 그때만 보인다)
  async function start() {
    let res;
    try {
      res = await fetch('/api/session', { cache: 'no-store', credentials: 'same-origin' });
    } catch {
      return true; // 파일로 연 경우 등 → 브라우저 저장 모드
    }
    // 404 = python 서버로 열었거나 DB 설정 없이 배포한 '로컬 저장 버전'
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) return true;
    const { authenticated } = await res.json();
    el.row.hidden = false;
    storage.onSave(schedule);
    if (authenticated) await load();
    else locked();

    el.form.addEventListener('submit', async (e) => {
      e.preventDefault();
      el.error.textContent = '';
      try {
        await request('POST', '/api/login', { password: el.password.value });
        el.password.value = '';
        await load();
      } catch (err) {
        el.error.textContent = err.message;
        el.password.select();
      }
    });

    el.logout.addEventListener('click', async () => {
      try { await request('DELETE', '/api/login'); } catch {}
      // 화면과 브라우저 사본에서 업무 데이터를 지운다 (DB 는 그대로)
      locked();
      store.replaceAll([]);
    });

    // 다른 컴퓨터에서 고친 내용: 창으로 돌아올 때와 주기적으로 가져온다
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); });
    setInterval(() => { if (!document.hidden) pull(); }, PULL_EVERY);
    // 닫기 직전에 못 보낸 게 있으면 바로 보낸다
    window.addEventListener('pagehide', () => { if (dirty) flush(); });
  }

  return { start };
})();

// ---------- controller ----------
(() => {
  function shake(form) {
    form.classList.remove('shake');
    void form.offsetWidth; // 애니메이션 재시작
    form.classList.add('shake');
  }

  // 마감 입력 → 'YYYY-MM-DD' 또는 'YYYY-MM-DDTHH:MM'. 시간만 고르면 오늘, 둘 다 비우면 없음
  function readDue(form) {
    const date = form.querySelector('input[name="due-date"]');
    const time = form.querySelector('input[name="due-time"]');
    if (!date || (!date.value && !time.value)) return null;
    const day = date.value || view.currentDay();
    return time.value ? `${day}T${time.value}` : day;
  }

  function clearDue(form) {
    form.querySelectorAll('input[name="due-date"], input[name="due-time"]').forEach((i) => { i.value = ''; });
  }

  // 수주 폼의 일지 정보 칸 채우기
  document.querySelectorAll('[data-journal-slot]').forEach((slot) => {
    slot.append(view.journalFields({}, `new-${slot.dataset.journalSlot}`));
  });

  function readInfo(form) {
    const info = {};
    form.querySelectorAll('.journal-new [data-field]').forEach((c) => { info[c.dataset.field] = c.value; });
    return info;
  }

  // 다음 수주를 위해 업체·제품·담당 BM/영업·비고를 비운다 (구분·담당 연구원·품질보증 담당자는 이어서 쓰는 경우가 많아 남김)
  function clearInfo(form) {
    form.querySelectorAll(['company', 'product', 'bm', 'note'].map((id) => `.journal-new [data-field="${id}"]`).join(', '))
      .forEach((c) => { c.value = ''; });
  }

  // 단기 / 장기 퀘스트 추가 폼
  document.querySelectorAll('.quest-form').forEach((form) => {
    const input = form.querySelector('.form-row input[type="text"]');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const difficulty = form.querySelector('input[name="difficulty"]:checked')?.value;
      if (store.addQuest(form.dataset.type, input.value, difficulty, readDue(form), readInfo(form), view.currentDay())) {
        input.value = '';
        clearDue(form);
        clearInfo(form);
      } else {
        shake(form);
      }
      input.focus();
    });
  });

  document.addEventListener('animationend', (e) => {
    if (e.animationName === 'shake') e.target.classList.remove('shake');
  });

  // 목록 이벤트는 퀘스트 보드에 위임
  const board = document.getElementById('board');

  function ids(target) {
    return {
      questId: target.closest('.quest')?.dataset.id,
      stepId: target.closest('.step')?.dataset.stepId,
      entryId: target.closest('.sched')?.dataset.entryId,
      schedStepId: target.closest('.sched-step')?.dataset.schedStepId,
      waitId: target.closest('.wait')?.dataset.waitId,
      waitStepId: target.closest('.wait-step')?.dataset.waitStepId,
      reminderId: target.closest('.reminder')?.dataset.reminderId,
      stabId: target.closest('.stab')?.dataset.stabId,
      checkId: target.closest('.stab-check')?.dataset.checkId,
    };
  }

  const findQuest = (id) => store.getState().quests.find((q) => q.id === id);

  // 대기 칸을 고친 뒤: 저장만 하고 요약 줄·리마인드·달력만 다시 그린다 (입력 중 커서 유지)
  function saveStabField(target, live) {
    const { questId, stabId, checkId } = ids(target);
    const ok = target.dataset.action === 'stab-field'
      ? store.setStabField(questId, stabId, target.dataset.stabField, target.value, true)
      : store.setStabCheckField(questId, stabId, checkId, target.dataset.checkField, target.value, true);
    if (!ok) { if (!live) view.render(store.getState()); return; }
    const quest = findQuest(questId);
    if (quest) view.refreshStab(quest, stabId);
  }

  function saveReminderField(target, live) {
    const { questId, waitId, reminderId } = ids(target);
    const ok = store.setReminderField(questId, waitId, reminderId, target.dataset.remField, target.value, true);
    if (!ok) { if (!live) view.render(store.getState()); return; }
    const quest = findQuest(questId);
    if (quest) view.refreshWait(quest, waitId);
  }

  function saveWaitField(target, live) {
    const { questId, waitId } = ids(target);
    const field = target.dataset.waitField;
    const ok = store.setWaitField(questId, waitId, field, target.value, true);
    // 비우면 안 되는 칸(이름·요청일·회신일)을 비웠으면 다 고친 뒤 원래 값으로 되돌린다
    if (!ok) { if (!live) view.render(store.getState()); return; }
    const quest = findQuest(questId);
    if (quest) view.refreshWait(quest, waitId);
  }

  board.addEventListener('change', (e) => {
    const { questId, stepId, entryId, schedStepId } = ids(e.target);
    const action = e.target.dataset.action;
    if (action === 'toggle-quest') store.toggleQuest(questId, view.currentDay());
    if (action === 'toggle-step') store.toggleStep(questId, stepId);
    if (action === 'toggle-entry') store.toggleEntry(questId, entryId);
    if (action === 'toggle-entry-step') store.toggleEntryStep(questId, entryId, schedStepId);
    if (action === 'toggle-wait-step') store.toggleWaitStep(questId, ids(e.target).waitId, ids(e.target).waitStepId);
    // 대기 날짜는 고른 즉시, 글자 칸은 다 쓰고 나갈 때 한 번 더 확인
    if (action === 'wait-field') saveWaitField(e.target, false);
    if (action === 'reminder-field') saveReminderField(e.target, false);
    if (action === 'stab-field' || action === 'stab-check-field') saveStabField(e.target, false);
    if (action === 'toggle-stab-check') {
      const { stabId, checkId } = ids(e.target);
      store.toggleStabCheck(questId, stabId, checkId, view.currentDay());
    }
    // 구분 선택은 바로 화면에 반영
    if (action === 'journal-field' && e.target.tagName === 'SELECT') {
      store.setQuestField(questId, e.target.dataset.field, e.target.value);
    }
  });

  // 메모·일지 정보 글자 칸은 쓰는 즉시 저장 (화면은 다시 그리지 않아 커서가 튀지 않음)
  board.addEventListener('input', (e) => {
    // 아직 제출 전인 카드 안 입력칸: 다시 그려도 남도록 초안으로 기억
    if (e.target.dataset.draft) view.setDraft(e.target.dataset.draft, e.target.value);
    const action = e.target.dataset.action;
    const { questId, entryId } = ids(e.target);
    if (action === 'entry-memo') store.setEntryMemo(questId, entryId, e.target.value);
    if (action === 'wait-field' && e.target.type !== 'date') saveWaitField(e.target, true);
    if (action === 'reminder-field' && e.target.type !== 'date') saveReminderField(e.target, true);
    if ((action === 'stab-field' || action === 'stab-check-field') && e.target.type !== 'date') saveStabField(e.target, true);
    if (action === 'journal-field' && e.target.tagName !== 'SELECT') {
      store.setQuestField(questId, e.target.dataset.field, e.target.value, true);
      const quest = store.getState().quests.find((q) => q.id === questId);
      if (quest) view.refreshJournalMeta(quest);
    }
  });

  // 일정·일지 정보 펼침 상태 기억 (toggle 이벤트는 버블링되지 않아 캡처로 받는다)
  board.addEventListener('toggle', (e) => {
    const key = e.target.dataset?.openKey;
    if (key) view.setEntryOpen(key, e.target.open);
  }, true);

  // 보고 있는 날짜의 일지 엑셀로 받기
  const exportBtn = document.getElementById('export-btn');
  const exportStatus = document.getElementById('export-status');
  exportBtn.addEventListener('click', async () => {
    exportBtn.disabled = true;
    exportStatus.textContent = '엑셀 만드는 중…';
    try {
      const name = await exporter.download(store.getState().quests, view.currentDay());
      exportStatus.textContent = `✓ ${name} 저장했어요`;
    } catch {
      exportStatus.textContent = '엑셀 도구를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.';
    } finally {
      exportBtn.disabled = false;
    }
  });

  // 날짜 이동 (머리글 + 지난 기록 안내줄)
  const header = document.querySelector('.header');
  header.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-day]');
    if (!btn) return;
    if (btn.dataset.day === 'prev') view.shiftDay(-1);
    if (btn.dataset.day === 'next') view.shiftDay(1);
    if (btn.dataset.day === 'today') view.setDay(null);
    exportStatus.textContent = '';
    view.render(store.getState());
  });
  document.getElementById('day-picker').addEventListener('change', (e) => {
    if (!e.target.value) return;
    view.setDay(e.target.value);
    exportStatus.textContent = '';
    view.render(store.getState());
  });

  // 업무 이력 검색
  const searchBox = document.querySelector('.search');
  const searchInput = document.getElementById('search-input');
  const searchResults = document.getElementById('search-results');
  const TYPE_ICON = { weed: 'sprout', hunt: 'sword' };

  function renderSearch() {
    const query = searchInput.value.trim();
    if (!query) { searchResults.hidden = true; return; }
    const words = search.terms(query);
    const results = search.run(store.getState().quests, query);
    const list = document.createElement('ul');
    list.className = 'search-list';
    results.forEach(({ quest, hit }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-hit';
      btn.dataset.questId = quest.id;
      if (hit.entryId) btn.dataset.entryId = hit.entryId;
      if (hit.waitId) btn.dataset.waitId = hit.waitId;
      if (hit.stabId) btn.dataset.stabId = hit.stabId;

      const title = document.createElement('span');
      title.className = 'search-title';
      title.append(pixel.svg(quest.type === 'story' ? 'flag' : TYPE_ICON[quest.difficulty], 12));
      const text = document.createElement('span');
      text.append(search.highlight(quest.text, words));
      const status = document.createElement('span');
      status.className = 'search-status' + (quest.completed ? ' done' : '');
      status.textContent = quest.completed
        ? `${dateUtil.formatKey(dateUtil.dayOf(quest.completedAt || quest.createdAt))} 완료`
        : '진행 중';
      title.append(text, status);

      const meta = document.createElement('span');
      meta.className = 'search-meta';
      meta.textContent = [
        quest.category ? `[${journal.categoryLabel(quest.category)}]` : '',
        [quest.company, quest.product].filter((v) => v.trim()).join(' · '),
        `${dateUtil.shortKey(dateUtil.dayOf(quest.createdAt))} 수주`,
      ].filter(Boolean).join('  ');

      btn.append(title, meta);
      if (hit.label !== '세부사항') {
        const why = document.createElement('span');
        why.className = 'search-why';
        why.append(`${hit.label}: `, search.highlight(search.snippet(hit.text, words.find((w) => hit.text.toLowerCase().includes(w)) || words[0]), words));
        btn.append(why);
      }
      const li = document.createElement('li');
      li.append(btn);
      list.append(li);
    });
    const count = document.createElement('p');
    count.className = 'search-count';
    count.textContent = results.length ? `${results.length}건${results.length >= 30 ? ' (최근 30건까지)' : ''}` : '찾는 업무가 없어요.';
    searchResults.replaceChildren(count, list);
    searchResults.hidden = false;
  }

  searchInput.addEventListener('input', renderSearch);
  searchInput.addEventListener('focus', renderSearch);
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { searchInput.value = ''; searchResults.hidden = true; }
  });
  searchResults.addEventListener('click', (e) => {
    const hit = e.target.closest('.search-hit');
    if (!hit) return;
    searchResults.hidden = true;
    reveal(hit.dataset.questId, hit.dataset.entryId, false, hit.dataset.waitId, hit.dataset.stabId);
  });
  // 검색창 바깥을 누르면 결과를 닫는다
  document.addEventListener('click', (e) => {
    if (!searchBox.contains(e.target)) searchResults.hidden = true;
  });

  // 달력 이동·날짜 선택은 저장하지 않는 화면 상태라 직접 다시 그린다
  function calendarAction(action, btn) {
    if (action === 'cal-prev') view.calendar.shift(-1);
    else if (action === 'cal-next') view.calendar.shift(1);
    else if (action === 'cal-today') view.calendar.today();
    else if (action === 'cal-pick') view.calendar.pick(btn.dataset.date);
    else return false;
    view.render(store.getState());
    if (action === 'cal-pick') document.querySelector(`.cal-day[data-date="${btn.dataset.date}"]`)?.focus();
    return true;
  }

  // 퀘스트(와 그 일정)를 찾아가 보여 준다.
  // 지금 보는 날짜의 보드에 없으면 그 퀘스트가 있던 날(끝낸 날, 아니면 오늘)로 이동한다.
  function reveal(questId, entryId, keepDay = false, waitId = null, stabId = null) {
    const quest = store.getState().quests.find((q) => q.id === questId);
    if (!quest) return;
    if (!keepDay || !daybook.on(quest, view.currentDay())) {
      const created = dateUtil.dayOf(quest.createdAt);
      view.setDay(quest.completed ? dateUtil.dayOf(quest.completedAt || quest.createdAt)
        : created > dateUtil.key() ? created : null);
    }
    if (entryId) view.setEntryOpen(entryId, true);
    if (waitId) { view.setEntryOpen(`w:${waitId}`, true); view.setEntryOpen(`wl:${questId}`, true); }
    if (stabId) { view.setEntryOpen(`s:${stabId}`, true); view.setEntryOpen(`sl:${questId}`, true); }
    view.render(store.getState());
    const item = entryId ? board.querySelector(`.sched[data-entry-id="${entryId}"]`)
      : waitId ? board.querySelector(`.wait[data-wait-id="${waitId}"]`)
        : stabId ? board.querySelector(`.stab[data-stab-id="${stabId}"]`)
          : board.querySelector(`.quest[data-id="${questId}"]`);
    if (!item) return;
    item.scrollIntoView({ behavior: 'smooth', block: 'center' });
    (item.querySelector('summary') || item).focus?.({ preventScroll: true });
    item.classList.add('flash');
    setTimeout(() => item.classList.remove('flash'), 1200);
  }

  // 오늘의 노동·세부 목표 글자를 그 자리에서 입력칸으로 바꿔 고친다. Enter·칸 밖 클릭 = 저장, Esc = 취소
  function startEdit(item) {
    const daily = item.matches('.quest.daily');
    const span = item.querySelector(daily ? ':scope > .quest-body > .quest-text' : ':scope > .step-text');
    if (!span) return;
    const { questId, stepId, entryId, schedStepId, waitId, waitStepId } = ids(item);
    const input = document.createElement('input');
    input.className = 'step-edit';
    input.type = 'text';
    input.maxLength = 100;
    input.value = span.textContent;
    input.setAttribute('aria-label', daily ? '오늘의 노동 수정' : '세부 목표 수정');
    span.replaceWith(input);
    input.focus();
    input.select();
    let finished = false;
    const finish = (save) => {
      if (finished) return;
      finished = true;
      const text = input.value;
      const changed = save && text.trim() && text.trim() !== span.textContent;
      if (changed && daily) store.renameQuest(questId, text);
      else if (changed && waitStepId) store.renameWaitStep(questId, waitId, waitStepId, text);
      else if (changed && schedStepId) store.renameEntryStep(questId, entryId, schedStepId, text);
      else if (changed) store.renameStep(questId, stepId, text);
      else view.render(store.getState());
    };
    input.addEventListener('keydown', (e) => {
      if (e.isComposing) return; // 한글 조합 중 Enter는 무시
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }

  // ⏳ 대기 버튼들
  function waitAction(action, btn) {
    const { questId, waitId, waitStepId } = ids(btn);
    if (action === 'open-wait-form') {
      view.setEntryOpen(`wn:${questId}`, true);
      view.setEntryOpen(`wl:${questId}`, true);
      view.render(store.getState());
      const form = board.querySelector(`.quest[data-id="${questId}"] .wait-form`);
      form?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      form?.querySelector('input[name="text"]')?.focus({ preventScroll: true });
    } else if (action === 'wait-quick') {
      const n = Number(btn.dataset.days);
      const form = btn.closest('.wait-form, .remind-form');
      if (form) {
        // 새 대기·리마인드: 오늘(보고 있는 날)로부터
        const exp = form.querySelector('input[name="expectedAt"]');
        exp.value = view.addDays(view.currentDay(), n);
        view.setDraft(exp.dataset.draft, exp.value);
      } else {
        const wait = findQuest(questId)?.waits.find((w) => w.id === waitId);
        if (wait) store.setWaitField(questId, waitId, 'expectedAt', view.addDays(wait.requestedAt, n));
      }
    } else if (action === 'wait-clear-expected') {
      store.setWaitField(questId, waitId, 'expectedAt', '');
    } else if (action === 'toggle-wait-received') {
      store.toggleWaitReceived(questId, waitId, view.currentDay());
    } else if (action === 'delete-wait') {
      // 기록이 사라지니 한 번 더 눌러야 지워진다
      if (btn.dataset.armed !== 'true') {
        btn.dataset.armed = 'true';
        btn.textContent = '한 번 더 누르면 삭제돼요';
        setTimeout(() => { btn.dataset.armed = 'false'; btn.textContent = '대기 삭제'; }, 3000);
        return true;
      }
      store.deleteWait(questId, waitId);
    } else if (action === 'delete-reminder') {
      store.deleteReminder(questId, waitId, ids(btn).reminderId);
    } else if (action === 'delete-wait-step') {
      store.deleteWaitStep(questId, waitId, waitStepId);
    } else {
      return false;
    }
    return true;
  }

  // 달력·리마인드 줄에서 카드로 찾아가기
  function gotoAction(btn) {
    const { action, questId, waitId, stabId } = btn.dataset;
    if (action === 'goto-wait') reveal(questId, null, true, waitId);
    else if (action === 'goto-stab') reveal(questId, null, true, null, stabId);
    else if (action === 'goto-quest') reveal(questId, null, true);
    else return false;
    return true;
  }

  // 머리글의 🔔 리마인드 줄: 누르면 그 대기·안정도로 이동
  document.getElementById('remind').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action^="goto-"]');
    if (btn) gotoAction(btn);
  });

  // 🧪 안정도 버튼들
  function stabAction(action, btn) {
    const { questId, stabId, checkId } = ids(btn);
    if (action === 'open-stab-form') {
      view.setEntryOpen(`sn:${questId}`, true);
      view.setEntryOpen(`sl:${questId}`, true);
      view.render(store.getState());
      const form = board.querySelector(`.quest[data-id="${questId}"] .stab-form`);
      form?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      form?.querySelector('input[name="text"]')?.focus({ preventScroll: true });
    } else if (action === 'delete-stab') {
      if (btn.dataset.armed !== 'true') {
        btn.dataset.armed = 'true';
        btn.textContent = '한 번 더 누르면 삭제돼요';
        setTimeout(() => { btn.dataset.armed = 'false'; btn.textContent = '안정도 삭제'; }, 3000);
        return true;
      }
      store.deleteStab(questId, stabId);
    } else if (action === 'delete-stab-check') {
      store.deleteStabCheck(questId, stabId, checkId);
    } else {
      return false;
    }
    return true;
  }

  board.addEventListener('dblclick', (e) => {
    const text = e.target.closest('.step-text, .quest.daily .quest-text');
    const item = text?.closest('.step, .sched-step, .quest.daily');
    if (item && !item.closest('.quest.completed')) startEdit(item);
  });

  board.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    const editing = { 'edit-quest': '.quest', 'edit-step': '.step', 'edit-entry-step': '.sched-step', 'edit-wait-step': '.wait-step' }[action];
    if (editing) return startEdit(btn.closest(editing));
    if (calendarAction(action, btn)) return;
    if (action === 'goto-entry') return reveal(btn.dataset.questId, btn.dataset.entryId, true);
    if (gotoAction(btn)) return;
    if (waitAction(action, btn)) return;
    if (stabAction(action, btn)) return;
    if (action === 'go-day') {
      view.setDay(btn.dataset.date);
      view.render(store.getState());
      document.querySelector('.header').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    const { questId, stepId, entryId, schedStepId } = ids(btn);
    if (action === 'delete-quest') store.deleteQuest(questId);
    if (action === 'delete-step') store.deleteStep(questId, stepId);
    if (action === 'delete-entry') {
      // 중요한 일정이라 한 번 더 눌러야 지워진다
      if (btn.dataset.armed !== 'true') {
        btn.dataset.armed = 'true';
        btn.textContent = '한 번 더 누르면 삭제돼요';
        setTimeout(() => { btn.dataset.armed = 'false'; btn.textContent = '일정 삭제'; }, 3000);
        return;
      }
      store.deleteEntry(questId, entryId);
    }
    if (action === 'delete-entry-step') store.deleteEntryStep(questId, entryId, schedStepId);
    if (action === 'clear-due') clearDue(btn.closest('form'));
  });

  board.addEventListener('submit', (e) => {
    if (e.target.id === 'entry-form') {
      e.preventDefault();
      const input = document.getElementById('entry-input');
      const questId = document.getElementById('entry-quest').value;
      const date = view.calendar.selected();
      const ok = questId === '__daily__'
        ? store.addQuest('daily', input.value, 'weed', null, {}, date)
        : store.addEntry(questId, date, input.value);
      if (ok) {
        input.value = '';
      } else {
        shake(e.target);
      }
      input.focus();
      return;
    }
    if (e.target.dataset.action === 'add-wait') {
      e.preventDefault();
      const { questId } = ids(e.target);
      const val = (name) => e.target.querySelector(`[name="${name}"]`).value;
      const fields = { text: val('text'), place: val('place'), waiter: val('waiter'), expectedAt: val('expectedAt') };
      view.clearDrafts(`wn:${questId}:`); // 성공하면 다시 그릴 때 빈 칸이 되도록 먼저 지운다
      const id = store.addWait(questId, fields, view.currentDay());
      if (!id) {
        Object.entries(fields).forEach(([k, v]) => view.setDraft(`wn:${questId}:${k}`, v));
        shake(e.target);
        e.target.querySelector('[name="text"]').focus();
        return;
      }
      view.setEntryOpen(`wn:${questId}`, false);
      view.render(store.getState());
      return;
    }
    if (e.target.dataset.action === 'add-stab') {
      e.preventDefault();
      const { questId } = ids(e.target);
      const val = (name) => e.target.querySelector(`[name="${name}"]`).value;
      const fields = { text: val('text'), startAt: val('startAt') };
      view.clearDrafts(`sn:${questId}:`);
      const id = store.addStab(questId, fields, view.currentDay());
      if (!id) { shake(e.target); return; }
      view.setEntryOpen(`sn:${questId}`, false);
      view.setEntryOpen(`s:${id}`, true);
      view.render(store.getState());
      return;
    }
    if (e.target.dataset.action === 'add-stab-check') {
      e.preventDefault();
      const { questId, stabId } = ids(e.target);
      const label = e.target.querySelector('[name="label"]').value;
      const date = e.target.querySelector('[name="date"]').value;
      view.clearDrafts(`tc:${stabId}:`);
      if (!store.addStabCheck(questId, stabId, label, date)) {
        view.setDraft(`tc:${stabId}:label`, label);
        shake(e.target);
      }
      return;
    }
    if (e.target.dataset.action === 'add-reminder') {
      e.preventDefault();
      const { questId, waitId } = ids(e.target);
      const val = (name) => e.target.querySelector(`[name="${name}"]`).value;
      const fields = { expectedAt: val('expectedAt'), note: val('note') };
      view.clearDrafts(`rf:${waitId}:`);
      view.setEntryOpen(`rf:${waitId}`, false);
      if (!store.addReminder(questId, waitId, fields, view.currentDay())) shake(e.target);
      return;
    }
    if (e.target.dataset.action === 'add-wait-step') {
      e.preventDefault();
      const { questId, waitId } = ids(e.target);
      const input = e.target.querySelector('input');
      view.clearDrafts(`ws:${waitId}`);
      if (store.addWaitStep(questId, waitId, input.value)) {
        board.querySelector(`.wait[data-wait-id="${waitId}"] .sched-step-form input`)?.focus();
      } else {
        shake(e.target);
      }
      return;
    }
    if (e.target.dataset.action === 'add-entry-step') {
      e.preventDefault();
      const { questId, entryId } = ids(e.target);
      const input = e.target.querySelector('input');
      view.clearDrafts(`es:${entryId}`);
      if (store.addEntryStep(questId, entryId, input.value)) {
        // 다시 그린 뒤 같은 일정의 입력창으로 포커스 복귀
        board.querySelector(`.sched[data-entry-id="${entryId}"] .sched-step-form input`)?.focus();
      } else {
        shake(e.target);
      }
      return;
    }
    if (e.target.dataset.action !== 'add-step') return;
    e.preventDefault();
    const { questId } = ids(e.target);
    const input = e.target.querySelector('input');
    view.clearDrafts(`step:${questId}`);
    if (store.addStep(questId, input.value)) {
      // 다시 그린 뒤 같은 퀘스트의 입력창으로 포커스 복귀
      board.querySelector(`.quest[data-id="${questId}"] > .step-form input`)?.focus();
    } else {
      shake(e.target);
    }
  });

  // 다른 탭에서 변경되면 반영
  window.addEventListener('storage', (e) => {
    // 새로고침하지 않고 내용만 바꾼다 (쓰던 글이 날아가지 않게)
    if (e.key !== storage.KEY) return;
    try {
      const quests = JSON.parse(e.newValue || '[]');
      if (Array.isArray(quests)) store.replaceAll(quests, { background: true, save: false });
    } catch {}
  });

  document.getElementById('daily-icon').append(pixel.svg('sprout', 22));
  document.getElementById('story-icon').append(pixel.svg('flag', 22));
  document.getElementById('clear-icon').append(pixel.svg('star', 16));
  document.querySelectorAll('[data-icon]').forEach((slot) => slot.append(pixel.svg(slot.dataset.icon, 14)));

  // 브라우저 저장 모드의 백업: 퀘스트 전체를 JSON 파일로 저장 / 불러와 통째로 바꾸기
  const backup = (() => {
    const LAST_KEY = `${storage.KEY}.lastBackup`;
    const box = document.getElementById('backup');
    const file = document.getElementById('backup-file');
    const status = document.getElementById('backup-status');

    function showLast() {
      let last = null;
      try { last = localStorage.getItem(LAST_KEY); } catch {}
      status.textContent = last ? `마지막 백업: ${dateUtil.formatKey(last)}` : '아직 백업한 적이 없어요';
    }

    document.getElementById('backup-save').addEventListener('click', () => {
      const today = dateUtil.key();
      const data = { app: 'quest-board', version: 1, savedAt: new Date().toISOString(), quests: store.getState().quests };
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
      link.download = `노동게시판_백업_${today}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      try { localStorage.setItem(LAST_KEY, today); } catch {}
      showLast();
    });

    document.getElementById('backup-load').addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
      const picked = file.files[0];
      file.value = '';
      if (!picked) return;
      let quests;
      try {
        const data = JSON.parse(await picked.text());
        quests = Array.isArray(data) ? data : data.quests;
        if (!Array.isArray(quests) || quests.some((q) => !q || typeof q.id !== 'string' || typeof q.text !== 'string')) throw new Error();
      } catch {
        status.textContent = '⚠ 노동 게시판 백업 파일이 아니에요';
        return;
      }
      const now = store.getState().quests.length;
      if (!confirm(`지금 보드(퀘스트 ${now}개)를 백업 파일의 퀘스트 ${quests.length}개로 바꿀까요?\n지금 내용은 브라우저에 한 번 더 보관해 둬요.`)) return;
      storage.backup(store.getState().quests, 'before-import');
      store.replaceAll(quests);
      status.textContent = `✓ 퀘스트 ${quests.length}개를 불러왔어요`;
    });

    return { show() { box.hidden = false; showLast(); } };
  })();

  theme.mount(document.getElementById('theme-picker'));
  critters.mount(document.getElementById('stage'));
  store.subscribe(view.render);
  store.subscribe(critters.update);
  view.render(store.getState());
  critters.update(store.getState());
  sync.start().then((local) => { if (local) backup.show(); });

  // 마감 지남·D-day·오늘 표시가 시간이 흐르면서 바뀌도록 1분마다 다시 그린다
  // (카드 안 입력창에 쓰는 중이면 글이 날아가지 않게 건너뛴다)
  setInterval(() => view.render(store.getState(), { background: true }), 60_000);
})();
