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
import { stripFakeHyundai } from "./classify.js";

const BRAND = /현대|제네시스|hyundai|genesis/i;
const CUE = /신형|신차|풀\s*체인지|페이스\s*리프트|부분\s*변경|완전\s*변경|코드명|출시|공개|사전\s*계약|스파이샷|위장막|렌더링|양산|티저|최초|데뷔|베일|론칭|런칭/;
const OTHER = /기아|쉐보레|르노|KGM|쌍용|BMW|벤츠|메르세데스|아우디|폭스바겐|볼보|테슬라|BYD|도요타|토요타|렉서스|혼다|닛산|포드|지프|포르쉐|샤오미|지커|폴스타|캐딜락|링컨|푸조|미니|랜드로버|재규어/i;
const STOP = new Set(["현대차", "현대자동차", "제네시스", "신차", "신형", "풀체인지", "역대급", "가성비", "충격", "단독", "속보", "공식", "최초", "공개", "출시", "결국", "드디어", "사전계약", "정의선", "hyundai", "genesis"]);
const ENDING = /(다|요|까|지|네|죠|야|군|나|래|함|음|임|듯|것|중|만|고|서|며|게|면)$|[!?…~]/;

// 제목 하나에서 후보 뽑기
export function extractCandidates(title) {
  const t = String(title || "");
  // 현대차가 아닌 '제네시스'·'현대'(AI 기업 제네시스네스트 '앤서픽' 출시, '현대미술' 등)는 브랜드로 보지 않음
  if (!BRAND.test(stripFakeHyundai(t)) || !CUE.test(t)) return [];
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

export async function addLog(e) {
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
    const { saveTracked } = await import("./settingsTrack.js");
    await saveTracked({ keywordGroups: next }, "자동 고도화");
  }
  await setState("autotune", { ...st, cands, seen, added, blocked: [...blocked].slice(-300), suggestedAt: sugAt, lastRun: now });
  // 담당자 판단 학습 (가비지에서 제외 · 가비지로 이동)
  if (cfg.manualOn !== false) { try { const m = await runManualTune(await getSettings(true), cfg, log); addedNow.push(...m.added); } catch (e) { log.push(`담당자 판단 학습 오류: ${e.message}`.slice(0, 120)); } }
  // 성향 사전
  let lexR = { added: [], suggested: [] };
  if (cfg.lexOn !== false) { try { lexR = await runLexTune(await getSettings(true), cfg, log); } catch (e) { log.push(`성향 사전 자동 고도화 오류: ${e.message}`.slice(0, 120)); } }
  addedNow.push(...lexR.added);
  suggestedNow.push(...lexR.suggested);
  // 화면 '최종 실행' 표시용
  await db.doc("status/main").set({ autoTune: { at: new Date(now), added: addedNow.length, removed: removedNow.length, suggested: suggestedNow.length } }, { merge: true }).catch(() => {});
  const msg = `키워드 자동 고도화: 추가 ${addedNow.length}${addedNow.length ? ` (${addedNow.join(", ")})` : ""} · 삭제 ${removedNow.length}${removedNow.length ? ` (${removedNow.join(", ")})` : ""} · 삭제 추천 ${suggestedNow.length}`;
  log.push(msg);
  // 키워드·사전이 바뀌었으면 최근 31일 글 다시 분류
  if (addedNow.length || removedNow.length) { try { const { reclassifyRange } = await import("./settingsTrack.js"); const r = await reclassifyRange(31); log.push(`오늘 글 다시 분류: ${r.scanned}건 확인, ${r.changed}건 바뀜${r.queued ? ` · 지난 ${r.queued}일은 백그라운드에서` : ""}`); } catch (e) { log.push(`다시 분류 오류: ${e.message}`.slice(0, 120)); } }
  if ((addedNow.length || removedNow.length || suggestedNow.length) && cfg.kakao !== false) await notifyAdmins(settings, addedNow, removedNow, suggestedNow, log);
  return { added: addedNow, removed: removedNow, suggested: suggestedNow };
}

