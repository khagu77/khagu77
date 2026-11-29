// 키워드 자동 고도화 (무료 · AI 없이)
//  1) 수집할 때마다: 현대차·제네시스 + 신차 단서(신형·출시·공개·코드명…)가 있는 언론·유튜브 제목에서
//     새 차명(따옴표 속 이름)·코드명(NX5·JX1 같은 영문+숫자)을 뽑아 날짜별로 셈 → state/autotune
//  2) 매일 아침: 7일 동안 여러 매체에서 반복해 나온 후보를 '현대차 관련 기본어'에 자동 추가 (하루 3개까지)
//     · 자동으로 넣은 단어가 60일 동안 한 번도 안 걸리면 자동 삭제
//     · 직접 넣은 단어가 60일 동안 안 걸리면 '삭제 추천'만 남김 (적용은 담당자가)
//     · 담당자가 지운 자동 단어는 다시 넣지 않음 (차단 목록)
//  모든 변경은 kwlog 컬렉션에 기록 → 설정 → 키워드 '자동 고도화 기록'에서 확인 · 되돌리기
import { db, getState, setState, getSettings, getSecrets, FieldValue, SETTINGS_REF } from "./db.js";
import { norm, parseRules } from "./keywords.js";
import { kstParts } from "./util.js";

const BRAND = /현대|제네시스|hyundai|genesis/i;
const CUE = /신형|신차|풀\s*체인지|페이스\s*리프트|부분\s*변경|완전\s*변경|코드명|출시|공개|사전\s*계약|스파이샷|위장막|렌더링|양산|티저|최초|데뷔|베일|론칭|런칭/;
const OTHER = /기아|쉐보레|르노|KGM|쌍용|BMW|벤츠|메르세데스|아우디|폭스바겐|볼보|테슬라|BYD|도요타|토요타|렉서스|혼다|닛산|포드|지프|포르쉐|샤오미|지커|폴스타|캐딜락|링컨|푸조|미니|랜드로버|재규어/i;
const STOP = new Set(["현대차", "현대자동차", "제네시스", "신차", "신형", "풀체인지", "역대급", "가성비", "충격", "단독", "속보", "공식", "최초", "공개", "출시", "결국", "드디어", "사전계약", "정의선", "hyundai", "genesis"]);
const ENDING = /(다|요|까|지|네|죠|야|군|나|래|함|음|임|듯|것|중|만|고|서|며|게|면)$|[!?…~]/;

// 제목 하나에서 후보 뽑기
export function extractCandidates(title) {
  const t = String(title || "");
  if (!BRAND.test(t) || !CUE.test(t)) return [];
  const out = new Map();
  // 코드명: 영문 1~3자 + 숫자 1~2자 (+소문자 1자) — 예: NX5 · JX1 · LX3 · GV90 · ME1
  for (const m of t.matchAll(/(?<![A-Za-z0-9])([A-Z]{1,3}\d{1,2}[a-z]?)(?![A-Za-z0-9])/g)) {
    const w = m[1];
    if (w.length < 3) continue;
    out.set(norm(w), w);
  }
  // 따옴표 속 이름: '머큐리' · "아이오닉 M" · ‘일렉시오’
  for (const m of t.matchAll(/[‘'"“「『]([^‘'"“”’」』]{2,12})[’'"”」』]/g)) {
    const w = m[1].trim().replace(/\s+/g, " ");
    if (w.split(" ").length > 2 || ENDING.test(w) || /\d{3,}|[,.]|만원|억|%/.test(w)) continue;
    if (!/[가-힣A-Za-z]/.test(w)) continue;
    const k = norm(w);
    if (STOP.has(k) || k.length < 2) continue;
    out.set(k, w);
  }
  return [...out].map(([k, w]) => ({ k, w }));
}

