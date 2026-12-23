// 새로 번지는 품질 이슈 스스로 찾기 (무료 · 담당자가 먼저 알아채기 전에)
//  예: 아이오닉6 '라디에이터' 냉각수 누수 — 동호회에 하루 수십 건 올라왔지만 '라디에이터'가 이슈어·검색어에 없어 대부분 놓친 문제
//  1) 저장할 때마다 (tallyTrend): 현대차 글(동호회·커뮤니티·블로그·유튜브)의 제목·요약 낱말을 날짜·3시간 단위로 셈
//     — 문제 단서(누수·고장·터짐·불량·당첨·수리…)가 있는 글에 나온 낱말만 기록 · 차종·같이 나온 문제 단서도 셈
//  2) 15분마다 (runTrend): 최근 24시간 글 수가 평소(지난 7일 하루 평균)의 4배 + 3 이상 · 8건 이상 · 그중 60% 이상이 문제 단서 글
//     → AI(Gemini 무료) 검토 → ① 자동 감지 이슈어 그룹(learned_trend)에 넣음 ② 우선 검색어로 (서버 카페 우선 줄 · 수집 도우미 우선 줄)
//       ③ 관리자에게 카톡 '새 이슈 감지'
//  3) 사그라들면: 최근 3일 하루 2건 미만 → 우선 검색어에서 뺌 · 30일 동안 그 낱말 글이 없으면 이슈어에서도 뺌
//  모든 변경은 kwlog 기록 → 설정 → 키워드 '자동 고도화 기록'에서 확인·되돌리기 (되돌린 말은 다시 넣지 않음)
import { db, getState, setState, getSettings, getSecrets } from "./db.js";
import { norm, parseRules } from "./keywords.js";
import { lexTokens, addLog, notifyAdmins, LEARN_STOP } from "./autotune.js";