export async function notifyAdmins(settings, added, removed, suggested, log, head = "🤖 키워드 자동 고도화") {
  try {
    const { kakaoSend } = await import("./kakao.js");
    const { SITE_URL } = await import("./alerts.js");
    const secrets = await getSecrets();
    if (!secrets.kakaoRestKey) return;
    const q = await db.collection("users").where("status", "==", "active").where("role", "==", "admin").get();
    const text = [
      head,
      added.length ? `➕ 추가: ${added.join(", ")}` : "",
      removed.length ? `➖ 삭제: ${removed.join(", ")}` : "",
      suggested.length ? `💡 삭제 추천: ${suggested.join(", ")}` : "",
      "설정 → 키워드에서 기록 확인 · 되돌리기",
    ].filter(Boolean).join("\n").slice(0, 200);
    for (const d of q.docs) if (d.data().kakaoConnected) await kakaoSend(d.id, text, `${SITE_URL}/#/settings/keywords`, secrets, "기록 보기").catch(() => {});
  } catch (e) { log.push(`자동 고도화 알림 실패: ${e.message}`.slice(0, 120)); }
}

// 되돌리기 · 추천 적용 (관리자)
export async function applyKwLog(id, op, who) {
  const ref = db.doc(`kwlog/${id}`);
  const e = (await ref.get()).data();
  if (!e) throw new Error("기록을 찾을 수 없습니다");
  if (e.undone || e.applied) throw new Error("이미 처리한 기록입니다");
  const settings = await getSettings(true);
  if (String(e.group || "").startsWith("lexicon:")) return applyLexLog(ref, e, op, who, settings);
  if (e.field && e.gid) return applyGroupFieldLog(ref, e, op, who, settings);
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
  { const { saveTracked } = await import("./settingsTrack.js"); await saveTracked({ keywordGroups: groups.map((g) => (g === tg ? { ...g, rules: rules.join(" + ") } : g)) }, `자동 고도화 ${op === "undo" ? "되돌리기" : "추천 적용"}: ${who}`); }
  await setState("autotune", { ...st, added, blocked: [...blocked].slice(-300) });
  await ref.update(op === "undo" ? { undone: true, undoneBy: who, undoneAt: FieldValue.serverTimestamp() } : { applied: true, appliedBy: who, appliedAt: FieldValue.serverTimestamp() });
  const { reclassifyRange } = await import("./settingsTrack.js");
  return { ok: true, ...(await reclassifyRange(31)) };
}

// ── 성향 사전 자동 고도화 ──────────────────────────────────────
//  담당자가 직접 고친 성향 · AI 재분석 성향을 '정답'으로 모아, 제목·내용 낱말이 어느 성향에 자주 나오는지 셈
//  → 한 성향에 80% 이상 몰린 낱말은 그 성향 사전에 자동 추가 · 사전 단어가 정답과 자꾸 어긋나면 삭제 추천
const LEX_BUCKET = { abuse: "abuse", neg: "negative", pos: "positive" };
const LEX_NAME = { abuse: "단순비난", negative: "부정", positive: "긍정" };
const JOSA = /(으로|에서|에게|까지|부터|이랑|하고|처럼|보다|이나|은|는|이|가|을|를|에|의|도|로|만|과|와|요|죠)$/;
const LEX_STOP = new Set(["현대차", "현대자동차", "제네시스", "기아", "차량", "자동차", "오늘", "어제", "지금", "정말", "진짜", "너무", "그냥", "이번", "관련", "있는", "없는", "하는", "했다", "합니다", "입니다", "있다", "없다", "그리고", "하지만", "근데", "그래서", "이거", "저거", "그거", "우리", "사람", "생각", "영상", "사진", "공유", "후기", "질문", "문의"]);
// 성향 사전 자동 학습에서 뺄 말: 숫자가 든 말(9만4584대·18개·아이오닉6) · 차종·브랜드 이름(현대·타사) · 정비소 이름 · 흔한 말
//  (한 사건 기사가 여러 매체에 반복되면 그 기사 속 숫자·일반어가 '부정'으로 잘못 배워지던 문제)
const LEX_CAR = /현대|제네시스|아이오닉|ioniq|그랜저|쏘나타|아반떼|싼타페|팰리세이드|투싼|코나|베뉴|캐스퍼|스타리아|스타렉스|포터|마이티|카운티|쏠라티|넥쏘|엑시언트|^gv?\d|기아|봉고|쏘렌토|카니발|스포티지|셀토스|니로|모닝|레이|모하비|토레스|티볼리|렉스턴|코란도|쉐보레|트랙스|트레일블레이저|르노|그랑콜레오스|테슬라|벤츠|bmw|아우디|폭스바겐|볼보|도요타|렉서스|혼다|byd|블루핸즈|하이테크|오토큐/;
const LEX_COMMON = new Set(["또는", "예의", "함께", "함께하", "지켜주세", "첨부", "차량번호", "확대", "점검", "빌트인캠", "사진", "영상", "내용", "부분", "경우", "때문", "이후", "이전", "모두", "다시", "계속", "가장", "통해", "대해", "위해", "대한", "기자", "뉴스", "기사", "제공", "발표", "공개", "출시", "판매", "국내", "해외", "업계", "업체", "회사", "고객", "운전자", "차주"]);
export function lexTokens(text) {
  const out = new Set();
  for (let w of String(text || "").toLowerCase().match(/[가-힣a-z0-9]+/g) || []) {
    if (/^[0-9]+$/.test(w)) continue;
    if (/[가-힣]/.test(w) && w.length > 2) w = w.replace(JOSA, "");
    if (w.length < 2 || w.length > 8 || LEX_STOP.has(w) || LEX_COMMON.has(w) || /[0-9]/.test(w) || LEX_CAR.test(w)) continue;
    out.add(w);
  }
  return [...out];
}

