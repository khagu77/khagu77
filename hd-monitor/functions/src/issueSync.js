// 일일동향 확장 프로그램(온라인 오전 일일동향 수집) 결과와 맞춤 (담당자 요청 2027-01-02)
//  같은 출처(확장이 끝까지 수집한 동호회·자동차 커뮤니티) · 같은 기간(보통 전일 07:30 ~ 금일 07:30)의 이슈 목록을 확장 결과와 똑같이:
//   - 확장이 찾은 부정 이슈 → 이슈로 (구분 품질·응대·결품도 확장 판정대로) · 시스템에 없던 글은 새로 저장
//   - 확장 결과에 없는 그 출처·기간의 이슈 글 → 이슈 표시만 내림 (extSync "out" · 가비지로 옮기지는 않음)
//   - 담당자가 직접 정한 글(직접 이슈 · 직접 가비지)은 담당자 결정을 따름
//   - 지난 글이라 카톡 알림은 보내지 않음 · 일별 통계는 바뀐 만큼 맞춤
import { db, getSettings, setState } from "./db.js";
import { buildContext, classify, categoriesFor } from "./classify.js";
import { buildPost, statsDiff, statsDelta, asInc, cafeClub } from "./store.js";
import { itypeFields } from "./issuetype.js";
import { canonicalUrl, hash, statDay } from "./util.js";

export const EXT_CAT = { 품질: "quality", 응대: "service", 결품: "stock" };