const H3 = 3 * 3600e3;
const dayKey = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
const slot = (t) => Math.floor(t / H3);
// 문제 단서 (이 말이 함께 있는 글에서만 새 낱말을 배움)
export const CUE = /누수|누유|새요|새는|샌다|샙니다|고장|터짐|터졌|터진|불량|결함|하자|당첨|수리|교체|고질병|리콜|무상|보증|경고등|에러|오류|먹통|소음|떨림|부식|녹|파손|깨짐|멈춤|꺼짐|안\s*됨|안되|문제|불만|이슈|증상|점검|입고|사업소|블루핸즈|하이테크/;
const CUE_WORDS = ["누수", "누유", "고장", "터짐", "불량", "결함", "당첨", "수리", "교체", "고질병", "리콜", "경고등", "소음", "부식", "파손"];
// 문제 단서 자체·너무 흔한 말은 '새 이슈 낱말' 후보에서 뺌
const TREND_STOP = new Set([...CUE_WORDS, "새요", "문제", "불만", "이슈", "증상", "점검", "입고", "사업소", "무상", "보증", "에러", "오류", "먹통", "떨림", "꺼짐", "멈춤", "깨짐", "질문", "문의", "후기", "공유", "확인", "발생", "현상", "부탁", "드립니다", "있나요", "인가요", "할까요", "어떻게", "어디", "얼마", "비용", "가격", "출고", "신차", "중고", "구매", "계약", "주행", "운전", "충전", "전기차", "전기", "배터리", "타이어", "엔진", "차주", "오너", "회원", "카페", "동호회", "글", "사진", "영상", "오늘", "어제", "저도", "혹시", "다들", "여러분", "이거", "그냥", "진짜", "정말", "너무", "많이", "계속", "다시", "결국", "벌써", "아직"]);
// 이슈를 가리키지 않는 흔한 말·말끝 ('하고'·'사용'·'들어'·'차는'·'차를'·'렌트'·'세대'·'연식'·'주행거리'가
//  12-20 집계가 멈췄다 다시 쌓이며 평소 0건으로 보여 '새 이슈'로 들어가 대시보드 많이 걸린 키워드를 채우던 문제)
export const TREND_JUNK = new Set([...LEARN_STOP, "하고", "들어", "차는", "차를", "차가", "차도", "차에", "차의", "차로", "사용", "렌트", "리스", "세대", "연식", "연식별", "주행거리", "주행", "키로", "해서", "하면", "해도", "하니", "했는데", "하는데", "되고", "되는", "돼서", "되서", "있어", "없어", "같은", "같아", "보니", "보고", "보면", "나서", "나와", "타고", "타는", "쓰고", "넣고", "생겨", "생긴", "그런", "이런", "저런", "어떤", "이상", "이하", "처음", "요즘", "며칠", "하루", "이틀", "한번", "직접", "자꾸", "갑자기", "정도", "이후", "이전", "부분", "경우", "때문", "상태", "관련", "내용", "기준", "모델", "차량", "자동차"]);
export const trendWordOk = (t) => !!t && t.length >= 2 && !TREND_STOP.has(t) && !TREND_JUNK.has(t) && !/^[가-힣](?:는|를|은|을|가|의|에)$/.test(t);
const CH = new Set(["cafe", "bobae", "clien", "ppomppu", "blog", "youtube"]);
const MAX_W = 1500;
// 낱말 집계는 글자 하나(JSON)로 저장 — 맵으로 두면 Firestore가 낱말·날짜마다 색인을 만들어 문서 하나당 색인 한도(4만 개)를 넘음
//  ('too many index entries for entity /state/trend' 오류)
const readW = (st) => { try { return st.wj ? JSON.parse(st.wj) : st.w || {}; } catch { return {}; } };
// 문서 한 개는 1MB까지 — 낱말 집계는 600KB 안으로(오래 안 나온 낱말부터 뺌) · '마지막으로 본 때'(seen)는 3000개까지
//  (12-20: 낱말 82만 + seen 1만5천 개 41만 = 124만 바이트로 'cannot be written' 오류 → 집계가 멈춤)
export const W_BUDGET = 600000;
export const MAX_SEEN = 3000;
export function fitW(w, budget = W_BUDGET) {
  for (const e of Object.values(w)) {
    const top = Object.entries(e.m || {}).sort((a, b) => b[1] - a[1]);
    if (top.length > 6) e.m = Object.fromEntries(top.slice(0, 6)); // 차종은 많이 나온 6개만
  }
  const sizes = Object.entries(w).map(([t, e]) => [t, Buffer.byteLength(JSON.stringify(e)) + t.length * 3 + 4]);
  let total = sizes.reduce((a, [, n]) => a + n, 0);
  if (total <= budget) return w;
  sizes.sort((a, b) => (w[a[0]].last || 0) - (w[b[0]].last || 0));
  for (const [t, n] of sizes) { if (total <= budget) break; delete w[t]; total -= n; }
  return w;
}
export function slimSeen(seen, max = MAX_SEEN) {
  const ks = Object.keys(seen || {});
  if (ks.length <= max) return seen || {};
  return Object.fromEntries(ks.sort((a, b) => seen[b] - seen[a]).slice(0, max).map((k) => [k, seen[k]]));
}
const packW = (st, w) => { const { w: _old, ...rest } = st; return { ...rest, seen: slimSeen(rest.seen), wj: JSON.stringify(fitW(w)) }; };

