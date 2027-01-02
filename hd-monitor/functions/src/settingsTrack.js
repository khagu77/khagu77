// 설정 변경 기록 · 저장 · 최근 N일 다시 분류 (트리거 없이 저장하는 쪽에서 직접 부름)
import { db, getSettings, SETTINGS_REF, FieldValue } from "./db.js";
import { buildContext, classify, categoriesFor } from "./classify.js";
import { statsDelta } from "./store.js";
import { itypeFields } from "./issuetype.js";
import { kstParts } from "./util.js";

export const TRACK_KEYS = ["keywordGroups", "categories", "favCafes", "favYoutube", "lexicon"];
const NAMES = { keywordGroups: "키워드", categories: "카테고리", favCafes: "관심 동호회", favYoutube: "관심 유튜브", lexicon: "성향 사전" };

// 하루치 글을 지금 설정으로 다시 분류 + 그날 통계 다시 계산
async function reclassDay(day, ctx) {
  const start = new Date(Date.parse(`${day}T00:00:00+09:00`));
  const end = new Date(start.getTime() + 86400e3);
  const snap = await db.collection("posts").where("time", ">=", start).where("time", "<", end).get(); // 그날 쓰인 글 (통계는 작성일 기준)
  const keep = [];
  const writer = db.bulkWriter();
  let changed = 0;
  for (const d of snap.docs) {
    const p = d.data();
    const cls = p.manualGarbage ? null : classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
    const next = p.manualGarbage ? { ...p } : cls
      ? { ...p, targets: cls.targets, kw: cls.kw, kwGroups: cls.kwGroups, isIssue: cls.isIssue, alert: cls.alert, fav: cls.fav, must: cls.must, cats: cls.cats, unknownModel: !!cls.unknownModel,
          sentiment: p.sentimentBy === "rule" ? cls.sentiment : p.sentiment }
      : { ...p, cats: [], isIssue: false, excluded: true };
    // 담당자가 '가비지에서 제외'한 글은 다시 분류해도 이슈로 남음
    if (p.manualIssue && !next.excluded && !next.isIssue) { next.isIssue = true; next.cats = categoriesFor({ ...next, channel: p.channel }, ctx.categories); }
    // 일일동향 확장 프로그램과 맞춘 글: 확장이 찾은 부정 이슈는 이슈로, 확장에 없던 글은 이슈 아님으로 (담당자가 직접 정한 글은 담당자 결정)
    if (p.extSync === "issue" && !p.manualGarbage) { if (next.excluded) { next.excluded = false; next.kw = p.kw || []; next.targets = p.targets || []; next.kwGroups = p.kwGroups || []; } next.isIssue = true; next.alert = !!p.alert; next.cats = categoriesFor({ ...next, channel: p.channel }, ctx.categories); }
    if (p.extSync === "out" && !p.manualIssue && !next.excluded) { next.isIssue = false; next.must = false; next.alert = false; next.cats = categoriesFor({ ...next, channel: p.channel }, ctx.categories); }
    // 관심 동호회·관심 유튜브에서 '이슈 제외'한 글은 다시 분류해도 관심 카테고리에 안 들어감 (카톡도 안 감)
    if (p.favOut && !next.excluded) { next.alert = false; next.cats = categoriesFor({ ...next, favOut: true, channel: p.channel }, ctx.categories); }
    // 이슈 구분도 지금 규칙으로 (담당자가 고른 구분 itypeManual 은 그대로 둠)
    Object.assign(next, next.excluded ? { itype: "", itypeKw: [] } : itypeFields(next));
    if (JSON.stringify([next.cats, next.kw, next.sentiment, !!next.excluded, !!next.unknownModel, !!next.alert, !!next.isIssue, next.itype || "", next.itypeKw || []]) !== JSON.stringify([p.cats, p.kw, p.sentiment, !!p.excluded, !!p.unknownModel, !!p.alert, !!p.isIssue, p.itype || "", p.itypeKw || []])) {
      writer.update(d.ref, { unknownModel: !!next.unknownModel, targets: next.targets || [], kw: next.kw || [], kwGroups: next.kwGroups || [], isIssue: !!next.isIssue, alert: !!next.alert, fav: !!next.fav, must: !!next.must, cats: next.cats, sentiment: next.sentiment, excluded: !!next.excluded, itype: next.itype || "", itypeKw: next.itypeKw || [] });
      changed++;
    }
    if (!next.excluded) keep.push(next);
  }
  if (snap.size) writer.set(db.doc(`stats/${day}`), { day, ...statsDelta(keep), rebuiltAt: new Date() });
  await writer.close();
  return { scanned: snap.size, changed };
}

const QREF = () => db.doc("state/reclass");

// 최근 N일 다시 분류: 오늘 것은 바로 하고, 나머지 날은 줄에 넣어 백그라운드(1분마다)에서 하루씩
// (한 번에 31일치를 다 하면 수십만 건이라 서버 시간 제한에 걸려 '되돌리기'가 계속 돌기만 하던 문제)
export async function reclassifyRange(days) {
  const ctx = buildContext(await getSettings(true));
  const { day: today } = kstParts();
  const t0 = Date.parse(`${today}T00:00:00+09:00`);
  const list = Array.from({ length: Math.max(1, days) }, (_, i) => kstParts(new Date(t0 - i * 86400e3 + 3600e3)).day);
  const r = await reclassDay(list[0], ctx);
  const rest = list.slice(1);
  if (rest.length) await QREF().set({ days: FieldValue.arrayUnion(...rest), at: new Date() }, { merge: true });
  else { try { await (await import("./topStats.js")).syncTopFlags(); } catch (e) { console.error("syncTopFlags", e); } }
  return { scanned: r.scanned, changed: r.changed, days, queued: rest.length };
}

