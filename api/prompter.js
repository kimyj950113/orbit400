import { db } from './_lib.js';

// 가사 프롬프터 여러 기기 동기화: 마지막으로 넘긴 기기의 장 번호 하나만 저장한다.
const KEY = 'l1220:prompter';
let cache = null, checked = 0;      // 같은 인스턴스로 몰리는 조회는 0.6초에 한 번만 DB를 읽는다

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      // 드럼 큐: 곡을 지금(카운트 lead초 뒤) 시작한다는 한 번짜리 신호
      if (b.cue === true) {
        if (typeof b.song !== 'string' || !b.song || b.song.length > 80 || typeof b.id !== 'string' || !/^[a-z0-9]{6,24}$/.test(b.id)) return res.status(400).json({ error: 'BAD_REQUEST' });
        const lead = typeof b.lead === 'number' && b.lead >= 0 && b.lead <= 10 ? b.lead : 0;
        const rate = typeof b.rate === 'number' && b.rate >= 0.5 && b.rate <= 1.5 ? b.rate : 1;
        const c = { cue: true, song: b.song, lead, rate, id: b.id, seq: Math.max(Date.now(), ((cache && cache.seq) || 0) + 1) };
        await db().set(KEY, c, { ex: 6 * 3600 });
        cache = c; checked = Date.now();
        return res.status(200).json({ ...c, now: Date.now() });
      }
      const idx = Number(b.idx), n = Number(b.n);
      const ok = Number.isInteger(idx) && idx >= 0 && idx < 2000 && Number.isInteger(n) && n > 0 && n <= 2000
        && typeof b.id === 'string' && /^[a-z0-9]{6,24}$/.test(b.id);
      if (!ok) return res.status(400).json({ error: 'BAD_REQUEST' });
      const st = { idx, n, id: b.id, seq: Math.max(Date.now(), ((cache && cache.seq) || 0) + 1) };
      // 드럼 화면이 같은 곡 시계를 따라가도록: 곡 이름, 곡 시각(초), 속도, 시계가 도는지, 그 장의 첫 가사 시각, 제목 화면인지
      const num = (v, lo, hi) => (typeof v === 'number' && v >= lo && v <= hi ? v : undefined);
      if (typeof b.song === 'string' && b.song.length <= 80) st.song = b.song;
      st.st = num(b.st, -30, 3600); st.rate = num(b.rate, 0.5, 1.5); st.pt = num(b.pt, 0, 3600);
      if (typeof b.at === 'number' && Math.abs(b.at - Date.now()) < 10000) st.at = Math.round(b.at);      // 보낸 기기가 잰 '보낸 순간의 서버 시각' (올라오는 데 걸린 시간을 빼기 위해)
      st.run = b.run === true; st.ttl = b.ttl === true; if (b.soft === true) st.soft = true; if (b.nd === true) st.nd = true;      // nd: 보컬이 넘겨도 드럼 악보는 큐 시계대로
      await db().set(KEY, st, { ex: 6 * 3600 });
      cache = st; checked = Date.now();
      return res.status(200).json(st);
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'METHOD' });
    // 진행 중이면 0.6초, 2분 넘게 조용하면 1.5초에 한 번만 DB를 읽는다 (화면을 켜 둔 채 두어도 DB 사용량이 쌓이지 않게)
    const quiet = !cache || !cache.seq || Date.now() - cache.seq > 120000;
    if (Date.now() - checked > (quiet ? 1500 : 600)) { cache = await db().get(KEY); checked = Date.now(); }
    return res.status(200).json({ ...(cache || {}), now: Date.now() });
  } catch (e) {
    return res.status(500).json({ error: 'SERVER' });
  }
}