// 수집할 때마다 (문서 1개 읽고 씀)
export async function tallyTrend(created) {
  const posts = (created || []).filter((p) => CH.has(p.channel) && (p.targets || []).some((t) => !String(t).startsWith("관심:")));
  if (!posts.length) return;
  const st = await getState("trend");
  const w = readW(st);
  const now = Date.now(), dk = dayKey(now), sk = String(slot(now));
  for (const p of posts) {
    const text = `${p.title || ""} ${String(p.desc || "").slice(0, 300)}`;
    const cue = CUE.test(text);
    const cues = CUE_WORDS.filter((c) => text.includes(c));
    const model = (p.targets || []).map(String).filter((t) => !t.startsWith("관심:") && t.length >= 3).sort((a, b) => b.length - a.length)[0] || "";
    for (const t of lexTokens(text)) {
      if (!trendWordOk(t)) continue;
      if (!w[t] && !cue) continue; // 처음 보는 낱말은 문제 단서 글에서만 기록 시작
      const e = (w[t] ||= { d: {}, s: {}, p: 0, n: 0, m: {}, c: {}, src: [], t: [], f: dk }); // f = 처음 센 날
      e.d[dk] = (e.d[dk] || 0) + 1;
      e.s[sk] = (e.s[sk] || 0) + 1;
      e.n++; if (cue) e.p++;
      if (model) e.m[model] = (e.m[model] || 0) + 1;
      for (const c of cues) e.c[c] = (e.c[c] || 0) + 1;
      const src = String(p.source || p.channel).slice(0, 24);
      if (!e.src.includes(src)) e.src = [...e.src, src].slice(-8);
      if (cue && e.t.length < 5 && !e.t.includes(p.title)) e.t.push(String(p.title).slice(0, 70));
      e.last = now;
    }
  }
  // 정리: 3시간 칸은 2일 · 날짜는 8일만 · 낱말은 1500개까지 (오래 안 나온 것부터)
  const sCut = slot(now) - 16, dCut = dayKey(now - 8 * 86400e3);
  for (const [t, e] of Object.entries(w)) {
    for (const k of Object.keys(e.s)) if (+k < sCut) delete e.s[k];
    for (const k of Object.keys(e.d)) if (k < dCut) delete e.d[k];
    if (!Object.keys(e.d).length) delete w[t];
  }
  const ks = Object.keys(w);
  if (ks.length > MAX_W) ks.sort((a, b) => (w[a].last || 0) - (w[b].last || 0)).slice(0, ks.length - MAX_W).forEach((k) => delete w[k]);
  await setState("trend", packW({ ...st, since: st.since || now }, w));
}

// 번지는 낱말 찾기 (순수 함수 · 시험용)
export function findTrends(w, now = Date.now(), { minN = 8, ratio = 4, share = 0.6, exclude = new Set() } = {}) {
  const s0 = slot(now) - 7; // 최근 24시간 = 3시간 칸 8개
  const today = dayKey(now);
  const out = [];
  // 지난날 집계가 사흘 이상 있어야 '평소'를 믿음 (집계가 멈췄다 다시 쌓이면 모든 낱말이 갑자기 는 것처럼 보임)
  const yday = dayKey(now - 86400e3), pastDays = new Set();
  for (const e of Object.values(w || {})) for (const [d, n] of Object.entries(e.d || {})) if (n && d < yday) pastDays.add(d);
  if (pastDays.size < 3) return out;
  for (const [t, e] of Object.entries(w || {})) {
    if (exclude.has(t) || !trendWordOk(t)) continue;
    // 사흘 넘게 세어 온 낱말만 (낱말 수 한도로 빠졌다 다시 들어온 흔한 말은 평소가 0으로 보여 '갑자기 는 말'처럼 보임)
    const first = e.f || Object.keys(e.d || {}).sort()[0] || today;
    if (first > dayKey(now - 3 * 86400e3)) continue;
    if ((e.src || []).length < 3) continue; // 한두 곳(정비소 블로그 등)에서만 나오면 번지는 이슈가 아님
    const recent = Object.entries(e.s || {}).filter(([k]) => +k >= s0).reduce((a, [, n]) => a + n, 0);
    if (recent < minN) continue;
    const past = Object.entries(e.d || {}).filter(([d]) => d < dayKey(now - 86400e3));
    const base = past.reduce((a, [, n]) => a + n, 0) / 7;
    if (recent < base * ratio + 3) continue;
    if (e.n && e.p / e.n < share) continue;
    const model = Object.entries(e.m || {}).sort((a, b) => b[1] - a[1])[0];
    const cue = Object.entries(e.c || {}).sort((a, b) => b[1] - a[1])[0];
    out.push({ w: t, recent, base: Math.round(base * 10) / 10, model: model && model[1] >= recent * 0.4 ? model[0] : "", cue: cue ? cue[0] : "", samples: e.t || [], src: e.src || [] });
  }
  return out.sort((a, b) => b.recent - a.recent);
}