// 수집할 때마다: 새로 저장된 글에서 후보·걸린 기본어를 셈 (문서 1개만 읽고 씀)
export async function tallyAutoTune(created) {
  const posts = (created || []).filter((p) => ["news", "youtube"].includes(p.channel));
  const anyTargets = (created || []).some((p) => (p.targets || []).length);
  if (!posts.length && !anyTargets) return;
  const st = await getState("autotune");
  const cands = st.cands || {};
  const seen = st.seen || {};
  const now = Date.now();
  const day = kstParts(new Date()).day.replace(/-/g, "");
  for (const p of posts) {
    const other = OTHER.test(p.title);
    for (const { k, w } of extractCandidates(p.title)) {
      const c = (cands[k] ||= { w, d: {}, src: [], t: [], hy: 0, ot: 0 });
      c.d[day] = (c.d[day] || 0) + 1;
      const src = String(p.source || p.channel).slice(0, 30);
      if (!c.src.includes(src)) c.src = [...c.src, src].slice(-12);
      if (c.t.length < 4 && !c.t.includes(p.title)) c.t.push(String(p.title).slice(0, 90));
      if (other) c.ot++; else c.hy++;
      c.last = now;
    }
  }
  for (const p of created || []) for (const t of p.targets || []) if (!String(t).startsWith("관심:")) seen[norm(t)] = now;
  // 7일 지난 날짜·오래된 후보 정리 (문서 크기 제한)
  const cut = kstParts(new Date(now - 7 * 86400e3)).day.replace(/-/g, "");
  for (const [k, c] of Object.entries(cands)) {
    for (const d of Object.keys(c.d)) if (d < cut) delete c.d[d];
    if (!Object.keys(c.d).length) delete cands[k];
  }
  const keys = Object.keys(cands);
  if (keys.length > 400) keys.sort((a, b) => (cands[a].last || 0) - (cands[b].last || 0)).slice(0, keys.length - 400).forEach((k) => delete cands[k]);
  await setState("autotune", { ...st, cands, seen, seenSince: st.seenSince || now });
}

const sum = (c) => Object.values(c.d || {}).reduce((a, b) => a + b, 0);
const ruleList = (rules) => String(rules || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);

async function addLog(e) {
  return db.collection("kwlog").add({ at: FieldValue.serverTimestamp(), by: "auto", undone: false, ...e });
}

// 매일 아침 자동 고도화
export async function runAutoTune({ log = [], force = false } = {}) {
  const settings = await getSettings(true);
  const cfg = settings.autoTune || {};
  if (cfg.on === false && !force) { log.push("키워드 자동 고도화: 꺼져 있음"); return { added: [], removed: [], suggested: [] }; }
  const st = await getState("autotune");
  const cands = st.cands || {};
  const seen = st.seen || {};
  const now = Date.now();
  const groups = settings.keywordGroups || [];
  const tg = groups.find((g) => g.role === "target" || g.id === "target");
  if (!tg) return { added: [], removed: [], suggested: [] };
  let rules = ruleList(tg.rules);
  const words = parseRules(tg.rules).flatMap((r) => r.all);
  const blocked = new Set((st.blocked || []).map(norm));
  let added = st.added || [];

  // 담당자가 지운 자동 단어 → 차단 (다시 넣지 않음)
  const inRules = new Set(rules.map((r) => norm(r.split("*")[0])));
  for (const a of added) if (!inRules.has(norm(a.w))) blocked.add(norm(a.w));
  added = added.filter((a) => inRules.has(norm(a.w)));

  // 1) 추가: 7일 5건 이상 · 매체 3곳 이상 · 현대차 글이 타사 글의 2배 이상
  const minN = Number(cfg.minPosts) || 5;
  const minSrc = Number(cfg.minSources) || 3;
  const pick = Object.entries(cands)
    .filter(([k, c]) => sum(c) >= minN && (c.src || []).length >= minSrc && c.hy >= 3 && c.hy >= 2 * (c.ot || 0))
    .filter(([k]) => !blocked.has(k) && !words.some((w) => w && (k === w || k.includes(w))))
    .sort((a, b) => sum(b[1]) - sum(a[1]))
    .slice(0, Number(cfg.maxPerDay) || 3);
  const addedNow = [];
  for (const [k, c] of pick) {
    rules.push(c.w);
    added.push({ w: c.w, at: now });
    addedNow.push(c.w);
    await addLog({ action: "add", group: "target", word: c.w, reason: `최근 7일 ${sum(c)}건 · 매체 ${c.src.length}곳에서 신차 관련 제목에 반복 등장`, samples: c.t.slice(0, 3), sources: c.src.slice(0, 6) });
    delete cands[k];
  }

  // 2) 자동으로 넣은 단어가 60일 동안 한 번도 안 걸리면 삭제
  const removedNow = [];
  const stale = 60 * 86400e3;
  for (const a of [...added]) {
    if (now - a.at < stale) continue;
    if ((seen[norm(a.w)] || 0) > now - stale) continue;
    rules = rules.filter((r) => norm(r) !== norm(a.w));
    added = added.filter((x) => x !== a);
    removedNow.push(a.w);
    await addLog({ action: "remove", group: "target", word: a.w, reason: "자동으로 넣은 뒤 60일 동안 한 번도 걸리지 않음" });
  }

  // 3) 직접 넣은 단어가 60일 동안 안 걸리면 삭제 추천 (30일에 한 번까지)
  const suggestedNow = [];
  const sugAt = st.suggestedAt || {};
  if (st.seenSince && now - st.seenSince > stale) {
    for (const r of parseRules(tg.rules)) {
      if (r.all.length !== 1 || (r.neg || []).length || (r.near || []).length) continue;
      const k = r.all[0];
      if (added.some((a) => norm(a.w) === k) || (seen[k] || 0) > now - stale) continue;
      if (sugAt[k] && now - sugAt[k] < 30 * 86400e3) continue;
      sugAt[k] = now;
      suggestedNow.push(r.label || r.raw);
      await addLog({ action: "suggest_remove", group: "target", word: r.label || r.raw, rule: r.raw, reason: "60일 동안 이 단어가 들어간 글이 하나도 없음 — 지울지 확인해 주세요" });
      if (suggestedNow.length >= 5) break;
    }
  }

  if (addedNow.length || removedNow.length) {
    const next = groups.map((g) => (g === tg ? { ...g, rules: rules.join(" + ") } : g));
    await SETTINGS_REF().update({ keywordGroups: next, lastEditBy: "자동 고도화", updatedAt: FieldValue.serverTimestamp() });
  }
  await setState("autotune", { ...st, cands, seen, added, blocked: [...blocked].slice(-300), suggestedAt: sugAt, lastRun: now });
  const msg = `키워드 자동 고도화: 추가 ${addedNow.length}${addedNow.length ? ` (${addedNow.join(", ")})` : ""} · 삭제 ${removedNow.length}${removedNow.length ? ` (${removedNow.join(", ")})` : ""} · 삭제 추천 ${suggestedNow.length}`;
  log.push(msg);
  if ((addedNow.length || removedNow.length || suggestedNow.length) && cfg.kakao !== false) await notifyAdmins(settings, addedNow, removedNow, suggestedNow, log);
  return { added: addedNow, removed: removedNow, suggested: suggestedNow };
}

