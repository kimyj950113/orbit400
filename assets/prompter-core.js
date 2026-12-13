// 가사 프롬프터 공용: 가사 데이터({songs:[{title,dur,bpm,sections:[[{x,t,e,c}]]}]})를 화면 장 목록으로 바꾼다.
// 프롬프터(prompter.html)와 가사 구성 편집(prompter-map.html)이 같은 규칙을 쓰도록 한 곳에 둔다.
(function(){
  const isCue = x => /^\([^a-zA-Z]*\)$/.test(x.trim());
  // 시각이 없는 줄(나눠서 생긴 줄 등)은 앞뒤 줄 사이를 고르게 나눠 채운다. 안내 줄은 시각이 없다.
  function lineTimes(song){
    const flat = []; for (const sec of song.sections) for (const l of sec) if (!l.c) flat.push(l);
    const T = new Map(); let i = 0;
    while (i < flat.length) {
      if (flat[i].t != null) { T.set(flat[i], flat[i].t); i++; continue; }
      let j = i; while (j < flat.length && flat[j].t == null) j++;
      const a = i > 0 ? T.get(flat[i - 1]) : null, b = j < flat.length ? flat[j].t : null;
      for (let k = i; k < j; k++) T.set(flat[k], a != null && b != null ? a + (b - a) * (k - i + 1) / (j - i + 1) : a != null ? a + 3 * (k - i + 1) : b != null ? Math.max(0, b - 3 * (j - k)) : null);
      i = j;
    }
    return T;
  }
  // 장마다 t=첫 가사 시각, s=화면에 띄울 시각. 앞 장 마지막 줄 뒤에 쉼이 길면 다음 장을 미리 띄운다.
  function buildPages(data){
    const out = [];
    for (const song of (data && data.songs) || []) {
      const bpm = +song.bpm || 0, dur = +song.dur || 0, play = +song.play || bpm;      // bpm=원곡, play=우리 밴드가 치는 빠르기
      out.push({ song: song.title, text: song.title, title: true, bpm, play });
      const T = lineTimes(song); let prevS = -9, prevLast = null;
      for (const sec of song.sections) {
        if (!sec.length) continue;
        const pg = { song: song.title, dur, bpm, play, text: sec.map(l => l.x).join('\n'), lines: sec };
        const first = sec.find(l => !l.c && T.get(l) != null);
        if (first) {
          const t = T.get(first); let s = t - 0.8;
          if (prevLast) {
            if (prevLast.e != null && prevLast.e < t - 1.5) s = Math.max(prevLast.t + 2, prevLast.e + 0.3);
            else if (t - prevLast.t > 9) s = prevLast.t + 6;
            s = Math.min(s, t - 0.8);
          }
          s = Math.max(s, prevS + 1, 0); pg.s = s; pg.t = t; prevS = s;
          const timed = sec.filter(l => !l.c && l.t != null);
          const last = timed.length ? timed[timed.length - 1] : null;
          prevLast = last ? { t: last.t, e: last.e != null ? last.e : null } : { t: T.get(sec.filter(l => !l.c).pop()), e: null };
        }
        out.push(pg);
      }
    }
    return out;
  }
  function validData(d){
    return !!d && Array.isArray(d.songs) && d.songs.length > 0 && d.songs.length <= 40 && d.songs.every(s =>
      s && typeof s.title === 'string' && s.title && Array.isArray(s.sections) && s.sections.length <= 400 && s.sections.every(sec =>
        Array.isArray(sec) && sec.length <= 40 && sec.every(l => l && typeof l.x === 'string' && l.x.length <= 300 && (l.t == null || typeof l.t === 'number'))));
  }
  window.PrompterCore = { isCue, lineTimes, buildPages, validData };
})();
