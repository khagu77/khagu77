// 수집한 글 저장: 분류 → 언론 유사 제목 묶기 → 새 글만 저장 → 일별 통계·실시간 피드 갱신
import { db, FieldValue, Timestamp, getState, setState } from "./db.js";
import { classify, safeKinds, modelOf } from "./classify.js";
import { findSimilar, normTitle } from "./similarity.js";
import { canonicalUrl, hash, kstParts, pool, statDay, statTime } from "./util.js";

import { siteOf } from "./site.js";
import { itypeFields, issueTypeOf, svcOf } from "./issuetype.js";
export { siteOf };

// 같은 기사 판단 (언론사 + 제목이 같음) · 'KBS 뉴스'와 'KBS', '노컷뉴스'와 '노컷'은 같은 언론사로
const pressKey = (s) => String(s || "").toLowerCase().replace(/\s+/g, "").replace(/(뉴스|news)$/, "");
export const sameKey = (title, source) => `${pressKey(source)}|${normTitle(title)}`;
export const isNaverArticle = (u) => /n\.news\.naver\.com\/mnews\/article\//.test(String(u || ""));

const num = (k, v) => (v !== null && v !== undefined && v !== "" && Number.isFinite(+v) && +v >= 0 ? { [k]: Math.round(+v) } : {});
const toTs = (d) => (d instanceof Date && !isNaN(d) ? Timestamp.fromDate(d) : null);

