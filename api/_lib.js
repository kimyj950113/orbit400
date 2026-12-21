import { Redis } from '@upstash/redis';
import { randomBytes, timingSafeEqual } from 'node:crypto';

export const PRICE = 7000;
export const MAX_QTY = 10;

// 입금은 됐는데 사이트 신청이 없는 사람. 관리자 목록 맨 위에 고정으로 보인다.
// (윤형진은 버튼을 쓸 수 있게 실제 신청으로 넣었다: 주문에 walkin 표시. 여기는 비워 둔다.)
export const UNMATCHED = [];

// 공연 통장에서 나간 돈. 관리자 화면에서만 보인다. 새로 나가면 여기에 한 줄 추가.
export const EXPENSES = [
  { item: '녹음비', amount: 30000, note: '믹서 라이브 녹음' },
  { item: '포스터 프린트', amount: 25300, note: '인쇄 20,000 + 배송비 5,300' },
  { item: '티켓 출력', amount: 72600, note: '120장' },
  { item: '쓰레기봉투', amount: 6380, note: '' },
  { item: '회식비', amount: 288600, note: '비비큐·엽떡 208,600 + 80,000' },
  { item: '술값', amount: 88000, note: '우주정거장' },
  { item: '일회용품', amount: 4700, note: '' },
];
const P = 'l1220:';

let redis;
export function db() {
  if (!redis) {
    const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) throw new Error('DB_NOT_CONFIGURED');
    redis = new Redis({ url, token });
  }
  return redis;
}

export const key = {
  order: t => `${P}o:${t}`,
  index: `${P}orders`,
  rate: ip => `${P}rl:${ip}`,
};

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
export function newToken(len = 20) {
  const b = randomBytes(len);
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHA[b[i] % ALPHA.length];
  return s;
}

export const validToken = t => typeof t === 'string' && /^[A-Za-z0-9]{12,40}$/.test(t);

const same = (got, want) => !!want && got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));

// 'admin' = 스태프(모든 작업) · 'viewer' = 보기 전용(목록만) · null = 비밀번호 틀림
export function authRole(req) {
  const got = String(req.headers['x-admin-key'] || '');
  if (same(got, process.env.ADMIN_PASSWORD || '')) return 'admin';
  // 공연이 끝나 현장 스태프 비밀번호(viewer)는 닫았다. 다시 열려면 아래 줄을 살린다.
  // if (same(got, process.env.VIEWER_PASSWORD || '')) return 'viewer';
  return null;
}
export const isAdmin = req => authRole(req) === 'admin';

export function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(body);
}

export function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
}

export function publicView(o, token) {
  return {
    token,
    name: o.name,
    qty: o.qty,
    amount: o.amount,
    depositor: o.depositor,
    status: o.status,
    createdAt: o.createdAt,
    paidAt: o.paidAt || null,
    checkedInAt: o.checkedInAt || null,
  };
}