// 줄에 남은 날을 최신 날부터 하루씩 (시간 예산 안에서) — 다 끝나면 TOP 표시도 맞춤
export async function runReclassQueue(budgetMs = 420e3) {
  const t0 = Date.now();
  const q = (await QREF().get()).data() || {};
  // 자동 점검 보고 카톡이 기다리면 먼저 보냄 (같은 문서라 추가 읽기 없음)
  if (q.report) { try { const { sendPendingReport } = await import("./adminReport.js"); const r = await sendPendingReport(q.report); if (r) console.log("점검 보고 카톡", JSON.stringify(r)); } catch (e) { console.error("점검 보고 카톡", e); } }
  const days = [...new Set(q.days || [])].sort().reverse();
  if (!days.length) return null;
  const ctx = buildContext(await getSettings(true));
  let done = 0, scanned = 0, changed = 0;
  for (const d of days) {
    if (Date.now() - t0 > budgetMs) break;
    const r = await reclassDay(d, ctx);
    scanned += r.scanned; changed += r.changed; done++;
    await QREF().set({ days: FieldValue.arrayRemove(d), lastDay: d, lastAt: new Date() }, { merge: true });
  }
  const left = ((await QREF().get()).data()?.days || []).length;
  if (!left) { try { await (await import("./topStats.js")).syncTopFlags(); } catch (e) { console.error("syncTopFlags", e); } }
  return { done, scanned, changed, left };
}


// 키워드 그룹 바뀐 점 요약 (그룹별 추가·삭제된 규칙)
export function kwDiff(before, after) {
  const split = (r) => String(r || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);
  const bm = new Map(before.map((g) => [g.id, g])), out = [];
  for (const g of after) {
    const o = bm.get(g.id);
    if (!o) { out.push(`그룹 추가: ${g.name}`); continue; }
    const bs = new Set(split(o.rules)), as = new Set(split(g.rules));
    const add = [...as].filter((x) => !bs.has(x)), del = [...bs].filter((x) => !as.has(x));
    if (add.length) out.push(`${g.name} ➕ ${add.slice(0, 8).join(", ")}${add.length > 8 ? ` 외 ${add.length - 8}` : ""}`);
    if (del.length) out.push(`${g.name} ➖ ${del.slice(0, 8).join(", ")}${del.length > 8 ? ` 외 ${del.length - 8}` : ""}`);
    if (JSON.stringify({ ...o, rules: 0 }) !== JSON.stringify({ ...g, rules: 0 }) && !add.length && !del.length) out.push(`${g.name}: 옵션 변경`);
  }
  for (const g of before) if (!after.some((x) => x.id === g.id)) out.push(`그룹 삭제: ${g.name}`);
  return out;
}

export function lexDiff(before, after) {
  const split = (r) => new Set(String(r || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean));
  const out = [];
  for (const [k, n] of [["abuse", "단순비난"], ["negative", "부정"], ["positive", "긍정"]]) {
    const bs = split(before[k]), as = split(after[k]);
    const add = [...as].filter((x) => !bs.has(x)), del = [...bs].filter((x) => !as.has(x));
    if (add.length) out.push(`${n} 사전 ➕ ${add.slice(0, 8).join(", ")}`);
    if (del.length) out.push(`${n} 사전 ➖ ${del.slice(0, 8).join(", ")}`);
  }
  return out;
}


// 바뀐 항목만 기록 (바뀌기 전 값 · 요약) — 최근 60개
export async function recordHistory(b, a, by) {
  const keys = TRACK_KEYS.filter((k) => a[k] !== undefined && JSON.stringify(b[k] ?? null) !== JSON.stringify(a[k] ?? null));
  if (!keys.length) return [];
  const diff = [...(keys.includes("keywordGroups") ? kwDiff(b.keywordGroups || [], a.keywordGroups || []) : []), ...(keys.includes("lexicon") ? lexDiff(b.lexicon || {}, a.lexicon || {}) : [])];
  await db.collection("settingsHistory").add({ at: new Date(), keys, names: keys.map((k) => NAMES[k]), diff: diff.slice(0, 30), before: Object.fromEntries(keys.map((k) => [k, b[k] ?? null])), by: by || "" });
  try {
    const old = await db.collection("settingsHistory").orderBy("at", "desc").offset(60).limit(40).get();
    await Promise.all(old.docs.map((d) => d.ref.delete()));
  } catch {}
  return keys;
}

// 저장 + 기록. 다시 분류가 필요한 항목이 바뀌었으면 needRe = true
export async function saveTracked(patch, by) {
  const before = (await SETTINGS_REF().get()).data() || {};
  await SETTINGS_REF().set({ ...patch, lastEditBy: by || "", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  let keys = [];
  try { keys = await recordHistory(before, patch, by); } catch (e) { console.error("settingsHistory", e); }
  await getSettings(true);
  // 관심 동호회의 '가입됨'은 목록 뱃지만 바꾸므로 다시 분류하지 않음
  const plain = (l) => JSON.stringify((l || []).map((c) => ({ ...c, joined: 0 })));
  const reKeys = keys.filter((k) => k !== "favCafes" || plain(before.favCafes) !== plain(patch.favCafes));
  return { ok: true, needRe: reKeys.length > 0, keys };
}