export function buildPost(item, cls, now) {
  let posted = item.postedAt instanceof Date && !isNaN(item.postedAt) ? item.postedAt : null;
  if (posted && posted.getTime() > now.getTime() + 10 * 60e3) posted = null; // 미래 시각(잘못 읽은 날짜)은 버림
  if (posted && item.via === "community" && now.getTime() - posted.getTime() > 3 * 86400e3) posted = null; // 게시판 최신 목록인데 오래된 날짜 = 잘못 읽음
  const out = {
    channel: item.channel,
    title: String(item.title || "").slice(0, 300),
    desc: String(item.desc || "").slice(0, 400),
    // 유튜브는 설명 뒤쪽에 키워드가 있는 경우가 많아, 다시 분류할 때 쓰도록 설명 전체를 따로 보관
    ...((item.channel === "youtube" || item.via === "community" || item.via === "ext:cafelist") && String(item.desc || "").length > 400 ? { descFull: String(item.desc).slice(0, item.channel === "youtube" ? 3000 : 2000) } : {}),
    url: item.channel === "youtube" && item.short && item.vid ? `https://www.youtube.com/shorts/${item.vid}` : item.url,
    source: String(item.source || "").slice(0, 80),
    sourceId: String(item.sourceId || "").slice(0, 120),
    postedAt: toTs(posted),
    postedDay: item.postedDay || null,
    collectedAt: Timestamp.fromDate(now),
    time: Timestamp.fromDate(posted || now),
    thumb: item.thumb || null,
    // 조회수 · 댓글수 · 좋아요 (수집할 때 보이는 곳만: 유튜브 관심 채널 · 인스타그램 · 게시판 댓글 수)
    ...num("views", item.views), ...num("comments", item.comments), ...num("likes", item.likes),
    ...(item.channel === "youtube" && (typeof item.short === "boolean" || /#shorts?(?![a-z0-9])/i.test(`${item.title} ${item.desc || ""}`)) ? { short: item.short === true || /#shorts?(?![a-z0-9])/i.test(`${item.title} ${item.desc || ""}`) } : {}),
    site: item.site || siteOf(item),
    via: item.via || "",
    query: item.query || "",
    ...(item.ytSys ? { ytSys: true } : {}), // 유튜브 분석 시스템에서 가져온 영상 (다시 분류할 때도 저장 유지)
    ...(item.leakWatch ? { leakWatch: true } : {}), // 인스타 유출 감시 계정 글 (다시 분류할 때도 꼭 받을 글로)
    ...cls,
    dupOf: null,
    dupCount: 0,
    memo: "",
    star: false,
    hidden: false,
  };
  // 이슈 구분 (품질·응대·결품·리콜·사건・사고·보안・유출) + 사고 낱말
  return { ...out, ...itypeFields(out) };
}

export async function ingest(items, ctx, log) {
  const now = new Date();
  // 카페 이름: 장부에서 채우고, 새로 본 이름은 장부에 기억
  try { const { fillCafeNames } = await import("./cafeNames.js"); await fillCafeNames(items); } catch (e) { log.push(`카페 이름 장부: ${e.message}`.slice(0, 120)); }
  const byId = new Map();
  for (const it of items) {
    if (!it || !it.url || !it.title) continue;
    const id = hash(canonicalUrl(it.url));
    if (!byId.has(id)) byId.set(id, it);
  }
  if (!byId.size) return [];

  const dupTh = Number(ctx.settings.collect.newsDupThreshold) || 0.8;
  const recentDoc = await getState("news_recent");
  const cutoff = now.getTime() - 48 * 3600e3;
  const recent = (recentDoc.items || []).filter((x) => x.at > cutoff);
  // 같은 기사 기억: 언론사+제목 → 저장된 글 (구글 뉴스는 같은 기사도 수집할 때마다 주소가 바뀌어 주소만으로는 못 거름)
  const same = new Map(recent.filter((x) => x.k).map((x) => [x.k, x]));
  const merges = [];

  const docs = [];
  // 네이버 뉴스판을 먼저 처리 → 같은 기사는 네이버 주소 글이 기준이 됨
  const entries = [...byId].sort((a, b) => isNaverArticle(b[1].url) - isNaverArticle(a[1].url));
  for (const [id, it] of entries) {
    const cls = classify(it, ctx);
    if (!cls) continue;
    const data = buildPost(it, cls, now);
    if (data.channel === "news") {
      const k = sameKey(data.title, data.source);
      const ex = same.get(k);
      if (ex && ex.id !== id) {
        // 같은 언론사·같은 제목 = 같은 기사 → 새 글로 저장하지 않음 · 기존 글이 구글 뉴스판이면 네이버 주소로 보강 (네이버 기준)
        if (isNaverArticle(data.url) && !ex.nv) { merges.push({ id: ex.id, data }); ex.nv = true; }
        continue;
      }
      const sim = findSimilar(data.title, recent.filter((x) => !x.d), dupTh);
      if (sim && sim.item.id !== id) data.dupOf = sim.item.id;
      const mem = { id, t: data.title, at: now.getTime(), k, nv: isNaverArticle(data.url), ...(data.dupOf ? { d: 1 } : {}) };
      same.set(k, mem);
      data._mem = mem;
    }
    docs.push({ id, data });
  }

  const created = [];
  const upgraded = [];
  await pool(docs, 12, async ({ id, data }) => {
    const mem = data._mem;
    delete data._mem;
    try {
      await db.doc(`posts/${id}`).create(data);
      created.push({ id, ...data });
      if (mem) recent.push(mem); // 같은 기사 기억 (유사 기준 목록은 대표 기사만: d 없음)
    } catch (e) {
      if (e.code !== 6) throw e; // 6 = 이미 있음 (다른 검색어로 이미 저장된 글)
      // 이미 가비지로 저장된 글이 이번엔 이슈로 판단되면 이슈로 올림
      // (예: 유튜브 검색 결과의 짧은 설명으로는 키워드가 없었는데, 관심 채널 RSS 의 전체 설명에는 있음)
      if (data.isIssue || data.must) {
        const ref = db.doc(`posts/${id}`);
        const old = (await ref.get()).data();
        if (old && !(old.isIssue || old.must) && !old.manualGarbage && old.extSync !== "out") {
          const patch = { targets: data.targets, kw: data.kw, kwGroups: data.kwGroups, isIssue: data.isIssue, must: data.must, alert: data.alert, fav: data.fav, cats: data.cats, itype: data.itype || "", itypeKw: data.itypeKw || [] };
          if (String(data.desc || "").length > String(old.desc || "").length) patch.desc = data.desc;
          if (data.descFull) patch.descFull = data.descFull;
          if (old.sentimentBy === "rule") patch.sentiment = data.sentiment;
          await ref.update(patch);
          upgraded.push({ old, next: { ...old, ...patch } });
        }
      }
    }
  });
  if (upgraded.length) {
    // 일별 통계도 가비지 → 이슈로 옮김 (수집한 날 기준) — statsDiff 로 시간대별 이슈·키워드·지역 등 모든 항목을 함께 맞춤
    //  (전엔 이슈·채널·성향만 옮겨서 '시간대별 이슈' 그래프 숫자가 어긋났음)
    const inc = {};
    const add = (dst, src) => { for (const [k, v] of Object.entries(src)) { if (typeof v === "object") add((dst[k] ||= {}), v); else dst[k] = (dst[k] || 0) + v; } };
    for (const { old, next } of upgraded) {
      add((inc[statDay(old)] ||= {}), statsDiff(old, next));
    }
    await Promise.all(Object.entries(inc).map(([day, d]) => { const data = asInc(d); return Object.keys(data).length ? db.doc(`stats/${day}`).set(data, { merge: true }) : null; }));
    log.push(`가비지 → 이슈로 올림: ${upgraded.length}건`);
  }

  // 새로 저장된 언론 기사만 유사도 기준 목록에 추가 · 대표 기사의 '유사 n건' 올리기
  const repInc = new Map();
  for (const p of created) {
    if (p.channel !== "news") continue;
    if (p.dupOf) repInc.set(p.dupOf, (repInc.get(p.dupOf) || 0) + 1);
  }
  await Promise.all([...repInc].map(([rid, n]) => db.doc(`posts/${rid}`).update({ dupCount: FieldValue.increment(n) }).catch(() => {})));
  // 구글 뉴스판으로 먼저 저장된 글에 같은 기사의 네이버 주소를 넣음 (N 표시 · 네이버 댓글 수 · 같은 글 한 건으로)
  await Promise.all(merges.map(({ id, data }) => {
    const patch = { url: data.url, via: data.via, site: data.site, naverMerged: true };
    if (typeof data.comments === "number") patch.comments = data.comments;
    return db.doc(`posts/${id}`).update(patch).catch(() => {});
  }));
  if (merges.length) log.push(`같은 기사 네이버판으로 합침: ${merges.length}건`);
  await setState("news_recent", { items: recent.slice(-2500) });

  if (created.length) await updateStats(created, now);
  // 키워드 자동 고도화: 새 글 제목에서 신차명·코드명 후보를 셈 (실패해도 수집에는 영향 없음)
  if (created.length) { try { const { tallyAutoTune } = await import("./autotune.js"); await tallyAutoTune(created); } catch (e) { log.push(`자동 고도화 집계 오류: ${e.message}`.slice(0, 120)); } }
  // 감시: 채널별 마지막 새 글 시각 · 이슈 급증 집계
  if (created.length) { try { const { tallyTrend } = await import("./trend.js"); await tallyTrend(created); } catch (e) { log.push(`새 이슈 집계 오류: ${e.message}`.slice(0, 120)); } }
  if (created.length) { try { const { noteCreated } = await import("./watch.js"); await noteCreated(created); } catch (e) { log.push(`감시 집계 오류: ${e.message}`.slice(0, 120)); } }
  log.push(`저장: 후보 ${docs.length}건 중 새 글 ${created.length}건`);
  return created;
}


// 동호회 글의 카페 주소 ID (모르면 이름 앞에 '이름:'을 붙여 구분)
export const cafeClub = (p) => {
  const id = String(p.sourceId || "");
  if (id && !id.startsWith("#")) return id.toLowerCase();
  const m = String(p.url || "").match(/cafe\.naver\.com\/(?!f-e\/|ca-fe\/)([\w-]+)\/\d+/);
  return m ? m[1].toLowerCase() : `이름:${String(p.source || "기타").replace(/[.~*/[\]]/g, " ").trim().slice(0, 80)}`;
};

export function statsDelta(posts) {
  const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  const d = { total: 0, issue: 0, garbage: 0, ch: {}, cat: {}, sent: {}, hour: {}, hourIssue: {}, kw: {}, kwIssue: {}, grp: {}, favCafe: {}, favYt: {}, chIssue: {}, sentIssue: {}, shortCat: {}, favYtShort: {}, safe: {}, itype: {}, itypeCh: {}, itypeSent: {}, svcAt: {}, qModel: {}, accKw: {}, region: {}, regionModel: {}, cafeModel: {}, regionFav: {}, regionModelFav: {} };
  for (const p of posts) {
    const hr = String(kstParts(statTime(p)).hour).padStart(2, "0");
    d.total++;
    inc(d.ch, p.channel);
    inc(d.sent, p.sentiment);
    inc(d.hour, hr);
    if (p.channel === "youtube" && p.short) for (const c of p.cats || []) inc(d.shortCat, c); // 카테고리별 쇼츠(릴스) 수 → 릴스 제외 건수
    for (const c of p.cats || []) inc(d.cat, c);
    if (p.isIssue || p.must) {
      d.issue++;
      inc(d.hourIssue, hr); // 대시보드 '오늘' 시간대별 이슈 게시물
      for (const k of p.kw || []) inc(d.kwIssue, k.replace(/[.~*/[\]]/g, " ").trim() || "기타"); // 대시보드 '많이 걸린 키워드' (이슈 글만)
      inc(d.chIssue, p.channel);
      inc(d.sentIssue, p.sentiment);
    } else d.garbage++;
    for (const k of p.kw || []) inc(d.kw, k.replace(/[.~*/[\]]/g, " ").trim() || "기타");
    // 대시보드 '차량 안전 이슈 추이': 이슈 글을 화재 · 급발진/돌진 · 시동꺼짐으로 (글 하나는 종류마다 한 번만)
    if (p.isIssue || p.must) for (const k of safeKinds(p)) inc(d.safe, k);
    // 대시보드 '이슈 구분별': 구분별 · 구분×채널 · 사건・사고 낱말 (담당자가 바꾼 구분 그대로)
    { const it = issueTypeOf(p); if (it) { inc(d.itype, it); inc((d.itypeCh[it] ||= {}), p.channel); inc((d.itypeSent[it] ||= {}), p.sentiment || "neu"); if (it === "service") inc(d.svcAt, svcOf(p)); if (it === "quality") { const m = modelOf(p); if (m && m !== "차종 미상") inc(d.qModel, m); } if (it === "accident") for (const w of p.itypeKw || []) inc(d.accKw, w); } }
    if ((p.isIssue || p.must) && p.region) { inc(d.region, p.region); const m = modelOf(p); if (m) inc((d.regionModel[p.region] ||= {}), m); }
    // 대시보드 지도·차종·동호회 순위는 관심 동호회 글만 (관심 동호회 몫을 따로 셈)
    if ((p.isIssue || p.must) && p.region && p.fav && p.channel === "cafe") { inc(d.regionFav, p.region); const m = modelOf(p); if (m) inc((d.regionModelFav[p.region] ||= {}), m); } // 동호회 닉네임으로 추정한 지역 · 지역별 차종
    for (const g of p.kwGroups || []) inc(d.grp, g);
    // 카페 주소 ID·채널 ID 를 모르면 이름으로 (빈 이름표는 통계에서 빠지던 문제)
    const favKey = (x) => String(x.sourceId || x.source || "기타").replace(/[.~*/[\]]/g, " ").trim().slice(0, 100) || "기타";
    if (p.fav && p.channel === "cafe") inc(d.favCafe, favKey(p));
    // 대시보드 '동호회 이슈 순위': 차종이 확인된 동호회 이슈 글을 동호회(카페 주소 ID)별 · 차종별로
    //  (이름은 동호회가 바꾸거나 글마다 달라 같은 동호회가 나뉘므로 주소 ID 로 셈 · 화면에서 이름으로 바꿔 보여 줌)
    if ((p.isIssue || p.must) && p.channel === "cafe") { const m = modelOf(p); if (m && m !== "차종 미상") inc((d.cafeModel[cafeClub(p)] ||= {}), m); }
    if (p.fav && p.channel === "youtube") inc(d.favYt, favKey(p));
    if (p.fav && p.channel === "youtube" && p.short) inc(d.favYtShort, favKey(p)); // 관심 유튜브 TOP 의 채널별 숏츠 수
  }
  return d;
}

// 글 하나가 바뀔 때 일별 통계 차이 (바뀐 뒤 − 바뀌기 전) — 이슈/가비지·채널·성향·시간대·지역·차종·안전 등 모든 항목이 함께 맞게
export function statsDiff(before, after) {
  const a = statsDelta([before]), b = statsDelta([after]), out = {};
  const walk = (x, y, o) => {
    for (const k of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) {
      const u = x?.[k], v = y?.[k];
      if (typeof u === "object" || typeof v === "object") { const sub = {}; walk(u, v, sub); if (Object.keys(sub).length) o[k] = sub; }
      else { const d = (v || 0) - (u || 0); if (d) o[k] = d; }
    }
  };
  walk(a, b, out);
  return out;
}

// 주의: merge 저장에서 빈 묶음 {} 은 기존 값을 통째로 지움 → 빈 묶음은 아예 빼고 저장
export const asInc = (o) => {
  if (typeof o === "number") return FieldValue.increment(o);
  const r = {};
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === "object" && !Object.keys(v).length) continue;
    r[k] = asInc(v);
  }
  return r;
};

