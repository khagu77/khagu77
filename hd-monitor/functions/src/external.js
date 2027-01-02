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
    // 관심 동호회 게시판 목록 글 (수집 도우미가 로그인된 크롬으로 읽음 · 본문 앞부분 포함): 이슈 글만 저장 (classify favList)
    const favList = !!it.favList && channel === "cafe";
    const extUrl = /^https?:\/\//.test(String(it.extUrl || "")) ? String(it.extUrl) : "";
    out.push({
      channel, url, extUrl, title, desc: String(it.desc || "").slice(0, favList ? 1500 : 400), favList, source: String(it.source || "").slice(0, 80),
      sourceId: String(it.sourceId || "").slice(0, 120), postedAt: d && !isNaN(d) ? d : null,
      requireMatch: !fromSearch && !favList, via: favList ? "ext:cafelist" : fromSearch ? `ext:naver:${channel}` : `ext:${channel}`, query: String(it.query || "").slice(0, 80),
      views: Number.isFinite(+it.views) && it.views !== null ? +it.views : null, comments: Number.isFinite(+it.comments) && it.comments !== null ? +it.comments : null,
    });
    // 게시판 목록에서 조회수는 읽었는데 댓글 표시가 없으면 = 댓글 0개
    const last = out[out.length - 1];
    if (["ppomppu", "bobae", "clien"].includes(channel) && last.views !== null && last.comments === null) last.comments = 0;
  }
  return out;
}

export async function ingestFromExtension(body, secrets) {
  // 일일동향 확장 프로그램 결과와 맞춤 (그 출처·기간의 이슈 목록을 똑같이)
  if (body.issueSync) return { issueSync: await (await import("./issueSync.js")).applyIssueSync({ ...body.issueSync, client: body.client }) };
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
  if (created.length) await autoAnalyze(created, settings, secrets, log).catch((e) => log.push(`자동 AI 분석 오류: ${e.message}`.slice(0, 140)));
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
//  extra: 새로 번지는 품질 이슈의 우선 검색어 (trend.js) — 사고 검색어와 번갈아 끼워 넣음
function withPriority(base, extra = []) {
  const pri = extra.length ? PRIORITY_Q.flatMap((q, i) => [q, extra[i % extra.length]]) : PRIORITY_Q;
  const rest = base.filter((q) => !pri.includes(q));
  const out = [];
  let k = 0;
  rest.forEach((q, i) => { out.push(q); if (i % 3 === 2) out.push(pri[k++ % pri.length]); });
  return out;
}

// 언론 전용 줄 (수집 도우미 1.7.0부터): 카톡 알림에서 가장 중요한 언론 사고 기사(사망·화재·급발진·시동꺼짐…)를 가장 자주 찾음
//  5분마다 네이버 검색 12번 중 언론에 8번: top 2 · core 2 · acc 1 · rest 3 (나머지 4번은 블로그·카페 순번)
//  top: 가장 중요한 사고 검색어 6개 — 각각 약 15분마다 · core: 다음 사고 검색어 — 약 30분마다
//  acc: 그 밖의 사고 검색어 (앞 단어 하나로 이미 찾는 '○○ 급발진'·'○○ 시동꺼짐' 등은 뺌) — 약 2시간마다
//  rest: 차종·브랜드 등 — 한 단어 검색어는 5개씩 '|'(또는)로 묶어 한 번에, 기사가 많은 '현대차·제네시스' 묶음은 2쪽(20건)까지 — 약 50분마다
const TOP_ACC = ["급발진", "전기차 화재", "차량 화재", "시동꺼짐", "자동차 사망", "차량화재"];
const CORE_ACC = ["전기차 사망", "승용차 화재", "자동차 화재", "차량 불", "차량 돌진", "역주행", "주차장 차량 화재", "트럭 화재", "화물차 화재", "버스 화재", "고속도로 화재", "터널 화재"];
const ACC_RE = /화재|불났|불$|\s불\s|급발진|시동꺼짐|돌진|역주행|쾅|사망|추돌/;
export function newsLane(queries) {
  const has = new Set(queries);
  const top = TOP_ACC.filter((q) => has.has(q) || PRIORITY_Q.includes(q) || q === "급발진" || q === "시동꺼짐");
  const core = [...CORE_ACC, ...PRIORITY_Q].filter((q, i, a) => a.indexOf(q) === i && !top.includes(q));
  const covered = (q) => q.split(/\s+/).some((w) => top.includes(w) || core.includes(w)); // '버스 급발진' ⊂ '급발진'
  const acc = queries.filter((q) => ACC_RE.test(q) && !top.includes(q) && !core.includes(q) && !(/\s/.test(q) && covered(q)));
  const groups = [];
  const multi = [];
  const singles = [];
  for (const q of queries) {
    if (ACC_RE.test(q) || top.includes(q) || core.includes(q)) continue;
    if (/\s/.test(q)) multi.push({ q, pages: 1 }); else singles.push(q);
  }
  for (let k = 0; k < singles.length; k += 5) {
    const g = singles.slice(k, k + 5);
    groups.push({ q: g.join(" | "), pages: g.some((x) => /^(현대|현대차|현대자동차|제네시스|hyundai|genesis)$/i.test(x)) ? 2 : 1 });
  }
  // '현대 산타페'·'현대차 전기차'처럼 묶음 속 한 단어로 이미 찾는 검색어는 언론 줄에서 뺌
  const inSingles = (q) => q.split(/\s+/).some((w) => singles.includes(w));
  return { top, core, acc, rest: [...groups, ...multi.filter((m) => !inSingles(m.q))], slots: { top: 2, core: 2, acc: 1, rest: 3 } };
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
      queries: withPriority(collectQueries(ctx.compiled), await (await import("./trend.js")).activeTrendQueries().catch(() => [])),
      perRun: Number(settings.collect.extNaverPerRun) || 12,
      newsLane: settings.collect.extNewsLane === false ? null : newsLane(collectQueries(ctx.compiled)),
    },
    favCafes: (settings.favCafes || []).map((c) => ({ id: c.id, name: c.name })),
    favCafeList: settings.collect.favCafeList !== false, // 관심 동호회 게시판 목록 직접 읽기 (검색에 안 나오는 글)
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
    if (it.favList) continue; // 관심 동호회 목록 글은 새 글만 오므로 저장 때 숫자가 같이 들어감 (매번 고치면 쓰기가 늘어남)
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
