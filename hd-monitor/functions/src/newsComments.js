// 네이버 뉴스 댓글수: 이슈 기사(네이버 뉴스 주소)를 대기열에 넣어 두면 크롬 수집 도우미가 댓글 수를 알아 와 줌
// (서버는 네이버가 막음 · 블로그/카페는 하지 않음)
import { db, getState, setState } from "./db.js";

const KEY = "news_cmt_queue";
const HOLD = 48 * 3600e3;
const art = (url) => String(url || "").match(/n\.news\.naver\.com\/mnews\/article\/(\d{3})\/(\d{6,})/);

// 구글 뉴스·언론사 주소로 들어온 기사: 네이버 검색 API(공식, 키가 있을 때) 또는 크롬 수집 도우미의 네이버 뉴스 검색으로 같은 기사의 네이버 뉴스 판을 찾아 그 댓글 수를 읽음
// 제목이 같은(또는 한쪽이 다른 쪽을 거의 다 품은) 네이버 뉴스 기사만 인정 · 원문 주소가 같으면 바로 인정
const norm = (t) => String(t || "").replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, " ").toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
const cleanTitle = (p) => {
  let t = String(p.title || "");
  if (/news\.google\./.test(p.url || "") || (p.source && t.endsWith(` - ${p.source}`))) t = t.replace(/\s+-\s+[^-]{1,40}$/, ""); // 구글 뉴스 제목 끝 ' - 언론사'
  return t.replace(/\[[^\]]{1,20}\]|\([^)]{1,20}\)|【[^】]{1,20}】/g, " ").replace(/\s+/g, " ").trim();
};
// 후보(네이버 뉴스 기사들) 중 같은 기사 고르기 · cands: [{ title, link(네이버 주소), originallink }]
function pickSame(t, mine, cands) {
  const a = norm(t);
  mine = String(mine || "").split(/[?#]/)[0];
  for (const it of cands || []) {
    if (!art(it.link)) continue;
    const b = norm(it.title);
    const same = (it.originallink && mine && String(it.originallink).split(/[?#]/)[0] === mine)
      || a === b || (Math.min(a.length, b.length) >= 14 && (a.includes(b) || b.includes(a)) && Math.min(a.length, b.length) / Math.max(a.length, b.length) >= 0.8);
    if (same) return art(it.link);
  }
  return null;
}
async function findNaverArticle(p, key) {
  const t = cleanTitle(p);
  if (norm(t).length < 8) return null;
  const u = `https://openapi.naver.com/v1/search/news.json?${new URLSearchParams({ query: t.slice(0, 80), display: "20", sort: "sim" })}`;
  const r = await fetch(u, { headers: { "X-Naver-Client-Id": key.id, "X-Naver-Client-Secret": key.secret }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  return pickSame(t, p.url, (await r.json()).items || []);
}

// 검색 API 키가 없을 때: 크롬 수집 도우미가 네이버 뉴스 검색(사람이 검색하는 것과 같음)으로 후보를 가져오면 서버가 같은 기사를 고름
const FIND = "news_find_queue";
const FIND_HOLD = 24 * 3600e3;
const FIND_MAX = 3; // 3번 찾아도 없으면 네이버에 없는 기사로 보고 뺌
async function queueFind(list) {
  const st = await getState(FIND);
  const now = Date.now();
  const items = (st.items || []).filter((x) => now - x.at < FIND_HOLD);
  const have = new Set(items.map((x) => x.id));
  let n = 0;
  for (const p of list) {
    const t = cleanTitle(p);
    if (have.has(p.id) || norm(t).length < 8) continue;
    items.push({ id: p.id, q: t.slice(0, 80), url: String(p.url || "").slice(0, 300), at: now, next: now, asks: 0 });
    n++;
  }
  if (n) await setState(FIND, { items: items.slice(-300) });
  return n;
}
export async function dueFind(n = 3) {
  const now = Date.now();
  const st = await getState(FIND);
  const all = (st.items || []).filter((x) => now - x.at < FIND_HOLD && (x.asks || 0) < FIND_MAX);
  const pick = all.filter((x) => x.next <= now).sort((a, b) => a.next - b.next).slice(0, n);
  if (!pick.length) return [];
  const ids = new Set(pick.map((x) => x.id));
  await setState(FIND, { items: all.map((x) => (ids.has(x.id) ? { ...x, asks: (x.asks || 0) + 1, next: now + 60 * 60e3 * 2 ** (x.asks || 0) } : x)) });
  return pick.map(({ id, q }) => ({ id, q }));
}
// res: { 글id: [{ title, url, extUrl }] } (도우미가 본 네이버 뉴스 검색 결과)
export async function applyFind(res) {
  const ids = Object.keys(res || {}).slice(0, 20);
  if (!ids.length) return { tried: 0, found: 0 };
  const st = await getState(FIND);
  const items = st.items || [];
  const hit = [];
  for (const x of items) {
    if (!ids.includes(x.id) || !Array.isArray(res[x.id])) continue;
    const m = pickSame(x.q, x.url, res[x.id].slice(0, 30).map((r) => ({ title: r.title, link: r.url, originallink: r.extUrl })));
    if (m) hit.push({ id: x.id, m });
  }
  if (hit.length) {
    const done = new Set(hit.map((h) => h.id));
    await setState(FIND, { items: items.filter((x) => !done.has(x.id)) });
    const q = await getState(KEY);
    const now = Date.now();
    const list = (q.items || []).filter((x) => now - x.at < HOLD);
    const have = new Set(list.map((x) => x.id));
    for (const h of hit) if (!have.has(h.id)) list.push({ id: h.id, oid: h.m[1], aid: h.m[2], at: now, next: now });
    await setState(KEY, { items: list.slice(-800) });
  }
  return { tried: ids.length, found: hit.length };
}

export async function queueNews(created) {
  const issue = created.filter((p) => p && p.id && p.channel === "news" && (p.isIssue || p.must));
  const add = issue.filter((p) => art(p.url));
  // 네이버 주소가 아닌 기사 → 네이버 뉴스 판 찾기 (한 번에 최대 20건 · 검색 API 1회씩)
  const other = issue.filter((p) => !art(p.url)).slice(0, 20);
  const found = {};
  if (other.length) {
    const { getSecrets } = await import("./db.js");
    const { parseKeys } = await import("./collectors/naver.js");
    const keys = parseKeys((await getSecrets()).naverKeys);
    if (keys.length) for (const [i, p] of other.entries()) {
      const m = await findNaverArticle(p, keys[i % keys.length]).catch(() => null);
      if (m) { found[p.id] = m; add.push(p); }
    }
    else await queueFind(other);
  }
  if (!add.length) return 0;
  const st = await getState(KEY);
  const now = Date.now();
  const list = (st.items || []).filter((x) => now - x.at < HOLD);
  const have = new Set(list.map((x) => x.id));
  let n = 0;
  for (const p of add) if (!have.has(p.id)) { const m = found[p.id] || art(p.url); list.push({ id: p.id, oid: m[1], aid: m[2], at: now, next: now }); n++; }
  await setState(KEY, { items: list.slice(-800) });
  return n;
}

// 수집 도우미에게 줄 기사 (확인할 때가 된 것부터)
// 못 읽은 기사(지워진 기사 등)가 맨 앞에서 칸을 계속 차지하지 않게: 물어본 뒤 답이 없으면 30분→1시간→2시간… 뒤로 미루고, 6번 연속 못 읽으면 뺌
const MAX_ASK = 6;
export async function dueNews(n = 30) {
  const now = Date.now();
  const st = await getState(KEY);
  const all = (st.items || []).filter((x) => now - x.at < HOLD && (x.asks || 0) < MAX_ASK);
  const pick = all.filter((x) => x.next <= now).sort((a, b) => a.next - b.next).slice(0, n);
  if (!pick.length) return [];
  const ids = new Set(pick.map((x) => x.id));
  // 답(applyNewsComments)이 오면 next·asks가 다시 정해짐 · 안 오면 이 뒤로 미룬 시각이 그대로 남음
  const items = all.map((x) => (ids.has(x.id) ? { ...x, asks: (x.asks || 0) + 1, next: now + 30 * 60e3 * 2 ** (x.asks || 0) } : x));
  await setState(KEY, { items });
  return pick.map(({ id, oid, aid }) => ({ id, oid, aid }));
}

// 받은 댓글 수 반영: 처음 6시간은 30분마다, 그 뒤엔 3시간마다 다시 확인
export async function applyNewsComments(counts) {
  const ids = Object.keys(counts || {}).filter((id) => Number.isFinite(+counts[id]) && +counts[id] >= 0).slice(0, 100);
  if (!ids.length) return 0;
  const now = Date.now();
  const st = await getState(KEY);
  const list = (st.items || []).map((x) => (ids.includes(x.id) ? { ...x, asks: 0, next: now + (now - x.at < 6 * 3600e3 ? 30 : 180) * 60e3 } : x));
  await setState(KEY, { items: list });
  const snaps = await db.getAll(...ids.map((id) => db.doc(`posts/${id}`)));
  const batch = db.batch();
  const changed = [];
  for (const s of snaps) {
    if (!s.exists) continue;
    const c = Math.round(+counts[s.id]);
    if (s.data().comments !== c) { batch.update(s.ref, { comments: c }); changed.push({ id: s.id, ...s.data(), comments: c }); }
  }
  if (changed.length) await batch.commit();
  await (await import("./topStats.js")).updateTop(changed).catch(() => {});
  return changed.length;
}