// 같은 글인지 보는 열쇠 (주소 모양이 조금 달라도 같은 글이면 같게)
export function postKey(url) {
  let u;
  try { u = new URL(String(url || "")); } catch { return ""; }
  const h = u.hostname.replace(/^(m|www)\./, "");
  if (h === "cafe.naver.com") {
    const m = u.pathname.match(/^\/([\w-]+)\/(\d+)/);
    if (m && !/^(f-e|ca-fe)$/i.test(m[1])) return `cafe:${m[1].toLowerCase()}/${m[2]}`;
    const n = u.pathname.match(/\/cafes\/(\d+)\/articles\/(\d+)/);
    if (n) return `cafenum:${n[1]}/${n[2]}`;
    const cl = u.searchParams.get("clubid"), art = u.searchParams.get("articleid");
    return cl && art ? `cafenum:${cl}/${art}` : "";
  }
  if (/bobaedream\.co\.kr$/.test(h)) { const no = u.searchParams.get("No") || u.searchParams.get("no"); if (no) return `bobae:${u.searchParams.get("code") || ""}/${no}`; }
  if (/clien\.net$/.test(h)) { const m = u.pathname.match(/\/service\/board\/(\w+)\/(\d+)/); if (m) return `clien:${m[1]}/${m[2]}`; }
  if (/ppomppu\.co\.kr$/.test(h)) { const id = u.searchParams.get("id"), no = u.searchParams.get("no"); if (id && no) return `ppomppu:${id}/${no}`; }
  return canonicalUrl(url);
}
// 글 주소 → 시스템 채널 (카페 · 보배드림 · 클리앙 · 뽐뿌)
export function channelOf(url) {
  const k = postKey(url);
  if (/^cafe/.test(k)) return "cafe";
  const m = k.match(/^(bobae|clien|ppomppu):/);
  return m ? m[1] : "";
}
// 커뮤니티 게시판 주소(목록) 또는 채널 이름 → 시스템 채널
export function siteChannel(u) {
  const x = String(u || "");
  if (["bobae", "clien", "ppomppu"].includes(x)) return x;
  return /bobaedream\.co\.kr/.test(x) ? "bobae" : /clien\.net/.test(x) ? "clien" : /ppomppu\.co\.kr/.test(x) ? "ppomppu" : "";
}
const clubOfKey = (k) => (k.match(/^cafe:([^/]+)\//) || [])[1] || "";

// 확장이 보낸 한 건 → 시스템에 붙일 값
export function extFields(row, now) {
  const itype = EXT_CAT[String(row.category || "").trim()] || "";
  return {
    isIssue: true, extSync: "issue", extAt: now,
    extCat: String(row.category || "").slice(0, 10), extCar: String(row.car || "").slice(0, 30), extSummary: String(row.summary || "").slice(0, 300),
    ...(itype ? { itypeExt: itype } : {}),
  };
}

// 확장 결과에 없는데 내릴 글인지 (그 출처·기간의 이슈 글 · 담당자 결정 글은 빼고)
export function shouldDemote(p, { start, end, clubs, comms, keep }) {
  if (!(p.isIssue || p.must) || p.manualIssue || p.manualGarbage || p.excluded) return false;
  const t = p.time?.toMillis ? p.time.toMillis() : +new Date(p.time || 0);
  if (!(t >= start && t < end)) return false;
  const inScope = p.channel === "cafe" ? clubs.has(cafeClub(p)) : comms.has(p.channel);
  if (!inScope) return false;
  return !keep.has(postKey(p.url));
}

export async function applyIssueSync(sync) {
  const now = new Date();
  const start = Number(sync?.range?.start), end = Number(sync?.range?.end);
  if (!(start > 0 && end > start && end - start <= 4 * 86400e3)) throw new Error("일일동향 기간이 없거나 잘못됨");
  const rows = (Array.isArray(sync.rows) ? sync.rows : []).slice(0, 1000).filter((r) => r && /^https:\/\//.test(String(r.url || "")) && r.title && channelOf(r.url));
  const ctx = buildContext(await getSettings());
  // 확장이 끝까지 수집한 출처만 '똑같이 맞춤' 대상 (중간에 막힌 곳의 글까지 내리면 안 됨) · 중지된 수집이면 더하기만
  const clubs = new Set(sync.stopped ? [] : (sync.cafes || []).map((x) => String(x).toLowerCase()).filter(Boolean));
  const comms = new Set(sync.stopped ? [] : (sync.communities || []).map(siteChannel).filter(Boolean));
  // 그 기간 글 (작성 시각 기준 · 앞뒤 1시간 여유)
  const snap = await db.collection("posts").where("time", ">=", new Date(start - 3600e3)).where("time", "<", new Date(end + 3600e3)).get();
  const byKey = new Map();
  for (const d of snap.docs) { const p = d.data(); if (!["cafe", "bobae", "clien", "ppomppu"].includes(p.channel)) continue; const k = postKey(p.url); if (k && !byKey.has(k)) byKey.set(k, d); }
  // 기간 밖에 저장된 같은 글 (작성 시각을 다르게 읽은 경우): 주소로 바로 찾음
  const keep = new Set(rows.map((r) => postKey(r.url)));
  const miss = rows.filter((r) => !byKey.has(postKey(r.url)));
  if (miss.length) {
    const refs = miss.map((r) => db.doc(`posts/${hash(canonicalUrl(r.url))}`));
    for (let i = 0; i < refs.length; i += 300) for (const d of await db.getAll(...refs.slice(i, i + 300))) if (d.exists) byKey.set(postKey(d.data().url), d);
  }
  const inc = {};
  const add = (day, diff) => { const go = (src, dst) => { for (const [k, v] of Object.entries(src)) { if (typeof v === "object") go(v, (dst[k] ||= {})); else dst[k] = (dst[k] || 0) + v; } }; go(diff, (inc[day] ||= {})); };
  const writer = db.bulkWriter();
  const touched = [];
  let up = 0, same = 0, made = 0, held = 0, down = 0;
  const created = [];
  for (const r of rows) {
    const k = postKey(r.url);
    const d = byKey.get(k);
    const ext = extFields(r, now);
    if (d) {
      const p = d.data();
      if (p.manualGarbage) { held++; continue; } // 담당자가 가비지로 옮긴 글은 그대로
      const next = { ...ext, excluded: false };
      if (!(p.isIssue || p.must)) next.alert = false; // 새로 이슈가 된 지난 글: 자가점검이 카톡을 다시 보내지 않게
      if (p.sentimentBy !== "manual") { next.sentiment = "neg"; next.sentimentBy = "ext"; next.sentimentReason = `일일동향 ${ext.extCat || "부정 이슈"}`; }
      const after = { ...p, ...next };
      next.cats = categoriesFor(after, ctx.categories);
      Object.assign(next, itypeFields({ ...after, cats: next.cats }));
      const was = !!(p.isIssue || p.must) && p.extSync === "issue" && p.itype === next.itype;
      writer.update(d.ref, next);
      add(statDay(p), statsDiff(p, { ...after, ...next }));
      touched.push(d.id);
      was ? same++ : up++;
    } else {
      // 시스템에 없던 글: 새로 저장 (분류 규칙 결과에 확장 판정을 덮어씀)
      const channel = channelOf(r.url);
      const club = channel === "cafe" ? clubOfKey(k) : "";
      const url = channel === "cafe" && club ? `https://cafe.naver.com/${club}/${k.split("/").pop()}` : r.url;
      const item = { channel, title: String(r.title).slice(0, 300), desc: String(r.excerpt || "").slice(0, 1500), url, source: String(r.community || "").slice(0, 80), sourceId: club, postedAt: r.ts ? new Date(+r.ts) : null, via: "ext:daily", views: r.views, comments: r.ccount, requireMatch: false };
      const cls = classify(item, ctx) || { targets: [], kw: [], kwGroups: [], isIssue: false, must: false, alert: false, fav: channel === "cafe" && ctx.favCafes.has(club), cats: [], sentiment: "neg", sentimentBy: "rule" };
      const data = buildPost(item, cls, now);
      Object.assign(data, extFields(r, now), { alert: false, sentiment: "neg", sentimentBy: "ext", sentimentReason: `일일동향 ${r.category || "부정 이슈"}` });
      data.cats = categoriesFor(data, ctx.categories);
      Object.assign(data, itypeFields(data));
      const id = hash(canonicalUrl(url));
      writer.create(db.doc(`posts/${id}`), data).catch(() => {});
      created.push({ id, ...data });
      touched.push(id);
      made++;
    }
  }
  // 확장 결과에 없는 그 출처·기간의 이슈 글 → 이슈 표시만 내림
  const opt = { start, end, clubs, comms, keep };
  for (const d of snap.docs) {
    const p = d.data();
    if (!shouldDemote(p, opt)) continue;
    const next = { isIssue: false, must: false, alert: false, extSync: "out", extAt: now };
    const after = { ...p, ...next };
    next.cats = categoriesFor(after, ctx.categories);
    Object.assign(next, itypeFields({ ...after, cats: next.cats }));
    writer.update(d.ref, next);
    add(statDay(p), statsDiff(p, { ...after, ...next }));
    touched.push(d.id);
    down++;
  }
  for (const p of created) add(statDay(p), statsDelta([p]));
  for (const [day, fields] of Object.entries(inc)) { const data = asInc(fields); if (Object.keys(data).length) writer.set(db.doc(`stats/${day}`), data, { merge: true }); }
  await writer.close();
  if (touched.length) { try { await (await import("./topStats.js")).syncTopFlags(touched.slice(0, 2000)); } catch (e) { console.error("syncTopFlags", e); } }
  const result = { at: now, range: { start, end }, rows: rows.length, issue: up, same, created: made, held, demoted: down, cafes: clubs.size, comms: comms.size, stopped: !!sync.stopped, client: String(sync.client || "").slice(0, 60) };
  await setState("issue_sync", result);
  return result;
}