export async function tallyLexLabels(items) {
  const list = (items || []).filter((x) => x && x.text && ["abuse", "neg", "pos", "neu"].includes(x.label));
  if (!list.length) return;
  const st = await getState("autotune_lex");
  const w = st.w || {};
  const now = Date.now();
  for (const it of list) for (const t of lexTokens(it.text)) {
    const c = (w[t] ||= { abuse: 0, neg: 0, pos: 0, neu: 0 });
    c[it.label]++;
    c.last = now;
  }
  const keys = Object.keys(w);
  if (keys.length > 3000) keys.sort((a, b) => (w[a].last || 0) - (w[b].last || 0)).slice(0, keys.length - 3000).forEach((k) => delete w[k]);
  await setState("autotune_lex", { ...st, w, n: (st.n || 0) + list.length });
}

export async function runLexTune(settings, cfg, log) {
  const st = await getState("autotune_lex");
  const w = st.w || {};
  const lex = { ...(settings.lexicon || {}) };
  const have = {};
  for (const b of ["abuse", "negative", "positive"]) have[b] = new Set(parseRules(lex[b]).filter((r) => r.all.length === 1).map((r) => r.all[0]));
  const blocked = new Set(st.blocked || []);
  const minN = Number(cfg.lexMinPosts) || 6;
  const added = [], suggested = [];
  const total = (c) => c.abuse + c.neg + c.pos + c.neu;
  const cands = Object.entries(w).map(([t, c]) => {
    const top = ["abuse", "neg", "pos"].sort((a, b) => c[b] - c[a])[0];
    return { t, c, top, n: total(c), share: total(c) ? c[top] / total(c) : 0 };
  });
  for (const x of cands.filter((x) => x.n >= minN && x.share >= 0.8 && x.c[x.top] >= minN && !blocked.has(x.t)).sort((a, b) => b.c[b.top] - a.c[a.top])) {
    const b = LEX_BUCKET[x.top];
    if (["abuse", "negative", "positive"].some((k) => have[k].has(x.t))) continue;
    lex[b] = `${String(lex[b] || "").trim()} + ${x.t}`.replace(/^\s*\+\s*/, "");
    have[b].add(x.t);
    added.push(`${LEX_NAME[b]}: ${x.t}`);
    await addLog({ action: "add", group: `lexicon:${b}`, word: x.t, reason: `담당자·AI가 정한 성향 ${x.n}건 중 ${Math.round(x.share * 100)}%가 '${LEX_NAME[b]}'` });
    if (added.length >= (Number(cfg.lexMaxPerDay) || 5)) break;
  }
  // 사전 단어가 정답과 자꾸 어긋나면 삭제 추천 (30일에 한 번)
  const sugAt = st.suggestedAt || {};
  const now = Date.now();
  for (const b of ["abuse", "negative", "positive"]) for (const t of have[b]) {
    const c = w[t];
    if (!c || total(c) < minN) continue;
    const mine = c[{ abuse: "abuse", negative: "neg", positive: "pos" }[b]];
    if (mine / total(c) > 0.3) continue;
    if (sugAt[`${b}:${t}`] && now - sugAt[`${b}:${t}`] < 30 * 86400e3) continue;
    sugAt[`${b}:${t}`] = now;
    suggested.push(`${LEX_NAME[b]}: ${t}`);
    await addLog({ action: "suggest_remove", group: `lexicon:${b}`, word: t, rule: t, total: total(c), mine, strong: total(c) >= 15 && mine / total(c) <= 0.1, reason: `이 단어가 든 글 ${total(c)}건 중 '${LEX_NAME[b]}'로 정해진 건 ${mine}건뿐 — 사전에서 뺄지 확인해 주세요` });
    if (suggested.length >= 5) break;
  }
  if (added.length) { const { saveTracked } = await import("./settingsTrack.js"); await saveTracked({ lexicon: lex }, "자동 고도화"); }
  await setState("autotune_lex", { ...st, suggestedAt: sugAt });
  if (added.length || suggested.length) log.push(`성향 사전 자동 고도화: 추가 ${added.length}${added.length ? ` (${added.join(", ")})` : ""} · 삭제 추천 ${suggested.length}`);
  return { added, suggested };
}