async function notifyAdmins(settings, added, removed, suggested, log) {
  try {
    const { kakaoSend } = await import("./kakao.js");
    const { SITE_URL } = await import("./alerts.js");
    const secrets = await getSecrets();
    if (!secrets.kakaoRestKey) return;
    const q = await db.collection("users").where("status", "==", "active").where("role", "==", "admin").get();
    const text = [
      "🤖 키워드 자동 고도화",
      added.length ? `➕ 추가: ${added.join(", ")}` : "",
      removed.length ? `➖ 삭제: ${removed.join(", ")}` : "",
      suggested.length ? `💡 삭제 추천: ${suggested.join(", ")}` : "",
      "설정 → 키워드에서 기록 확인 · 되돌리기",
    ].filter(Boolean).join("\n").slice(0, 200);
    for (const d of q.docs) if (d.data().kakaoConnected) await kakaoSend(d.id, text, `${settings.siteUrl || SITE_URL}/#/settings/keywords`, secrets, "기록 보기").catch(() => {});
  } catch (e) { log.push(`자동 고도화 알림 실패: ${e.message}`.slice(0, 120)); }
}

// 되돌리기 · 추천 적용 (관리자)
export async function applyKwLog(id, op, who) {
  const ref = db.doc(`kwlog/${id}`);
  const e = (await ref.get()).data();
  if (!e) throw new Error("기록을 찾을 수 없습니다");
  if (e.undone || e.applied) throw new Error("이미 처리한 기록입니다");
  const settings = await getSettings(true);
  const groups = settings.keywordGroups || [];
  const tg = groups.find((g) => g.role === "target" || g.id === "target");
  let rules = ruleList(tg?.rules);
  const st = await getState("autotune");
  const blocked = new Set(st.blocked || []);
  let added = st.added || [];
  const k = norm(e.word);
  if (op === "undo" && e.action === "add") {
    rules = rules.filter((r) => norm(r) !== k);
    added = added.filter((a) => norm(a.w) !== k);
    blocked.add(k);
  } else if (op === "undo" && e.action === "remove") {
    if (!rules.some((r) => norm(r) === k)) rules.push(e.word);
  } else if (op === "apply" && e.action === "suggest_remove") {
    rules = rules.filter((r) => r.trim() !== String(e.rule || e.word).trim() && norm(r) !== k);
  } else throw new Error("할 수 없는 작업입니다");
  await SETTINGS_REF().update({ keywordGroups: groups.map((g) => (g === tg ? { ...g, rules: rules.join(" + ") } : g)), lastEditBy: `자동 고도화 ${op === "undo" ? "되돌리기" : "추천 적용"}: ${who}`, updatedAt: FieldValue.serverTimestamp() });
  await setState("autotune", { ...st, added, blocked: [...blocked].slice(-300) });
  await ref.update(op === "undo" ? { undone: true, undoneBy: who, undoneAt: FieldValue.serverTimestamp() } : { applied: true, appliedBy: who, appliedAt: FieldValue.serverTimestamp() });
  return { ok: true };
}
