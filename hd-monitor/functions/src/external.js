// 크롬 확장(수집 도우미)이 보낸 글 저장 — 서버 수집과 같은 분류·중복 제거·알림을 거침
import { db, getSettings, getState, setState, Timestamp } from "./db.js";
import { buildContext } from "./classify.js";
import { collectQueries } from "./keywords.js";
import { parseKeys } from "./collectors/naver.js";
import { ingest } from "./store.js";
import { canonicalUrl, hash } from "./util.js";
import { sendAlerts } from "./alerts.js";
import { autoAnalyze } from "./ai.js";

const ALLOWED = new Set(["ppomppu", "bobae", "clien", "cafe", "news", "blog"]);

export function normalizeExternal(body) {
  const items = Array.isArray(body.items) ? body.items.slice(0, 300) : [];
  const out = [];
  for (const it of items) {
    const channel = String(it.channel || "");
    const url = String(it.url || "");
    const title = String(it.title || "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (!ALLOWED.has(channel) || !/^https:\/\//.test(url) || !title) continue;
    const d = it.postedAt ? new Date(it.postedAt) : null;
    // 네이버 검색 결과(검색어로 찾은 글)는 서버 네이버 수집과 같게 전부 '전체'에 넣고, 게시판 목록 글은 현대차 관련어가 있어야 저장
    const fromSearch = !!it.fromSearch && ["news", "blog", "cafe"].includes(channel);
    const extUrl = /^https?:\/\//.test(String(it.extUrl || "")) ? String(it.extUrl) : "";
    out.push({
      channel, url, extUrl, title, desc: String(it.desc || "").slice(0, 400), source: String(it.source || "").slice(0, 80),
      sourceId: String(it.sourceId || "").slice(0, 120), postedAt: d && !isNaN(d) ? d : null,
      requireMatch: !fromSearch, via: fromSearch ? `ext:naver:${channel}` : `ext:${channel}`, query: String(it.query || "").slice(0, 80),
      views: Number.isFinite(+it.views) && it.views !== null ? +it.views : null, comments: Number.isFinite(+it.comments) && it.comments !== null ? +it.comments : null,
    });
    // 게시판 목록에서 조회수는 읽었는데 댓글 표시가 없으면 = 댓글 0개
    const last = out[out.length - 1];
    if (["ppomppu", "bobae", "clien"].includes(channel) && last.views !== null && last.comments === null) last.comments = 0;
  }
  return out;
}

export async function ingestFromExtension(body, secrets) {
  const log = [];
  // 수집 도우미가 네이버에서 알아 온 카페 이름 → 장부 + 이미 저장된 글의 빈 이름 채움
  if (body.cafeNames && typeof body.cafeNames === "object") {
    const { addNames } = await import("./cafeNames.js");
    const fixed = await addNames(Object.fromEntries(Object.entries(body.cafeNames).slice(0, 300)));
    if (fixed) log.push(`카페 이름 채움: 글 ${fixed}건`);
  }
  const items = normalizeExternal(body);
  const ctx = buildContext(await getSettings());
  const settings = ctx.settings;
  const created = items.length ? await ingest(items, ctx, log) : [];
  // 이미 저장된 글도 게시판 목록에서 새로 본 조회수·댓글수로 고침 (처음 RSS·예전 확장으로 들어와 숫자가 비었거나 낡은 글)
  // 이미 저장된 글의 조회수·댓글수 (수집 도우미가 게시판 목록에서 본 숫자)
  const counts = Array.isArray(body.counts) ? normalizeExternal({ items: body.counts.slice(0, 300) }) : [];
  // 조회수를 못 읽은 게시판의 목록 한 줄 모양 (읽는 방법을 고치려고 남김)
  if (Array.isArray(body.debugRows) && body.debugRows.length) {
    await setState("ext_debug_rows", { at: new Date(), rows: body.debugRows.slice(0, 5).map((r) => ({ board: String(r.board || "").slice(0, 40), stat: String(r.stat || "").slice(0, 80), html: String(r.html || "").slice(0, 5000) })) });
    log.push(`목록 모양 받음: ${body.debugRows.map((r) => r.board).join(",")}`);
  }
  try { await refreshCounts([...items, ...counts], created, log); } catch (e) { log.push(`조회수·댓글수 고침 오류: ${e.message}`.slice(0, 140)); }
  if (created.length) await (await import("./topStats.js")).updateTop(created).catch(() => {});
  if (created.length) {
    try { const n = await (await import("./newsComments.js")).queueNews(created); if (n) log.push(`뉴스 댓글 대기열 +${n}`); }
    catch (e) { log.push(`뉴스 댓글 대기열 오류: ${e.message}`.slice(0, 140)); }
    try { const n = await (await import("./cafeAuthors.js")).queueCafe(created); if (n) log.push(`동호회 닉네임 대기열 +${n}`); }
    catch (e) { log.push(`동호회 닉네임 대기열 오류: ${e.message}`.slice(0, 140)); }
  }
  // 수집 도우미가 알아 온 동호회 이슈 글 작성자 닉네임 → 지역 추정
  if (body.cafeAuthors && typeof body.cafeAuthors === "object") {
    const r = await (await import("./cafeAuthors.js")).applyCafeAuthors(body.cafeAuthors);
    log.push(`동호회 닉네임 ${Object.keys(body.cafeAuthors).length}건 확인 · 저장 ${r.saved} · 지역 추정 ${r.region}`);
  }
  // 수집 도우미가 찾아 온 네이버 뉴스 판 (구글·언론사 주소로 들어온 이슈 기사)
  if (body.newsFind && typeof body.newsFind === "object") {
    const r = await (await import("./newsComments.js")).applyFind(body.newsFind);
    if (r.tried) log.push(`네이버판 찾기 ${r.tried}건 · 찾음 ${r.found}건`);
  }
  // 수집 도우미가 알아 온 네이버 뉴스 댓글 수
  if (body.newsComments && typeof body.newsComments === "object") {
    const n = await (await import("./newsComments.js")).applyNewsComments(body.newsComments);
    log.push(`뉴스 댓글수 ${Object.keys(body.newsComments).length}건 확인${n ? `, 바뀜 ${n}건` : ""}`);
  }
  if (created.length) await autoAnalyze(created, settings, secrets, log);
  if (created.length) await sendAlerts(created, ctx, secrets, log);
  if (body.naver) log.unshift(String(body.naver).slice(0, 120));
  const run = { at: Timestamp.now(), received: items.length, created: created.length, client: String(body.client || "").slice(0, 60), naver: String(body.naver || "").slice(0, 120), log };
  const prev = await getState("ext_runs");
  await Promise.all([
    setState("ext_runs", { items: [run, ...(prev.items || [])].slice(0, 30) }),
    db.doc("status/main").set({ extLast: run }, { merge: true }),
  ]);
  return { received: items.length, created: created.length };
}

// 사고·화재 검색어를 일반 검색어 3개마다 하나씩 끼워 넣음 → 수집 도우미(네이버)가 사고 기사를 약 50분마다 다시 찾음 (일반 순서대로면 4시간에 한 번)
const PRIORITY_Q = ["차량 화재", "승용차 화재", "차량 불", "주차장 차량 화재", "전기차 화재", "트럭 화재", "화물차 화재", "버스 화재", "급발진", "차량 돌진"];
function withPriority(base) {
  const rest = base.filter((q) => !PRIORITY_Q.includes(q));
  const out = [];
  let k = 0;
  rest.forEach((q, i) => { out.push(q); if (i % 3 === 2) out.push(PRIORITY_Q[k++ % PRIORITY_Q.length]); });
  return out;
}

// 수집 도우미가 5분마다 받아 가는 설정: 네이버 검색어·종류 (서버가 네이버에 막혀 PC 크롬이 대신 검색)
export async function extensionConfig(secrets) {
  const settings = await getSettings();
  const ctx = buildContext(settings);
  const useExt = settings.collect.naverByExtension !== false && !parseKeys(secrets.naverKeys).length;
  return {
    naver: {
      on: useExt,
      kinds: ["news", "blog", "cafe"].filter((k) => settings.collect.naver?.[k]),
      queries: withPriority(collectQueries(ctx.compiled)),
      perRun: Number(settings.collect.extNaverPerRun) || 12,
    },
    favCafes: (settings.favCafes || []).map((c) => ({ id: c.id, name: c.name })),
    cafeLookup: await (await import("./cafeNames.js")).unknownCafes(15), // 이름을 알아 와 줄 카페
    newsFind: await (await import("./newsComments.js")).dueFind(3), // 구글·언론사 주소 기사의 네이버 뉴스 판을 네이버 뉴스 검색으로 찾음
    newsComments: await (await import("./newsComments.js")).dueNews(6), // 수집 도우미가 기사를 실제로 열어 댓글 수를 읽음
    cafeAuthors: await (await import("./cafeAuthors.js")).dueCafe(6), // 동호회 이슈 글을 열어 작성자 닉네임을 읽음 (지역 추정용)
  };
}

// 게시판 목록의 조회수·댓글수가 지난번과 달라진 글만 고침 (마지막으로 본 숫자를 기억해 읽기·쓰기를 줄임)
async function refreshCounts(items, created, log) {
  const st = await getState("ext_counts");
  const m = st.m || {};
  const createdIds = new Set(created.map((p) => p.id));
  const changed = [];
  for (const it of items) {
    if (it.views === null && it.comments === null) continue;
    const id = hash(canonicalUrl(it.url));
    const key = `${it.views ?? ""}|${it.comments ?? ""}`;
    if (m[id] === key) continue;
    delete m[id];
    m[id] = key;
    if (!createdIds.has(id)) changed.push({ id, it });
  }
  if (changed.length) {
    const w = db.bulkWriter();
    w.onWriteError(() => false); // 저장 안 된 글(제외어 등)은 건너뜀
    let ok = 0;
    await Promise.all(changed.map(({ id, it }) => {
      const patch = {};
      if (it.views !== null) patch.views = it.views;
      if (it.comments !== null) patch.comments = it.comments;
      return w.update(db.doc(`posts/${id}`), patch).then(() => ok++).catch(() => {});
    }).concat(w.close()));
    if (ok) {
      log.push(`게시판 조회수·댓글수 고침: ${ok}건`);
      const snaps = await db.getAll(...changed.slice(0, 300).map(({ id }) => db.doc(`posts/${id}`)));
      const posts = snaps.filter((d) => d.exists).map((d) => ({ id: d.id, ...d.data() }));
      if (posts.length) await (await import("./topStats.js")).updateTop(posts).catch(() => {});
    }
  }
  const keys = Object.keys(m);
  if (keys.length > 4000) for (const k of keys.slice(0, keys.length - 4000)) delete m[k];
  await setState("ext_counts", { m });
}