async function applyLexLog(ref, e, op, who, settings) {
  const b = e.group.split(":")[1];
  const lex = { ...(settings.lexicon || {}) };
  let rules = ruleList(lex[b]);
  const k = norm(e.word);
  const st = await getState("autotune_lex");
  const blocked = new Set(st.blocked || []);
  if ((op === "undo" && e.action === "add") || (op === "apply" && e.action === "suggest_remove")) { rules = rules.filter((r) => norm(r) !== k); blocked.add(k); }
  else throw new Error("할 수 없는 작업입니다");
  lex[b] = rules.join(" + ");
  { const { saveTracked } = await import("./settingsTrack.js"); await saveTracked({ lexicon: lex }, `자동 고도화 ${op === "undo" ? "되돌리기" : "추천 적용"}: ${who}`); }
  await setState("autotune_lex", { ...st, blocked: [...blocked].slice(-500) });
  await ref.update(op === "undo" ? { undone: true, undoneBy: who, undoneAt: FieldValue.serverTimestamp() } : { applied: true, appliedBy: who, appliedAt: FieldValue.serverTimestamp() });
  const { reclassifyRange } = await import("./settingsTrack.js");
  return { ok: true, ...(await reclassifyRange(31)) };
}

// ── 담당자 판단 학습 (가비지에서 제외 · 가비지로 이동) ─────────────────
//  · 이슈로 올린 글에 반복해 나오는 낱말 → '학습된 이슈어' 그룹에 자동 추가 (현대차 단어 가까이 40글자 · 카톡은 안 보냄)
//  · 가비지로 내린 글에 반복해 나오는 낱말 → 그 글을 이슈로 만든 그룹의 예외어에 자동 추가
export async function tallyManual(posts, dir) {
  const list = (posts || []).filter(Boolean);
  if (!list.length) return;
  const st = await getState("autotune_manual");
  const up = st.up || {}, down = st.down || {};
  const now = Date.now();
  for (const p of list) {
    const toks = lexTokens(`${p.title || ""} ${String(p.desc || "").replace(/#[^\s#]+/g, " ")}`);
    if (dir === "up") for (const t of toks) { const c = (up[t] ||= { n: 0, t: [] }); c.n++; c.last = now; if (c.t.length < 3) c.t.push(String(p.title).slice(0, 80)); }
    else for (const g of p.kwGroups || []) for (const t of toks) { const c = ((down[g] ||= {})[t] ||= { n: 0, t: [] }); c.n++; c.last = now; if (c.t.length < 3) c.t.push(String(p.title).slice(0, 80)); }
  }
  const prune = (m) => { const k = Object.keys(m); if (k.length > 1500) k.sort((a, b) => (m[a].last || 0) - (m[b].last || 0)).slice(0, k.length - 1500).forEach((x) => delete m[x]); };
  prune(up); for (const g of Object.keys(down)) prune(down[g]);
  await setState("autotune_manual", { ...st, up, down });
}