// 우선 검색어: '아이오닉6 라디에이터' · '라디에이터 누수'
export const trendQueries = (x) => [...new Set([x.model ? `${x.model} ${x.w}` : "", x.cue ? `${x.w} ${x.cue}` : x.w].filter(Boolean))];

// 서버·수집 도우미가 쓰는 지금의 우선 검색어
export async function activeTrendQueries() {
  const st = await getState("trend");
  return (st.active || []).flatMap((a) => a.q || []).slice(0, 8);
}

const GID = "learned_trend";
const ruleList = (r) => String(r || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);

// 15분마다 (감시와 함께)
export async function runTrend(log = []) {
  const settings = await getSettings();
  const cfg = settings.autoTune || {};
  if (cfg.trendOn === false) return;
  const st = await getState("trend");
  const W = readW(st);
  const now = Date.now();
  // 쌓인 지 3일이 안 되면 '평소'를 믿기 어려워 판단하지 않음
  if (!st.since || now - st.since < 3 * 86400e3) return;
  const active = st.active || [];
  const blocked = new Set(st.blocked || []);
  let groups = [...(settings.keywordGroups || [])];
  const issueWords = new Set(groups.filter((g) => g.role === "issue" || g.issue).flatMap((g) => parseRules(g.rules).filter((r) => r.all.length === 1).map((r) => r.all[0])));
  const exclude = new Set([...blocked, ...active.map((a) => a.w)]);
  const found = findTrends(W, now, { exclude }).slice(0, 5);
  const added = [], removed = [], qAdded = [];
  let changed = false;
  if (found.length) {
    let vet = null;
    try { const { aiVet } = await import("./selfcheck.js"); vet = await aiVet(found.map((x) => ({ w: x.w, samples: x.samples })), "trend", settings, await getSecrets()); } catch {}
    let lg = groups.find((g) => g.id === GID);
    if (!lg) { lg = { id: GID, name: "자동 감지 이슈어 (새로 번지는 품질 이슈)", role: "issue", collect: false, issue: true, alert: false, requireTarget: true, nearTarget: 40, rules: "" }; groups.push(lg); }
    const lr = ruleList(lg.rules);
    const today = dayKey(now);
    if (st.addDay !== today) { st.addDay = today; st.addN = 0; }
    for (const x of found.slice(0, 2)) {
      if ((st.addN || 0) >= 3) { log.push(`새 이슈 감지 보류(하루 3개까지): ${x.w}`); break; } // 하루에 3개까지만 새로 넣음
      if (!vet) { log.push(`새 이슈 감지 보류(AI 검토 못 함): ${x.w}`); continue; } // AI 확인 없이 넣지 않음
      if (!vet.get(x.w)?.keep) { blocked.add(x.w); log.push(`새 이슈 감지 건너뜀(AI: ${vet.get(x.w).why}): ${x.w}`); continue; }
      const q = trendQueries(x);
      const isNew = !issueWords.has(norm(x.w));
      if (isNew && !lr.some((r) => norm(r) === norm(x.w))) { lr.push(x.w); changed = true; added.push(x.w); st.addN = (st.addN || 0) + 1; }
      active.push({ w: x.w, q, at: now, model: x.model, isNew });
      qAdded.push(...q);
      await addLog({ action: "add", group: GID, field: "rules", gid: GID, word: x.w, reason: `새 이슈 감지: 최근 24시간 ${x.recent}건 (평소 하루 ${x.base}건)${x.model ? ` · 주로 ${x.model}` : ""} · 우선 검색 '${q.join("', '")}'${isNew ? "" : " (이미 이슈어라 검색만 늘림)"}`, samples: x.samples.slice(0, 3), sources: x.src.slice(0, 6) });
      log.push(`새 이슈 감지: ${x.w} ${x.recent}건 (평소 ${x.base}) → 우선 검색 ${q.join(", ")}`);
    }
    if (changed) groups = groups.map((g) => (g.id === GID ? { ...lg, rules: lr.join(" + ") } : g));
  }
  // 사그라든 이슈: 최근 3일 하루 2건 미만이면 우선 검색에서 뺌 (감지 후 하루는 유지)
  const left = [];
  for (const a of active) {
    const e = (W || {})[a.w];
    const d3 = e ? [0, 1, 2].reduce((s, i) => s + (e.d[dayKey(now - i * 86400e3)] || 0), 0) : 0;
    if (now - a.at > 86400e3 && d3 < 6) { removed.push(a.w); log.push(`새 이슈 사그라듦: ${a.w} → 우선 검색에서 뺌`); continue; }
    left.push(a);
  }
  // 흔한 말로 잘못 들어간 자동 감지 이슈어는 빼고 다시 넣지 않음
  let cleaned = [];
  { const g0 = groups.find((g) => g.id === GID);
    if (g0) { cleaned = ruleList(g0.rules).filter((r) => !trendWordOk(norm(r)));
      if (cleaned.length) {
        for (const r of cleaned) { blocked.add(norm(r)); await addLog({ action: "remove", group: GID, field: "rules", gid: GID, word: r, reason: "흔한 말이라 이슈어에서 뺌 (자동 정리)" }); }
        groups = groups.map((g) => (g.id === GID ? { ...g, rules: ruleList(g.rules).filter((r) => !cleaned.includes(r)).join(" + ") } : g)); changed = true;
        for (let i = left.length - 1; i >= 0; i--) if (cleaned.some((r) => norm(r) === norm(left[i].w))) left.splice(i, 1);
        log.push(`자동 감지 이슈어 정리: ${cleaned.join(", ")}`);
      } } }
  // 30일 동안 그 낱말 글이 없으면 이슈어에서도 뺌
  const lg2 = groups.find((g) => g.id === GID);
  if (lg2) {
    const keep = ruleList(lg2.rules).filter((r) => { const e = (W || {})[norm(r)]; const gone = !e && left.every((a) => norm(a.w) !== norm(r)) && (st.seen?.[norm(r)] || now) < now - 30 * 86400e3; return !gone; });
    if (keep.length !== ruleList(lg2.rules).length) {
      for (const r of ruleList(lg2.rules).filter((r) => !keep.includes(r))) await addLog({ action: "remove", group: GID, field: "rules", gid: GID, word: r, reason: "30일 동안 이 낱말이 든 글이 없음" });
      groups = groups.map((g) => (g.id === GID ? { ...g, rules: keep.join(" + ") } : g)); changed = true;
    }
  }
  // '마지막으로 본 때'는 자동 감지 이슈어(30일 지나면 뺄 말)만 기억하면 됨 — 낱말 집계에 있는 말은 집계의 last를 씀
  const ruleWords = new Set(ruleList(groups.find((g) => g.id === GID)?.rules).map(norm));
  const seen = {};
  for (const r of ruleWords) { const t = W?.[r]?.last || st.seen?.[r]; if (t && t >= now - 40 * 86400e3) seen[r] = t; }
  const s2 = await getState("trend"); // 그사이 집계가 쌓였을 수 있어 다시 읽고 active·blocked만 바꿈
  await setState("trend", { ...packW(s2, readW(s2)), active: left, blocked: [...blocked].slice(-300), seen, lastRun: now, addDay: st.addDay, addN: st.addN || 0 });
  if (changed) { const { saveTracked } = await import("./settingsTrack.js"); await saveTracked({ keywordGroups: groups }, "자동 고도화 (새 이슈 감지)"); }
  if (cleaned.length) { const { reclassifyRange } = await import("./settingsTrack.js"); await reclassifyRange(8); } // 그 말로 이슈가 된 글 다시 분류
  if ((qAdded.length || added.length) && cfg.kakao !== false) await notifyAdmins(settings, [...added.map((w) => `새 이슈어 ${w}`), ...qAdded.map((q) => `우선 검색 '${q}'`)], removed.map((w) => `우선 검색 ${w}`), [], log, "📈 새 이슈 감지 (자동 고도화)");
}
