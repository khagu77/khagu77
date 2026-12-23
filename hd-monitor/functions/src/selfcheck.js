// 자가 점검 (30분마다): 담당자가 "이상하다"고 알려 주기 전에 시스템이 스스로 살펴보고 고칠 수 있는 건 고치고, 결과를 대시보드에 남김
//  · 가벼운 점검(문서 몇 건만 읽음)은 매번, 기록을 훑는 무거운 점검·AI 검토는 3시간마다
//  · 자동으로 바꾼 단어는 설정 → 자동 고도화 기록에 남아 '되돌리기'로 다시 살릴 수 있음
//  · AI 는 Gemini 무료 키만 (유료 키는 쓰지 않음) · 하루 횟수를 따로 셈
import { db, getState, setState, getSettings, getSecrets, FieldValue } from "./db.js";
import { norm } from "./keywords.js";
import { kstParts } from "./util.js";

const ptDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const ruleList = (rules) => String(rules || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);
const kwKey = (w) => String(w).replace(/[.~*/[\]]/g, " ").trim() || "기타";
const addLog = (e) => db.collection("kwlog").add({ at: FieldValue.serverTimestamp(), by: "auto", undone: false, ...e });

// ── AI 검토: 자동으로 배운(배울) 단어가 '이슈를 가리키는 구체적인 말'인지 '어디에나 나오는 흔한 말'인지 ──
// words: [{ w, samples: [제목…] }] · purpose: 'issue'(이슈어) | 'alert'(카톡 알림어) | 'noalert'(카톡 제외어) | 'target'(현대차 관련어) | 'except'(예외어)
// 반환: Map(word → { keep, why }) · AI 를 못 쓰면 null (그땐 규칙만으로 판단)
const PURPOSE = {
  issue: "이 말이 들어간 글을 '현대차 이슈 글'로 잡는 이슈어. 결함·고장·사고·리콜·불만·논란·신차 소식처럼 이슈를 직접 가리키는 구체적인 말이어야 함. '차종·새롭게·연간·올해·브랜드'처럼 어떤 글에나 나오는 말은 안 됨",
  alert: "이 말이 들어간 현대차 글을 담당자에게 카톡으로 바로 알리는 알림어. 담당자가 즉시 알아야 할 위험·결함·사고·논란을 가리키는 구체적인 말이어야 함",
  noalert: "이 말이 들어간 글은 카톡 알림을 보내지 않는 제외어. 광고·이벤트·홍보·판매·중고 매물·단순 후기처럼 알릴 필요 없는 글을 가리키는 말이어야 하며, 사고·결함·리콜 같은 위험 신호를 가릴 수 있는 말이면 안 됨",
  target: "이 말이 있으면 현대차·제네시스 관련 글로 보는 관련어. 현대차·제네시스 차종명·코드명·브랜드명처럼 현대차를 분명히 가리키는 말이어야 함. 일반 명사·타사 차·흔한 말은 안 됨",
  trend: "갑자기 많이 나와 '새로 번지는 현대차 품질 이슈'로 자동 등록하려는 이슈어. 특정 결함·고장 증상이나 그 증상이 난 부품을 가리키는 말(예: 라디에이터·냉각수 누수)만 true. 일반 명사·동사·말끝·장소·지역·계절·정비소/시공 광고 말(예: 가능·예약·조건·겨울·출장·고객님·설명서·아래)은 false",
  except: "이 말이 있으면 해당 이슈 그룹에서 빼는 예외어. 오탐(다른 뜻으로 쓰인 글)만 골라내는 말이어야 하며, 진짜 이슈 글에도 흔히 나오는 말이면 안 됨",
};
export async function aiVet(words, purpose, settings, secrets) {
  if (!words.length || !secrets.geminiKey) return null;
  const st = await getState("ai_selfcheck");
  if (st.day !== ptDay()) { st.day = ptDay(); st.used = 0; }
  if ((st.used || 0) >= (Number(settings.ai?.selfCheckDailyMax) || 20) || st.blockedUntil > Date.now()) return null;
  st.used = (st.used || 0) + 1; st.lastAt = Date.now();
  const model = settings.ai?.alertModel || "gemini-flash-lite-latest";
  const prompt = `당신은 현대자동차 온라인 이슈 모니터링 시스템의 키워드 관리자입니다. 아래 단어들은 시스템이 담당자 행동에서 자동으로 배운(또는 배우려는) 단어입니다.
용도: ${PURPOSE[purpose] || purpose}
각 단어가 이 용도에 맞으면 keep=true, 너무 흔하거나 용도에 안 맞아 오탐을 늘릴 말이면 keep=false. ${purpose === "trend" ? "애매하면 false (확실할 때만 true)." : "애매하면 true (함부로 빼지 않음)."} why는 20자 이내 한국어.
단어 목록(JSON, samples = 그 단어가 나온 글 제목 예):
${JSON.stringify(words.slice(0, 30).map((x) => ({ word: x.w, samples: (x.samples || []).slice(0, 3) })))}`;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(secrets.geminiKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json",
        responseSchema: { type: "ARRAY", items: { type: "OBJECT", properties: { word: { type: "STRING" }, keep: { type: "BOOLEAN" }, why: { type: "STRING" } }, required: ["word", "keep", "why"] } } } }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 429 || r.status === 503) st.blockedUntil = Date.now() + (r.status === 429 ? 60 : 20) * 60e3;
      st.lastErr = `${r.status}: ${String(j.error?.message || "").slice(0, 120)}`;
      await setState("ai_selfcheck", st);
      return null;
    }
    const out = JSON.parse(j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "[]");
    st.lastErr = null;
    await setState("ai_selfcheck", st);
    return new Map(out.filter((x) => x && x.word).map((x) => [String(x.word).trim(), { keep: x.keep !== false, why: String(x.why || "").slice(0, 40) }]));
  } catch (e) {
    st.lastErr = String(e.message).slice(0, 120);
    await setState("ai_selfcheck", st);
    return null;
  }
}