// 학습 이슈어로 넣지 않는 흔한 말 (예: '주행'은 '자율주행 관련주' 같은 증시 글까지 이슈로 잡음)
export const LEARN_STOP = new Set(["주행", "자율주행", "운전", "운행", "차량", "자동차", "도로", "출시", "가격", "모델", "시장", "판매", "주가", "주식", "투자", "기술", "로봇", "공장", "전기차", "하이브리드", "신차", "중고차", "구매", "계약", "옵션", "디자인", "실내", "외관",
  // 이슈와 상관없는 흔한 말 ('차종'이 학습돼 대시보드 많이 걸린 키워드 1위가 되던 문제)
  "차종", "차급", "새롭게", "새로운", "새로", "연간", "연식", "올해", "내년", "작년", "최근", "국내", "해외", "라인업", "브랜드", "세대", "트림", "사양", "신형", "고객", "소비자", "이번", "관련", "정도", "예정"]);
export async function runManualTune(settings, cfg, log) {
  const st = await getState("autotune_manual");
  const up = st.up || {}, down = st.down || {};
  const blocked = new Set(st.blocked || []);
  const minN = Number(cfg.manualMin) || 3;
  let groups = [...(settings.keywordGroups || [])];
  const ruleWords = (txt) => new Set(parseRules(txt).flatMap((r) => r.all));
  const allIssueWords = new Set(groups.flatMap((g) => [...ruleWords(g.rules)]));
  const added = [];
  // 1) 이슈어 학습
  let lg = groups.find((g) => g.id === "learned");
  if (!lg) { lg = { id: "learned", name: "학습된 이슈어 (담당자가 '가비지에서 제외'한 글에서 배움)", role: "issue", collect: false, issue: true, alert: false, requireTarget: true, nearTarget: 40, rules: "" }; groups.push(lg); }
  const lrules = ruleList(lg.rules);
  // 배우기 전에 AI(Gemini 무료)에게 '이슈를 가리키는 구체적인 말인지' 먼저 물어봄 → 흔한 말이면 막고 건너뜀
  const pre = Object.entries(up).sort((a, b) => b[1].n - a[1].n).filter(([t, c]) => c.n >= minN && !blocked.has(`up:${t}`) && !allIssueWords.has(t) && !LEARN_STOP.has(t)).slice(0, 15);
  let vet = null;
  if (pre.length) { try { const { aiVet } = await import("./selfcheck.js"); vet = await aiVet(pre.map(([t, c]) => ({ w: t, samples: c.t })), "issue", settings, await getSecrets()); } catch {} }
  for (const [t, c] of Object.entries(up).sort((a, b) => b[1].n - a[1].n)) {
    if (c.n < minN || blocked.has(`up:${t}`) || allIssueWords.has(t) || LEARN_STOP.has(t)) continue;
    const dn = Object.values(down).reduce((a, m) => a + (m[t]?.n || 0), 0);
    if (dn > c.n * 0.25) continue; // 내린 글에도 자주 나오면 판단 보류
    if (vet?.get(t) && !vet.get(t).keep) { blocked.add(`up:${t}`); st.blocked = [...blocked].slice(-500); log.push(`학습 건너뜀(AI: ${vet.get(t).why}): ${t}`); continue; }
    lrules.push(t); allIssueWords.add(t);
    added.push(`이슈어: ${t}`);
    await addLog({ action: "add", group: "learned", field: "rules", gid: "learned", word: t, reason: `담당자가 이슈로 올린 글 ${c.n}건에 반복 등장`, samples: c.t });
    delete up[t];
    if (added.length >= 5) break;
  }
  if (lrules.length !== ruleList(lg.rules).length) groups = groups.map((g) => (g.id === "learned" ? { ...lg, rules: lrules.join(" + ") } : g));
  // 2) 예외어 학습 (그룹별)
  let exAdded = 0;
  for (const [gid, m] of Object.entries(down)) {
    const g = groups.find((x) => x.id === gid);
    if (!g || g.role !== "issue") continue;
    const hit = ruleWords(g.rules), exc = ruleWords(g.except);
    const ex = ruleList(g.except);
    for (const [t, c] of Object.entries(m).sort((a, b) => b[1].n - a[1].n)) {
      if (c.n < minN || hit.has(t) || exc.has(t) || blocked.has(`ex:${gid}:${t}`)) continue;
      if ((up[t]?.n || 0) > 0) continue; // 올린 글에도 나온 낱말은 제외어로 안 씀
      ex.push(t); exc.add(t);
      added.push(`${g.name} 예외어: ${t}`);
      await addLog({ action: "add", group: `except:${gid}`, field: "except", gid, word: t, reason: `담당자가 가비지로 내린 '${g.name}' 글 ${c.n}건에 반복 등장`, samples: c.t });
      delete m[t];
      if (++exAdded >= 5) break;
    }
    groups = groups.map((x) => (x.id === gid ? { ...x, except: ex.join(" + ") } : x));
    if (exAdded >= 5) break;
  }
  if (added.length) { const { saveTracked } = await import("./settingsTrack.js"); await saveTracked({ keywordGroups: groups }, "자동 고도화 (담당자 판단 학습)"); }
  await setState("autotune_manual", { ...st, up, down });
  if (added.length) log.push(`담당자 판단 학습: ${added.join(", ")}`);
  return { added };
}