// 실시간 피드: 한 번에 많이 들어오는 채널(블로그 등)이 다른 채널을 밀어내지 않도록 채널별로 번갈아 고름 (이슈 글 먼저 · 최신순)
export function pickForFeed(created, n) {
  const by = new Map();
  for (const p of [...created].sort((a, b) => Number(!!(b.isIssue || b.must)) - Number(!!(a.isIssue || a.must)) || b.time.toMillis() - a.time.toMillis())) {
    if (!by.has(p.channel)) by.set(p.channel, []);
    by.get(p.channel).push(p);
  }
  const out = [];
  while (out.length < n && [...by.values()].some((l) => l.length)) for (const l of by.values()) if (l.length && out.length < n) out.push(l.shift());
  return out.sort((a, b) => b.time.toMillis() - a.time.toMillis());
}

async function updateStats(created, now) {
  // 글이 쓰인 날로 나눠 그날 통계에 더함 (어제 쓰이고 오늘 수집된 글은 어제 통계로)
  const byDay = {};
  for (const p of created) (byDay[statDay(p)] ||= []).push(p);
  await Promise.all(Object.entries(byDay).map(([day, ps]) => db.doc(`stats/${day}`).set({ day, ...asInc(statsDelta(ps)), updatedAt: Timestamp.fromDate(now) }, { merge: true })));
  // 실시간 피드 (대시보드 화면이 문서 하나만 구독)
  const liveRef = db.doc("status/live");
  const snap = await liveRef.get();
  const prev = snap.exists ? snap.data().items || [] : [];
  const prevIss = snap.exists ? snap.data().issues || prev.filter((x) => x.isIssue) : [];
  const row = (p) => ({ id: p.id, site: p.site || null, sourceId: p.sourceId || "", title: p.title, channel: p.channel, source: p.source, url: p.url, time: p.time, sentiment: p.sentiment, sentimentBy: p.sentimentBy || "rule", isIssue: !!(p.isIssue || p.must), kw: (p.kw || []).slice(0, 3), ...(issueTypeOf(p) ? { it: issueTypeOf(p), itk: (p.itypeKw || []).slice(0, 3) } : {}) });
  const next = pickForFeed(created, 40).map(row);
  // 피드 '이슈' 탭용: 이슈 글만 따로 40건 (전체 목록에 섞이면 금방 밀려나서)
  const iss = created.filter((p) => (p.isIssue || p.must) && !p.excluded);
  const nextIss = iss.length ? pickForFeed(iss, 40).map(row) : [];
  await liveRef.set({ items: [...next, ...prev].slice(0, 40), issues: [...nextIss, ...prevIss.filter((x) => !nextIss.some((y) => y.id === x.id))].slice(0, 40), at: Timestamp.fromDate(now) });
}