// 그룹 필드에서 단어 빼기 + 다시 배우지 않게 막기 + 기록
async function dropWords(groups, gid, field, words, reasonOf, blockKey) {
  const gone = new Set(words.map(norm));
  const next = groups.map((g) => (g.id === gid ? { ...g, [field]: ruleList(g[field]).filter((r) => !gone.has(norm(r))).join(" + ") } : g));
  for (const w of words) await addLog({ action: "remove", group: field === "rules" ? gid : `except:${gid}`, field, gid, word: w, reason: `자가 점검: ${reasonOf(w)}` });
  if (blockKey) {
    const st = await getState("autotune_manual");
    await setState("autotune_manual", { ...st, blocked: [...new Set([...(st.blocked || []), ...words.map((w) => blockKey(norm(w)))])].slice(-500) });
  }
  return next;
}

export async function runSelfCheck({ force = false } = {}) {
  const now = Date.now();
  const settings = await getSettings(true);
  const secrets = await getSecrets();
  const items = []; // { k, level: ok|fix|warn, msg }
  const push = (k, level, msg) => items.push({ k, level, msg: String(msg).slice(0, 200) });
  const sc = await getState("selfcheck");
  const heavy = force || !sc.heavyAt || now - sc.heavyAt > 3 * 3600e3;
  let groups = [...(settings.keywordGroups || [])];
  let groupsChanged = false;
  let reclassDays = 0;

  const { day: today } = kstParts();
  const days = [0, 1, 2].map((i) => kstParts(new Date(now - i * 86400e3)).day);
  const stats = (await db.getAll(...days.map((d) => db.doc(`stats/${d}`)))).map((s) => s.data() || {});
  const issue2 = (stats[0].issue || 0) + (stats[1].issue || 0);
  const share = (w) => { const n = (stats[0].kwIssue?.[kwKey(w)] || 0) + (stats[1].kwIssue?.[kwKey(w)] || 0); return { n, r: issue2 ? n / issue2 : 0 }; };
  const { LEARN_STOP } = await import("./autotune.js");

  // 1) 학습된 이슈어·카톡 알림어: 너무 넓게 걸리는 말(최근 이슈 글 5%·20건 이상) · 흔한 말 → 빼고 다시 분류
  for (const gid of ["learned", "learned_alert"]) {
    const g = groups.find((x) => x.id === gid);
    const words = ruleList(g?.rules);
    if (!words.length) continue;
    const bad = new Map();
    for (const w of words) {
      const s = share(w);
      if (LEARN_STOP.has(w)) bad.set(w, "이슈와 상관없는 흔한 말");
      else if (s.n >= 20 && s.r >= 0.05) bad.set(w, `최근 이슈 글 ${issue2}건 중 ${s.n}건(${Math.round(s.r * 100)}%)에 걸리는 너무 넓은 말`);
    }
    // AI 검토 (3시간마다 · 아직 검토 안 한 단어만)
    if (heavy) {
      const vetted = new Set(sc.vetted?.[gid] || []);
      const todo = words.filter((w) => !bad.has(w) && !vetted.has(w));
      const res = await aiVet(todo.map((w) => ({ w })), gid === "learned" ? "issue" : "alert", settings, secrets);
      if (res) {
        for (const w of todo) { const v = res.get(w); if (v && !v.keep) bad.set(w, `AI 검토: ${v.why || "흔한 말"}`); else vetted.add(w); }
        sc.vetted = { ...(sc.vetted || {}), [gid]: [...vetted].slice(-300) };
      }
    }
    if (bad.size) {
      groups = await dropWords(groups, gid, "rules", [...bad.keys()], (w) => bad.get(w), (k) => (gid === "learned" ? `up:${k}` : `aup:${k}`));
      groupsChanged = true; reclassDays = 2;
      push(gid, "fix", `${g.name}: ${[...bad].map(([w, why]) => `'${w}' 뺌 (${why})`).join(" · ")}`);
    } else push(gid, "ok", `${g.name} ${words.length}개 이상 없음`);
  }

  // 2) 학습된 카톡 제외어: 담당자가 같은 말이 든 글을 직접 카톡으로 공유했으면(알려야 할 글) 빼기
  try {
    const g = groups.find((x) => x.id === "learned_noalert");
    const words = ruleList(g?.rules);
    if (words.length) {
      const at = await getState("autotune_alert");
      const bad = words.filter((w) => (at.up?.[norm(w)]?.n || 0) >= 2);
      if (bad.length) {
        groups = await dropWords(groups, "learned_noalert", "rules", bad, (w) => `담당자가 '${w}' 글을 직접 카톡 공유 ${at.up[norm(w)].n}번 — 알려야 할 글을 막는 말`, (k) => `adown:${k}`);
        groupsChanged = true;
        push("learned_noalert", "fix", `카톡 제외어 ${bad.map((w) => `'${w}'`).join(", ")} 뺌 (담당자가 직접 공유한 글에 나옴)`);
      } else push("learned_noalert", "ok", `학습된 카톡 제외어 ${words.length}개 이상 없음`);
    }
  } catch (e) { push("learned_noalert", "warn", `점검 오류: ${String(e.message).slice(0, 120)}`); }

  // 3) 자동 학습 예외어 · 자동 추가 관련어 (3시간마다): 담당자 판단과 어긋나거나 AI 가 흔한 말이라고 보면 빼기
  if (heavy) try {
    const man = await getState("autotune_manual");
    // 조건 하나로만 찾고 나머지는 여기서 거름 (여러 조건을 한 번에 찾으면 데이터베이스 색인이 따로 필요해 오류)
    const q = await db.collection("kwlog").where("by", "==", "auto").orderBy("at", "desc").limit(400).get().catch(() => db.collection("kwlog").where("by", "==", "auto").limit(400).get());
    const logs = q.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => e.action === "add" && !e.undone);
    // 예외어: 담당자가 그 말이 든 글을 이슈로 두 번 넘게 올렸으면 → 진짜 이슈를 가리는 예외어
    const ex = logs.filter((e) => e.field === "except" && e.gid);
    const exBad = new Map();
    for (const e of ex) {
      const g = groups.find((x) => x.id === e.gid);
      if (!g || !ruleList(g.except).some((r) => norm(r) === norm(e.word))) continue;
      const n = man.up?.[norm(e.word)]?.n || 0;
      if (n >= 2) (exBad.get(e.gid) || exBad.set(e.gid, new Map()).get(e.gid)).set(e.word, `담당자가 '${e.word}' 글을 이슈로 올림 ${n}번 — 진짜 이슈를 가리는 예외어`);
    }
    const exTodo = ex.filter((e) => !(sc.vetted?.except || []).includes(`${e.gid}:${e.word}`) && !exBad.get(e.gid)?.has(e.word) && ruleList(groups.find((x) => x.id === e.gid)?.except).some((r) => norm(r) === norm(e.word)));
    if (exTodo.length) {
      const res = await aiVet(exTodo.map((e) => ({ w: e.word, samples: e.samples })), "except", settings, secrets);
      if (res) {
        const v2 = new Set(sc.vetted?.except || []);
        for (const e of exTodo) { const v = res.get(e.word); if (v && !v.keep) (exBad.get(e.gid) || exBad.set(e.gid, new Map()).get(e.gid)).set(e.word, `AI 검토: ${v.why}`); else v2.add(`${e.gid}:${e.word}`); }
        sc.vetted = { ...(sc.vetted || {}), except: [...v2].slice(-500) };
      }
    }
    for (const [gid, m] of exBad) {
      groups = await dropWords(groups, gid, "except", [...m.keys()], (w) => m.get(w), (k) => `ex:${gid}:${k}`);
      groupsChanged = true; reclassDays = 2;
      push("except", "fix", `${groups.find((x) => x.id === gid)?.name || gid} 예외어: ${[...m].map(([w, why]) => `'${w}' 뺌 (${why})`).join(" · ")}`);
    }
    if (ex.length && !exBad.size) push("except", "ok", `자동 학습 예외어 ${ex.length}개 이상 없음`);

    // 자동 추가 관련어(신차명·코드명): AI 가 현대차를 가리키는 말이 아니라고 보면 빼기
    const ast = await getState("autotune");
    const tg = groups.find((g) => g.role === "target" || g.id === "target");
    const auto = (ast.added || []).map((a) => a.w).filter((w) => w && ruleList(tg?.rules).some((r) => norm(r) === norm(w)));
    const tTodo = auto.filter((w) => !(sc.vetted?.target || []).includes(w));
    if (tg && tTodo.length) {
      const res = await aiVet(tTodo.map((w) => ({ w })), "target", settings, secrets);
      if (res) {
        const v2 = new Set(sc.vetted?.target || []);
        const bad = tTodo.filter((w) => res.get(w) && !res.get(w).keep);
        tTodo.filter((w) => !bad.includes(w)).forEach((w) => v2.add(w));
        sc.vetted = { ...(sc.vetted || {}), target: [...v2].slice(-500) };
        if (bad.length) {
          groups = groups.map((g) => (g === tg ? { ...g, rules: ruleList(g.rules).filter((r) => !bad.some((w) => norm(w) === norm(r))).join(" + ") } : g));
          await setState("autotune", { ...ast, added: (ast.added || []).filter((a) => !bad.includes(a.w)), blocked: [...new Set([...(ast.blocked || []), ...bad.map(norm)])] });
          for (const w of bad) await addLog({ action: "remove", group: "target", word: w, reason: `자가 점검 · AI 검토: ${res.get(w).why}` });
          groupsChanged = true; reclassDays = 2;
          push("target", "fix", `자동 추가 관련어 ${bad.map((w) => `'${w}' (${res.get(w).why})`).join(", ")} 뺌`);
        }
      }
    }
    if (auto.length && !items.some((x) => x.k === "target")) push("target", "ok", `자동 추가 관련어 ${auto.length}개 이상 없음`);

    // 성향 사전: 담당자·AI 판단과 거의 늘 어긋나는 단어(강력 추천)는 바로 삭제 적용
    const sq = await db.collection("kwlog").where("action", "==", "suggest_remove").limit(200).get();
    const strong = sq.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => !e.undone && !e.applied && String(e.group || "").startsWith("lexicon:") && (typeof e.strong === "boolean" ? e.strong : (() => { const m = String(e.reason || "").match(/글\s*(\d+)건 중 .*?(\d+)건뿐/); return !!m && +m[1] >= 15 && +m[2] / +m[1] <= 0.1; })()));
    if (strong.length) {
      const { applyKwLog } = await import("./autotune.js");
      const done = [];
      for (const e of strong.slice(0, 10)) { try { await applyKwLog(e.id, "apply", "자가 점검"); done.push(e.word); } catch {} }
      if (done.length) push("lexicon", "fix", `성향 사전: 판단과 늘 어긋나는 단어 ${done.map((w) => `'${w}'`).join(", ")} 삭제 적용`);
    }
    // 카톡 알림 스스로 고도화: 담당자가 직접 공유한 글(놓친 알림)·알림 받고 가비지로 내린 글에서 알림어·제외어 배우기
    try {
      const { runAlertTune } = await import("./autotune.js");
      const r = await runAlertTune(groups, settings, secrets);
      if (r.changed) { groups = r.groups; groupsChanged = true; reclassDays = Math.max(reclassDays, 1); }
      if (r.added.length) push("alertTune", "fix", `카톡 알림 학습: ${r.added.join(" · ")}`);
      if (r.rejected.length) push("alertTune", "ok", `카톡 알림 학습 후보 중 AI가 흔한 말로 본 것 건너뜀: ${r.rejected.join(", ")}`);
    } catch (e) { push("alertTune", "warn", `카톡 알림 학습 오류: ${e.message}`); }
    sc.heavyAt = now;
  } catch (e) { push("heavy", "warn", `자동 학습 단어 점검 오류: ${String(e.message).slice(0, 120)}`); sc.heavyAt = now; }

  if (groupsChanged) {
    const { saveTracked, reclassifyRange } = await import("./settingsTrack.js");
    await saveTracked({ keywordGroups: groups }, "자가 점검: 자동 학습 단어 정리");
    if (reclassDays) { const r = await reclassifyRange(reclassDays); push("reclass", "fix", `오늘 글 ${r.scanned}건 다시 분류 (${r.changed}건 바뀜)${r.queued ? ` · 어제 글은 이어서` : ""}`); }
  }

  // 4) 그래프 숫자 점검 (최근 7일): 같은 날 통계 안에서 서로 맞아야 하는 숫자들을 맞춰 봄 → 어긋나면(빈 칸·누락) 그날 게시물로 다시 세어 그 칸만 고침
  //    전체 = 채널별 합 = 성향별 합 = 시간대별 합 = 이슈 + 가비지 · 이슈 = 채널별 이슈 합 = 성향별 이슈 합 = 시간대별 이슈 합
  //    (12/7 성향 막대·부정 비율 그래프가 비던 것 같은 문제를 담당자가 보기 전에 스스로 찾아 고침 · 한 번에 하루만)
  {
    const more = (await db.getAll(...[3, 4, 5, 6].map((i) => db.doc(`stats/${kstParts(new Date(now - i * 86400e3)).day}`)))).map((x) => x.data() || {});
    const all = [...stats, ...more].map((s, i) => ({ s, day: kstParts(new Date(now - i * 86400e3)).day }));
    const sum = (m) => Object.values(m || {}).reduce((a, n) => a + (typeof n === "number" ? n : 0), 0);
    const off = (a, b) => Math.abs(a - b) > Math.max(5, b * 0.02);
    const NAMES = { ch: "채널별", sent: "성향별", hour: "시간대별", chIssue: "채널별 이슈", sentIssue: "성향별 이슈", hourIssue: "시간대별 이슈", split: "이슈+가비지" };
    let fixed = false;
    for (const { s, day } of all) {
      if (fixed || !s.total) continue;
      const bad = [];
      for (const f of ["ch", "sent", "hour"]) if (off(sum(s[f]), s.total)) bad.push(f);
      for (const f of ["chIssue", "sentIssue", "hourIssue"]) if (s[f] !== undefined && off(sum(s[f]), s.issue || 0)) bad.push(f);
      if (off((s.issue || 0) + (s.garbage || 0), s.total)) bad.push("split");
      if (!bad.length) continue;
      const start = new Date(Date.parse(`${day}T00:00:00+09:00`));
      const snap = await db.collection("posts").where("collectedAt", ">=", start).where("collectedAt", "<", new Date(start.getTime() + 86400e3))
        .select("channel", "sentiment", "isIssue", "must", "excluded", "collectedAt").get();
      const { statsDelta } = await import("./store.js");
      const d = statsDelta(snap.docs.map((x) => x.data()).filter((p) => !p.excluded));
      // 다시 센 결과도 기록과 같으면(=통계가 아니라 기준 차이) 고치지 않음
      const patch = {};
      for (const f of bad) {
        if (f === "split") { if (d.total === s.total) Object.assign(patch, { issue: d.issue, garbage: d.garbage }); }
        else if (sum(d[f]) !== sum(s[f])) patch[f] = d[f];
      }
      if (!Object.keys(patch).length) continue;
      await db.doc(`stats/${day}`).update(patch);
      push("stats", "fix", `${day.slice(5)} 그래프 숫자가 어긋나 다시 셈: ${Object.keys(patch).map((f) => NAMES[f] || f).join(" · ")} (전체 ${d.total}건 · 이슈 ${d.issue}건 기준)`);
      fixed = true;
    }
    if (!fixed) push("stats", "ok", "최근 7일 그래프 숫자 맞음");
  }

  // 5) AI 성향 분석 멈춤: 마지막 성공이 4시간 넘었는데 하루 몫이 남아 있으면 → 오래 걸린 쉬는 표시 풀기 + 경고
  try {
    const st = await getState("ai");
    const lastOk = st.lastOk?.at || 0;
    const capped = st.day === ptDay() && (st.used || 0) >= 16 && (st.liteUsed || 0) >= 16;
    if (secrets.geminiKey && !capped && now - lastOk > 4 * 3600e3) {
      let cleared = false;
      for (const k of ["geminiBlockedUntil", "liteBlockedUntil"]) if (st[k] > now + 45 * 60e3) { st[k] = 0; cleared = true; }
      if (cleared) await setState("ai", st);
      push("ai", "warn", `AI 성향 분석 마지막 성공 ${lastOk ? `${Math.round((now - lastOk) / 3600e3)}시간 전` : "기록 없음"}${st.lastErr?.msg ? ` · 최근 오류: ${String(st.lastErr.msg).slice(0, 80)}` : ""}${cleared ? " · 오래 걸린 쉬는 표시를 풀어 다시 시도" : ""}`);
    } else push("ai", "ok", capped ? "AI 성향 분석: 오늘 무료 몫 소진 (오후 5시 초기화)" : "AI 성향 분석 정상");
  } catch (e) { push("ai", "warn", `점검 오류: ${String(e.message).slice(0, 120)}`); }

  // 6) 꼭 받을 글(필수 수집 채널 등)인데 카톡이 안 나간 글 (최근 24시간)
  try {
    const mm = await getState("must_missed");
    const recent = (mm.items || []).filter((x) => now - x.at < 24 * 3600e3 && !/가비지|중복|알림 대상 아님/.test(x.why || ""));
    if (recent.length) push("must", "warn", `꼭 받을 글 ${recent.length}건 카톡 안 나감: ${recent.slice(-3).map((x) => `${x.t} (${x.why})`).join(" / ")}`);
    else push("must", "ok", "꼭 받을 글 카톡 모두 나감");
  } catch (e) { push("must", "warn", `점검 오류: ${String(e.message).slice(0, 120)}`); }

  // 6-1b) 보내기 직전 최종 검수에서 뺀 알림 (최근 24시간) — 잘못 뺀 게 없는지 담당자가 볼 수 있게 목록으로
  try {
    const rd = await getState("review_drops");
    const items = (rd.items || []).filter((x) => now - x.at < 24 * 3600e3);
    if (items.length) push("review", "ok", `최종 검수에서 뺀 알림 ${items.length}건: ${items.slice(-4).map((x) => `[${x.card}] ${x.t} (${x.why})`).join(" / ")}`);
    else push("review", "ok", "최종 검수에서 뺀 알림 없음 (24시간)");
  } catch (e) { push("review", "warn", `최종 검수 점검 오류: ${String(e.message).slice(0, 120)}`); }

  // 6-2) 언론 사고 기사(화재·돌진·역주행·급발진·시동꺼짐) 카톡 누락 감시 + 자동 재발송 (최근 24시간)
  //   같은 사고 묶음·비슷한 제목·해외·사고 자체 제외어·AI '사고 아님'은 정상 판단으로 봄
  //   그 밖(늦게 잡힘·제외 규칙 등)으로 빠진 기사는 12시간 안이면 한 번 다시 보냄 · 다시 보내도 안 나가면 '확인 필요'
  try {
    const am = await getState("acc_missed");
    const items = (am.items || []).filter((x) => now - x.at < 24 * 3600e3);
    const ok = (x) => /^(같은 사고|비슷한 제목|해외 사고|카톡 제외어|AI 사고 아님|옛 기사 재노출|최종 검수|구글 뉴스 단독)/.test(x.why || "");
    const todo = items.filter((x) => !ok(x) && !x.re && now - x.at < 12 * 3600e3);
    let resent = [];
    if (todo.length) {
      const ids = [...new Set(todo.map((x) => x.id))].slice(0, 10);
      const docs = await db.getAll(...ids.map((id) => db.doc(`posts/${id}`)));
      const posts = docs.filter((d) => d.exists).map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.alerted && !p.manualGarbage && !p.dupOf);
      if (posts.length) {
        const { sendAlerts } = await import("./alerts.js");
        const { buildContext } = await import("./classify.js");
        const log = [];
        resent = (await sendAlerts(posts, buildContext(settings), secrets, log, { resend: true })) || [];
        if (!resent.length && log.length) push("acc", "warn", `다시 보내기 안 됨: ${log.slice(-2).join(" / ")}`);
      }
      for (const x of todo) { x.re = 1; if (resent.includes(x.id)) x.sent = 1; }
      await setState("acc_missed", { items: (am.items || []).slice(-60) });
    }
    const sentN = items.filter((x) => x.sent).length;
    const bad = items.filter((x) => !ok(x) && !x.sent);
    const aiN = items.filter((x) => /^AI 사고 아님/.test(x.why || "")).length;
    if (resent.length) push("acc", "fix", `놓친 언론 사고 기사 ${resent.length}건 카톡 다시 보냄`);
    if (bad.length) push("acc", "warn", `언론 사고 기사 ${bad.length}건 카톡 안 나감 (다시 보내도 같은 사고 등으로 빠짐): ${bad.slice(-3).map((x) => `${x.t} (${x.why})`).join(" / ")}`);
    else if (!resent.length) push("acc", "ok", `언론 사고 기사 카톡 누락 없음 (24시간${sentN ? ` · 다시 보낸 ${sentN}건` : ""}${aiN ? ` · AI가 사고 아님으로 뺀 ${aiN}건` : ""})`);
  } catch (e) { push("acc", "warn", `사고 기사 누락 점검 오류: ${String(e.message).slice(0, 120)}`); }

  // 6-3) 동호회 이슈 글 작성자(닉네임) 빈칸: 대기열에서 빠진 글을 다시 넣음 (3시간마다 · 최근 3일)
  if (heavy) try {
    const { backfillCafe } = await import("./cafeAuthors.js");
    const n = await backfillCafe(3);
    if (n) push("author", "fix", `작성자 빈 동호회 글 ${n}건을 닉네임 확인 대기열에 다시 넣음`);
    else push("author", "ok", "동호회 글 작성자 확인 대기열 정상");
  } catch (e) { push("author", "warn", `작성자 점검 오류: ${String(e.message).slice(0, 120)}`); }

  // 7) 수집 멈춤
  try {
    const s = (await db.doc("status/main").get()).data() || {};
    const at = s.lastRun?.at?.toMillis?.() || +new Date(s.lastRun?.at || 0);
    if (at && now - at > 20 * 60e3) push("collect", "warn", `마지막 수집이 ${Math.round((now - at) / 60e3)}분 전 — 수집이 멈췄을 수 있음`);
    else push("collect", "ok", "수집 정상 (5분마다)");
    // 크롬 수집 도우미(네이버 동호회·뽐뿌): 3시간 넘게 안 들어오면 PC·크롬이 꺼졌거나 도우미가 멈춘 것
    const ext = s.extLast?.at?.toMillis?.() || +new Date(s.extLast?.at || 0);
    if (ext && now - ext > 3 * 3600e3) push("ext", "warn", `크롬 수집 도우미가 ${Math.round((now - ext) / 3600e3)}시간째 안 들어옴 — 수집 PC의 크롬·도우미를 확인해 주세요`);
    else if (ext) push("ext", "ok", "크롬 수집 도우미 정상");
  } catch (e) { push("collect", "warn", `점검 오류: ${String(e.message).slice(0, 120)}`); }

  // 8) 최근 1시간 수집 기록의 오류·실패 (카톡 발송 실패 = 카카오 연결 만료 등 → 담당자가 다시 연결해야 함)
  try {
    const runs = ((await getState("runs")).items || []).filter((r) => now - (r.at?.toMillis?.() || +new Date(r.at || 0)) < 3600e3);
    const lines = runs.flatMap((r) => (r.log || []).map(String)).filter((l) => /오류|실패|rror|막힘/.test(l) && !/Gemini 503|과부하|high demand/.test(l));
    const kakao = lines.filter((l) => /알림 실패|카톡/.test(l));
    const uniq = [...new Set(lines.map((l) => l.replace(/\d+/g, "#").slice(0, 60)))];
    if (kakao.length) push("kakao", "warn", `카톡 발송 실패 ${kakao.length}건: ${kakao[kakao.length - 1].slice(0, 120)} — 해당 담당자는 '내 알림 · 정보'에서 카카오톡 다시 연결`);
    else push("kakao", "ok", "카톡 전송 오류 없음 (최근 1시간 · 카카오 연결·전송 실패만 보는 항목)");
    if (uniq.length >= 1 && lines.length - kakao.length >= 3) push("errors", "warn", `최근 1시간 수집 오류 ${lines.length - kakao.length}건 (예: ${lines.filter((l) => !kakao.includes(l)).slice(-2).map((l) => l.slice(0, 70)).join(" / ")})`);
    else push("errors", "ok", "최근 1시간 수집 오류 없음");
  } catch (e) { push("kakao", "warn", `점검 오류: ${String(e.message).slice(0, 120)}`); }

  const res = { at: new Date(now), fixed: items.filter((x) => x.level === "fix").length, warn: items.filter((x) => x.level === "warn").length, ok: items.filter((x) => x.level === "ok").length, items };
  const hist = [...(sc.history || []), ...items.filter((x) => x.level !== "ok").map((x) => ({ ...x, at: now }))].slice(-60);
  await setState("selfcheck", { ...sc, history: hist, lastAt: now });
  await db.doc("status/main").set({ selfCheck: { ...res, recent: hist.slice(-8).reverse() } }, { merge: true });
  return res;
}