// 학습으로 넣은 이슈어·예외어 되돌리기
async function applyGroupFieldLog(ref, e, op, who, settings) {
  if (!(op === "undo" && (e.action === "add" || e.action === "remove"))) throw new Error("할 수 없는 작업입니다");
  const k = norm(e.word);
  const bkey = e.field !== "rules" ? `ex:${e.gid}:${k}` : e.gid === "learned_alert" ? `aup:${k}` : e.gid === "learned_noalert" ? `adown:${k}` : `up:${k}`;
  // 추가 되돌리기 = 빼고 막기 · 삭제(자동 점검) 되돌리기 = 다시 넣고 막은 것 풀기
  const groups = (settings.keywordGroups || []).map((g) => {
    if (g.id !== e.gid) return g;
    const list = ruleList(g[e.field]).filter((r) => norm(r) !== k);
    if (e.action === "remove") list.push(e.word);
    return { ...g, [e.field]: list.join(" + ") };
  });
  const { saveTracked } = await import("./settingsTrack.js");
  await saveTracked({ keywordGroups: groups }, `자동 고도화 되돌리기: ${who}`);
  const st = await getState("autotune_manual");
  const bl = new Set(st.blocked || []);
  if (e.action === "add") bl.add(bkey); else for (const x of [bkey, `aup:${k}`, `adown:${k}`]) bl.delete(x);
  await setState("autotune_manual", { ...st, blocked: [...bl].slice(-500) });
  await ref.update({ undone: true, undoneBy: who, undoneAt: FieldValue.serverTimestamp() });
  const { reclassifyRange } = await import("./settingsTrack.js");
  return { ok: true, ...(await reclassifyRange(31)) };
}

