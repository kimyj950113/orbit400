import { db } from './_lib.js';

// 가사 프롬프터 여러 기기 동기화: 마지막으로 넘긴 기기의 장 번호 하나만 저장한다.
const KEY = 'l1220:prompter';
let cache = null, checked = 0;      // 같은 인스턴스로 몰리는 조회는 0.6초에 한 번만 DB를 읽는다

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const idx = Number(b.idx), n = Number(b.n);
      const ok = Number.isInteger(idx) && idx >= 0 && idx < 2000 && Number.isInteger(n) && n > 0 && n <= 2000
        && typeof b.id === 'string' && /^[a-z0-9]{6,24}$/.test(b.id);
      if (!ok) return res.status(400).json({ error: 'BAD_REQUEST' });
      const st = { idx, n, id: b.id, seq: Math.max(Date.now(), ((cache && cache.seq) || 0) + 1) };
      await db().set(KEY, st, { ex: 6 * 3600 });
      cache = st; checked = Date.now();
      return res.status(200).json(st);
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'METHOD' });
    if (Date.now() - checked > 600) { cache = await db().get(KEY); checked = Date.now(); }
    return res.status(200).json({ ...(cache || {}), now: Date.now() });
  } catch (e) {
    return res.status(500).json({ error: 'SERVER' });
  }
}
