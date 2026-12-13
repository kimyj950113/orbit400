import { db } from './_lib.js';

// 가사 프롬프터: 편집 화면에서 고친 가사(줄·절 나눔, 글자)를 저장한다. 없으면 사이트에 들어 있는 기본 가사를 쓴다.
const KEY = 'l1220:prompter:lyrics';
const HIST = 'l1220:prompter:lyrics:hist';      // 저장할 때마다 이전 판을 30개까지 남긴다

function valid(d) {
  return !!d && Array.isArray(d.songs) && d.songs.length > 0 && d.songs.length <= 40 && d.songs.every(s =>
    s && typeof s.title === 'string' && s.title.length > 0 && s.title.length <= 80
    && Array.isArray(s.sections) && s.sections.length <= 400 && s.sections.every(sec =>
      Array.isArray(sec) && sec.length > 0 && sec.length <= 40 && sec.every(l =>
        l && typeof l.x === 'string' && l.x.length > 0 && l.x.length <= 300
        && (l.t == null || (typeof l.t === 'number' && l.t >= 0 && l.t < 3600))
        && (l.e == null || typeof l.e === 'number'))));
}
const clean = d => ({
  songs: d.songs.map(s => ({
    title: s.title, dur: +s.dur || 0, bpm: +s.bpm || 0, ...(+s.play ? { play: +s.play } : {}),
    sections: s.sections.map(sec => sec.map(l => {
      const o = { x: l.x };
      if (l.t != null) o.t = l.t;
      if (l.e != null) o.e = l.e;
      if (l.c) o.c = 1;
      return o;
    })),
  })),
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') return res.status(200).json({ data: (await db().get(KEY)) || null });
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      if (!valid(b)) return res.status(400).json({ error: 'BAD_DATA' });
      const data = { ...clean(b), rev: Date.now() };
      if (JSON.stringify(data).length > 300000) return res.status(413).json({ error: 'TOO_LARGE' });
      const prev = await db().get(KEY);
      if (prev) { await db().lpush(HIST, JSON.stringify(prev)); await db().ltrim(HIST, 0, 29); }
      await db().set(KEY, data);
      return res.status(200).json({ ok: true, rev: data.rev });
    }
    if (req.method === 'DELETE') {      // 기본 가사로 되돌리기 (지운 판도 기록에 남긴다)
      const prev = await db().get(KEY);
      if (prev) { await db().lpush(HIST, JSON.stringify(prev)); await db().ltrim(HIST, 0, 29); }
      await db().del(KEY);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'METHOD' });
  } catch (e) {
    return res.status(500).json({ error: 'SERVER' });
  }
}