// ── 카톡 알림 스스로 고도화 ──
// 담당자가 자동 알림이 안 간 글을 직접 카톡 공유 = '알렸어야 할 글' (up) · 알림이 간 글을 가비지로 내림 = '안 알려도 될 글' (down)
export async function tallyAlert(posts, dir) {
  if (!posts.length) return;
  const st = await getState("autotune_alert");
  const m = (st[dir] ||= {});
  const now = Date.now();
  for (const p of posts) {
    for (const t of new Set(lexTokens(`${p.title || ""} ${String(p.desc || "").replace(/#[^\s#]+/g, " ")}`))) {
      const c = (m[t] ||= { n: 0, t: [] }); c.n++; c.last = now; if (c.t.length < 3) c.t.push(String(p.title).slice(0, 80));
    }
  }
  const k = Object.keys(m); if (k.length > 1500) k.sort((a, b) => (m[a].last || 0) - (m[b].last || 0)).slice(0, k.length - 1500).forEach((x) => delete m[x]);
  await setState("autotune_alert", st);
}

// 3번 넘게 반복된 말 → AI 검토를 거쳐 '학습된 카톡 알림어'(learned_alert) · '학습된 카톡 제외어'(learned_noalert) 그룹에 넣음 (한 번에 각 3개까지)
export async function runAlertTune(groups, settings, secrets, minN = 3) {
  const st = await getState("autotune_alert");
  const man = await getState("autotune_manual");
  const blocked = new Set(man.blocked || []);
  const up = st.up || {}, down = st.down || {};
  const ruleWords = (txt) => new Set(parseRules(txt).flatMap((r) => r.all));
  const alertWords = new Set(groups.filter((g) => g.alert && g.role === "issue").flatMap((g) => [...ruleWords(g.rules)]));
  const noalertWords = new Set(groups.filter((g) => g.role === "noalert").flatMap((g) => [...ruleWords(g.rules)]));
  const added = [], rejected = [];
  let changed = false;
  const { aiVet } = await import("./selfcheck.js");
  const learn = async (src, other, gid, make, purpose, have, bkey) => {
    const cands = Object.entries(src).sort((a, b) => b[1].n - a[1].n)
      .filter(([t, c]) => c.n >= minN && !have.has(t) && !LEARN_STOP.has(t) && !blocked.has(`${bkey}:${t}`) && (other[t]?.n || 0) <= c.n * 0.25).slice(0, 8);
    if (!cands.length) return;
    const vet = await aiVet(cands.map(([t, c]) => ({ w: t, samples: c.t })), purpose, settings, secrets);
    if (!vet) return; // AI 확인 없이는 알림 규칙을 바꾸지 않음 (다음 점검 때 다시)
    let g = groups.find((x) => x.id === gid);
    if (!g) { g = make(); groups = [...groups, g]; }
    const list = ruleList(g.rules);
    let n = 0;
    for (const [t, c] of cands) {
      const v = vet.get(t);
      if (!v || !v.keep) { rejected.push(t); blocked.add(`${bkey}:${t}`); continue; }
      list.push(t); have.add(t); delete src[t]; n++;
      added.push(`${purpose === "alert" ? "알림어" : "제외어"} '${t}'`);
      await addLog({ action: "add", group: gid, field: "rules", gid, word: t, reason: `${purpose === "alert" ? "담당자가 자동 알림이 안 간 글을 직접 카톡 공유" : "카톡 알림이 간 글을 담당자가 가비지로 내림"} ${c.n}건에 반복 등장 · AI 확인: ${v.why}`, samples: c.t });
      if (n >= 3) break;
    }
    if (n) { groups = groups.map((x) => (x.id === gid ? { ...g, rules: list.join(" + ") } : x)); changed = true; }
  };
  await learn(up, down, "learned_alert", () => ({ id: "learned_alert", name: "학습된 카톡 알림어 (담당자가 직접 공유한 글에서 배움)", role: "issue", collect: false, issue: true, alert: true, requireTarget: true, nearTarget: 40, rules: "" }), "alert", alertWords, "aup");
  await learn(down, up, "learned_noalert", () => ({ id: "learned_noalert", name: "학습된 카톡 제외어 (알림 받고 가비지로 내린 글에서 배움)", role: "noalert", collect: false, issue: false, alert: false, requireTarget: false, rules: "" }), "noalert", noalertWords, "adown");
  await setState("autotune_alert", { ...st, up, down });
  await setState("autotune_manual", { ...man, blocked: [...blocked].slice(-500) });
  return { groups, changed, added, rejected };
}
