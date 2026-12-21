import { createHash } from 'node:crypto';
import { db, key, validToken, authRole, send, publicView, clientIp, PRICE, MAX_QTY, EXPENSES, UNMATCHED } from './_lib.js';

// 신청 없이 입금만 한 사람(walkin)은 목록 맨 위에 고정해 보여 주려고 표시와 메모를 함께 내려 준다
// 공연 당일 현장에서 입금하고 들어온 사람(onsite)은 '현장 예매'로 표시하고 고정하지 않는다
const extra = o => (o.walkin ? { walkin: true, note: o.note || '', ...(o.onsite ? { onsite: true } : {}) } : {});
const adminViewFull = (o, token) => ({ ...publicView(o, token), ...extra(o), phone: o.phone });
// 현장 스태프(1220)에게는 티켓 코드 대신 이 서버만 풀 수 있는 대리 코드를 주고 전화번호는 가린다
const handle = t => 'h' + createHash('sha256').update(`${t}:${process.env.ADMIN_PASSWORD || ''}`).digest('hex').slice(0, 23);
const viewerView = (o, t) => ({ ...publicView(o, handle(t)), ...extra(o), phone: String(o.phone || '').replace(/^(\d{3})\d{3,4}(\d{4})$/, '$1-****-$2') });
const VIEWER_ACTIONS = new Set(['confirm', 'checkin']);      // 현장 스태프가 할 수 있는 일: 입금 확인, 입장 처리(스캔 포함)

// GET  /api/admin            → 전체 주문 목록 (보기 전용 비밀번호면 티켓 코드는 빼고 전화번호는 가려서)
// POST /api/admin {token, action}  action: confirm | unconfirm | checkin | uncheck | cancel | restore | reprice | qty(+qty) | delete
export default async function handler(req, res) {
  try {
    const r = db();
    const failKey = `l1220:afail:${clientIp(req)}`;
    const fails = Number(await r.get(failKey)) || 0;
    if (fails >= 10) return send(res, 429, { error: '비밀번호를 너무 많이 틀렸어요. 15분 뒤에 다시 해주세요.' });
    const role = authRole(req);
    if (!role) {
      const n = await r.incr(failKey);
      if (n === 1) await r.expire(failKey, 900);
      return send(res, 401, { error: '비밀번호가 맞지 않아요.' });
    }

    if (req.method === 'GET') {
      const tokens = await r.zrange(key.index, 0, -1, { rev: true });
      if (!tokens.length) return send(res, 200, { role, orders: [], expenses: EXPENSES, unmatched: UNMATCHED });
      const rows = await r.mget(...tokens.map(key.order));
      const orders = tokens.map((t, i) => rows[i] && (role === 'admin'
        ? adminViewFull(rows[i], t)
        : viewerView(rows[i], t))).filter(Boolean);
      return send(res, 200, { role, orders, expenses: EXPENSES, unmatched: UNMATCHED });
    }

    if (req.method === 'POST') {
      let { token, action, qty } = typeof req.body === 'object' && req.body ? req.body : {};
      if (role !== 'admin' && !VIEWER_ACTIONS.has(action)) return send(res, 403, { error: '이 비밀번호로는 입금 확인과 입장 처리만 할 수 있어요.' });
      if (!validToken(token)) return send(res, 400, { error: '코드가 올바르지 않아요.' });
      let o = await r.get(key.order(token));
      if (!o && role !== 'admin') {      // 목록에서 누른 대리 코드 → 실제 티켓 찾기 (QR 스캔은 실제 코드라 위에서 바로 찾는다)
        const real = (await r.zrange(key.index, 0, -1)).find(t => handle(t) === token);
        if (real) { token = real; o = await r.get(key.order(real)); }
      }
      const k = key.order(token);
      if (!o) return send(res, 404, { error: '없는 티켓이에요.', code: 'not_found' });
      const adminView = role === 'admin' ? adminViewFull : viewerView;
      const now = Date.now();

      switch (action) {
        case 'confirm':
          if (o.status === 'pending') Object.assign(o, { status: 'paid', paidAt: now });
          break;
        case 'unconfirm':
          if (o.status === 'paid') Object.assign(o, { status: 'pending', paidAt: null });
          break;
        case 'checkin':
          if (o.status === 'checked') return send(res, 409, { error: '이미 입장한 티켓이에요.', code: 'already', order: adminView(o, token) });
          if (o.status !== 'paid') return send(res, 409, { error: o.status === 'pending' ? '아직 입금 확인이 안 된 티켓이에요.' : '취소된 티켓이에요.', code: o.status, order: adminView(o, token) });
          Object.assign(o, { status: 'checked', checkedInAt: now });
          break;
        case 'uncheck':
          if (o.status === 'checked') Object.assign(o, { status: 'paid', checkedInAt: null });
          break;
        case 'cancel':
          Object.assign(o, { status: 'canceled', canceledAt: now });
          break;
        case 'restore':
          if (o.status === 'canceled') Object.assign(o, { status: o.paidAt ? 'paid' : 'pending', canceledAt: null });
          break;
        case 'reprice':
          Object.assign(o, { amount: o.qty * PRICE });
          break;
        case 'qty': {
          // 인원 변경: 금액도 같이 맞춘다 (차액 환불·추가 입금은 통장에서 따로)
          const n = Number(qty);
          if (!Number.isInteger(n) || n < 1 || n > MAX_QTY) return send(res, 400, { error: `인원은 1~${MAX_QTY}명으로 넣어 주세요.` });
          if (o.status === 'canceled') return send(res, 409, { error: '취소된 예매는 먼저 복구해 주세요.' });
          Object.assign(o, { qty: n, amount: n * PRICE });
          break;
        }
        case 'delete':
          await r.del(k);
          await r.zrem(key.index, token);
          return send(res, 200, { deleted: true });
        default:
          return send(res, 400, { error: '알 수 없는 작업이에요.' });
      }
      await r.set(k, o);
      return send(res, 200, { order: adminView(o, token) });
    }

    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: '서버 문제로 처리하지 못했어요.' });
  }
}
