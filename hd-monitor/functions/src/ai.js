// AI 성향 재분석: Google Gemini(무료 한도) 먼저 → 한도 초과·오류면 Claude API 로 이어서
import Anthropic from "@anthropic-ai/sdk";
import { db, getState, setState } from "./db.js";
import { isDefectJackpot } from "./sentiment.js";
// AI가 '○○ 당첨'(결함 발생) 글을 긍정·중립으로 봐도 부정으로 고침
const jackpotFix = (r, p) => (isDefectJackpot(p) && (r.sentiment === "pos" || r.sentiment === "neu") ? { ...r, sentiment: "neg", reason: `결함 '당첨' 표현 · ${r.reason || ""}`.slice(0, 80) } : r);

const LABELS = ["pos", "neu", "neg", "abuse"];

// 판정 기준 — 현대자동차 온라인 여론 모니터링 관점 (글이 '현대차·제네시스'에 대해 어떤 인상을 주는지)
const SYSTEM = `당신은 현대자동차 온라인 여론 모니터링 담당자입니다. 각 게시물이 현대자동차·제네시스(브랜드·차량·서비스·회사·임직원·판매망)에 대해 어떤 인상을 주는 글인지 판정하세요.

[라벨]
- pos(긍정): 현대차·제네시스에 대한 칭찬·만족·추천·호평, 판매 호조·수상·좋은 평가 같은 긍정적 소식, 결함을 빠르게 해결해 줬다는 경험담
- neu(중립): 평가 없이 사실만 전하는 정보·뉴스(신차 출시·가격·제원·예상도·출시일·스파이샷·비교 정리), 단순 질문·정비 방법·구매 상담·판매 광고, 현대차와 관계없는 글(타사 차·일반 교통·생활 글), 판단하기 애매한 글
- neg(부정): 현대차·제네시스 차량의 결함·고장·누유·소음·화재·사고(현대차 차량이 관련된 것)·리콜·무상수리, 품질·서비스·가격·AS 불만, 불공정·차별 논란, 판매 부진·악재 같은 구체적인 문제 제기나 비판
- abuse(단순비난): 구체적인 근거 없이 현대차·제네시스를 향한 욕설·조롱·비아냥만 있는 글 (예: 흉기차·현기차·"역시 현대" 비꼼)

[판정 요령]
- 제목을 가장 중요하게 보고, 본문 앞부분으로 보충하세요.
- 기준은 '현대차·제네시스에 대한' 인상입니다. 타사(기아·테슬라·BMW 등)를 칭찬하거나 비판하는 글은 현대차와 직접 비교해 깎아내리지 않는 한 neu.
- 리콜·무상수리 안내는 정보성이라도 결함이 있다는 뜻이므로 neg.
- '화재' '사고' 같은 단어만 보고 neg 로 하지 마세요. 화재 진압 로봇 개발·소방 훈련·교통 캠페인처럼 현대차 차량 문제와 무관하면 neu.
- 차량 사고·화재 기사에서 현대차 차종이 나오면 neg, 차종이 없거나 타사 차면 neu.
- 신차 소식은 "가격 인상 논란" "디자인 혹평" 처럼 비판이 실리면 neg, "역대급" "호평" 처럼 칭찬이 실리면 pos, 단순 소개면 neu.
- 욕·조롱이 있어도 결함·불만 같은 구체적인 문제를 함께 말하면 abuse 가 아니라 neg.
- 초성·변형 욕도 욕으로 보세요: ㅈ된듯·ㅈ됐다(좆됐다), ㅅㅂ·ㅆㅂ(씨발), ㅂㅅ(병신), ㄱㅅㄲ, ㅈㄹ(지랄), 개○○, 현기·흉기·현대가 현대했다 등. "현기차 ㅈ된듯 ㅋㅋ"처럼 조롱만 있으면 abuse, 가격·품질 같은 근거를 함께 말하면 neg.
- 동호회·커뮤니티 글에서 결함·고장·불량이 생긴 것을 '당첨'으로 비꼬는 표현(예: "습기 당첨", "ICCU 당첨", "누유 당첨됐습니다", "누수 당첨", "크랙 당첨", "열변형 당첨", "황변 당첨", "부식 당첨", "도장 까짐 당첨", "단차 당첨", "저도 당첨")은 복권 당첨이 아니라 결함 발생입니다. 긍정·중립이 될 수 없고 neg (근거 없이 조롱만이면 abuse). 로또·경품·이벤트·청약 같은 진짜 당첨 이야기는 예외.
- 판매 광고·정비소 홍보·중고차 매물은 neu.
- 애매하면 neu.

reason 에는 판단 근거를 한국어 30자 이내로 쓰세요.`;

// 담당자가 직접 고친 성향 (최근 것 · 1시간마다 새로 읽음) → 판정 예시로 넣어 우리 기준을 따라가게
async function manualExamples() {
  const st = await getState("ai_examples");
  if (st.at && Date.now() - st.at < 3600e3) return st.list || [];
  let list = [];
  try {
    const qs = await db.collection("posts").where("sentimentBy", "==", "manual").limit(200).select("title", "sentiment", "sentimentAt", "collectedAt").get();
    list = qs.docs.map((d) => d.data()).filter((p) => p.title)
      .sort((a, b) => (b.sentimentAt?.toMillis?.() || b.collectedAt?.toMillis?.() || 0) - (a.sentimentAt?.toMillis?.() || a.collectedAt?.toMillis?.() || 0))
      .slice(0, 30).map((p) => ({ t: String(p.title).slice(0, 90), s: p.sentiment }));
  } catch {}
  await setState("ai_examples", { at: Date.now(), list });
  return list;
}

const promptFor = (posts, ex = []) =>
  `${SYSTEM}${ex.length ? `\n\n[담당자가 직접 정한 판정 예시 — 이 기준을 우선 따르세요]\n${ex.map((e) => `- ${e.s}: ${e.t}`).join("\n")}` : ""}\n\n게시물 목록(JSON · targets = 글에서 찾은 현대차 관련어, kw = 걸린 이슈 키워드):\n${JSON.stringify(posts.map((p) => ({ id: p.id, channel: p.channel, source: String(p.source || "").slice(0, 30), title: p.title, text: String(p.desc || "").slice(0, 500), targets: (p.targets || []).slice(0, 6), kw: (p.kw || []).slice(0, 6) })))}`;

const ITEM_SCHEMA = {
  type: "object",
  properties: { id: { type: "string" }, sentiment: { type: "string", enum: LABELS }, reason: { type: "string" } },
  required: ["id", "sentiment", "reason"],
  additionalProperties: false,
};

// 503(구글 쪽 모델 과부하)·500 은 바로 다시 시도하지 않음 → 그 모델만 15분 쉬고 다음 차례에
//  · 우리 쪽 하루 사용 수(RPD)는 '처리된 요청'만 셈 (과부하 503 이 몫을 다 잡아먹어 18회가 금방 차고
//    실제로는 몇 번 분석 못 한 채 오후 5시까지 멈추던 문제) — 정말 한도를 넘으면 Google 이 429 로 알려 줌
export const asTimeout = (e) => {
  if (e?.name !== "TimeoutError" && e?.name !== "AbortError") return e;
  const t = new Error("Gemini 응답 시간 초과"); t.retry = true; t.timeout = true; return t;
};
async function gemini(posts, key, model, ex, onTry = () => {}) {
  try { const r = await geminiOnce(posts, key, model, ex).catch((e) => { throw asTimeout(e); }); onTry(); return r; } catch (e) {
    if (!e.retry) onTry();
    throw e;
  }
}

// 응답 대기 한도: 구글 서버가 느릴 때 끝없이 기다리다 서버 작업 전체가 시간 초과로 끊기던 문제 (알림 받기·AI 보충)
//  · 시간 초과는 과부하(503)와 같이 다룸 (그 모델만 잠깐 쉼)
export async function geminiOnce(posts, key, model, ex, timeoutMs = 90000) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: promptFor(posts, ex) }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
          type: "ARRAY",
          items: { type: "OBJECT", properties: { id: { type: "STRING" }, sentiment: { type: "STRING", enum: LABELS }, reason: { type: "STRING" } }, required: ["id", "sentiment", "reason"] },
        },
      },
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(`Gemini ${r.status}: ${j.error?.message || ""}`.slice(0, 200));
    e.quota = r.status === 429 || /quota|exhausted/i.test(j.error?.message || "");
    e.retry = r.status === 503 || r.status === 500;
    // 하루 한도(RPD) 초과인지: 구글이 알려 주는 한도 이름에 'PerDay'가 있음 (분당 한도는 'PerMinute')
    e.daily = e.quota && /PerDay/i.test(JSON.stringify(j.error?.details || ""));
    throw e;
  }
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "[]";
  return JSON.parse(text);
}

// 서버 측 거절 대비 자동 대체 모델(fallbacks)을 지원하는 모델
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-1", "claude-fable-5-2"]);

async function claude(posts, key, model, effort, ex) {
  const client = new Anthropic({ apiKey: key });
  const params = {
    model,
    max_tokens: 8000,
    output_config: {
      effort,
      format: { type: "json_schema", schema: { type: "object", properties: { results: { type: "array", items: ITEM_SCHEMA } }, required: ["results"], additionalProperties: false } },
    },
    messages: [{ role: "user", content: promptFor(posts, ex) }],
  };
  const res = FALLBACK_MODELS.has(model)
    ? await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" })
    : await client.messages.create(params);
  if (res.stop_reason === "refusal") throw new Error("Claude 가 이 묶음 분석을 거절했습니다");
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text).results || [];
}

// posts: [{id, channel, title, desc}] → [{id, sentiment, reason, by}]
const ptDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

// Gemini 무료 몫 묶음: 모델마다 하루 요청 수 한도가 따로
function geminiPools(ai = {}) {
  const main = ai.geminiModel || "gemini-flash-latest";
  const lite = ai.geminiLiteModel || "gemini-flash-lite-latest";
  const pools = [{ model: main, used: "used", blocked: "geminiBlockedUntil", max: Math.max(1, Number(ai.geminiDailyMax) || 18) }];
  if (lite !== main && ai.geminiLite !== false) pools.push({ model: lite, used: "liteUsed", blocked: "liteBlockedUntil", max: Math.max(1, Number(ai.geminiLiteDailyMax) || 18), lite: true });
  return pools;
}
const poolOk = (st, p, reserve = 0) => !(st[p.blocked] > Date.now()) && (st.day !== ptDay() ? 0 : st[p.used] || 0) + reserve < p.max;
// 대시보드 '수집 상태'에 보일 AI 분석 결과 (성공·실패 · 오늘 사용 수) — 분석을 시도할 때만 1번 씀
async function aiStatus(st, ai, x) {
  const pools = geminiPools(ai);
  const prev = st.lastOk;
  if (x.ok) st.lastOk = { at: Date.now(), n: x.n, model: x.model };
  await db.doc("status/main").set({ ai: {
    last: { at: Date.now(), ok: x.ok, n: x.n || 0, model: x.model || "", msg: String(x.msg || "").slice(0, 160),
      // 실패가 아니라 오늘 무료 몫을 다 쓴 것 (오후 5시 초기화 뒤 못 한 글을 이어서 분석)
      ...(!x.ok && st.day === ptDay() && pools.every((p) => (st[p.used] || 0) >= p.max) ? { limit: true } : {}) },
    lastOk: st.lastOk || prev || null,
    pools: pools.map((p) => ({ model: p.model, used: st.day === ptDay() ? st[p.used] || 0 : 0, max: p.max, blockedUntil: st[p.blocked] > Date.now() ? st[p.blocked] : 0 })),
  } }, { merge: true }).catch(() => {});
}

export async function analyzePosts(posts, settings, secrets, log = [], opt = {}) {
  const ai = settings.ai || {};
  const st = await getState("ai");
  const ctx = { model: "" };
  try {
    const out = await analyzeInner(posts, settings, secrets, log, opt, st, ctx);
    await aiStatus(st, ai, { ok: true, n: out.length, model: ctx.model });
    if (out.length) await setState("ai", st);
    return out;
  } catch (e) {
    await aiStatus(st, ai, { ok: false, model: ctx.model, msg: String(e.message).replace(/^AI 분석 실패: /, "") });
    throw e;
  }
}

async function analyzeInner(posts, settings, secrets, log, { geminiOnly = false, reserve = 0 } = {}, st, ctx) {
  const ai = settings.ai || {};
  const ex = await manualExamples();
  const out = [];
  // Gemini 무료 한도: 하루 요청 수(RPD)를 직접 세서 넘지 않게
  // Google 은 미국 태평양 시간 자정(한국 오후 5시 · 서머타임엔 4시)에 초기화 → 같은 날짜 기준으로 셈 · reserve = 새 글용으로 남겨 둘 요청 수
  const today = ptDay();
  if (st.day !== today) { st.day = today; st.used = 0; st.liteUsed = 0; }
  const maxDay = Math.max(1, Number(ai.geminiDailyMax) || 18);
  const SIZE = 100; // 요청 1번에 글 100건 (하루 무료 20회 × 100 ≈ 2,000건 · 입력 약 2만 토큰이라 분당 25만 한도 안)
  for (let i = 0; i < posts.length; i += SIZE) {
    const chunk = posts.slice(i, i + SIZE);
    let res = null;
    let by = "";
    // 무료 몫: 설정 모델(기본 flash) → 다 쓰거나 막히면 한도가 따로인 가벼운 모델(flash-lite) — 하루 분석량이 약 2배
    //  (flash 몫 18회가 오전에 바닥나 오후 5시까지 분석이 멈추던 문제)
    for (const pool of geminiPools(ai)) {
      if (res || !secrets.geminiKey || !poolOk(st, pool, reserve)) continue;
      try {
        st.lastAt = Date.now();
        res = await gemini(chunk, secrets.geminiKey, pool.model, ex, () => { st[pool.used] = (st[pool.used] || 0) + 1; });
        by = "gemini"; ctx.model = pool.model;
        if (pool.lite) log.push("AI 분석: 기본 모델 몫이 없어 가벼운 모델로");
      } catch (e) {
        log.push(e.message);
        st.lastErr = { at: Date.now(), msg: `${pool.model}: ${String(e.message).slice(0, 280)}` };
        // 한도 초과면 30분 · 과부하(503)면 15분 그 모델만 쉼 (5분마다 다시 시도하며 무료 몫을 다 써 버리던 문제)
        //  하루 한도면 그 모델 오늘 몫을 다 쓴 것으로 표시 → 오후 5시(한국) 초기화까지 다시 안 두드림
        //  (알림 AI·자가 점검도 같은 무료 키를 써서 우리 셈(16/18)보다 구글 쪽이 먼저 차는 일이 있음)
        if (e.daily) st[pool.used] = pool.max;
        else if (e.quota) st[pool.blocked] = Date.now() + 30 * 60e3;
        else if (e.retry) st[pool.blocked] = Date.now() + 15 * 60e3;
      }
      await setState("ai", st);
    }
    // Claude 로 이어서는 설정에서 켠 경우에만 (기본: 사용 안 함)
    if (!res && secrets.claudeKey && !geminiOnly && settings.ai?.claudeFallback === true) {
      try {
        res = await claude(chunk, secrets.claudeKey, ai.claudeModel || "claude-opus-5-5", ai.claudeEffort || "low", ex);
        by = "claude"; ctx.model = ai.claudeModel || "claude-opus-5-5";
      } catch (e) {
        log.push(`Claude: ${e.message}`);
      }
    }
    if (!res) {
      // 앞 묶음은 분석됐으면 그 결과는 살리고 멈춤 (나머지는 다음에 다시)
      if (out.length) { log.push(`AI 분석 일부만 (${out.length}건) · 나머지는 다음에`); break; }
      // 키가 없는 것과, 무료 한도를 넘어 잠시 쉬는 중인 것을 구분해서 알림
      const capped = secrets.geminiKey && geminiPools(ai).every((p) => (st[p.used] || 0) + reserve >= p.max);
      const paused = secrets.geminiKey && !geminiPools(ai).some((p) => poolOk(st, p, reserve));
      const why = log.slice(-2).join(" / ")
        || (capped ? `오늘 Gemini 무료 사용 몫(기본·가벼운 모델 각 ${maxDay}회)을 다 써서 오후 5시(한국) 넘어 다시` : paused ? `Gemini 무료 한도 초과로 ${new Date(st.geminiBlockedUntil).toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit" })}까지 잠시 쉬는 중 (키는 그대로 있음)` : settings.ai?.claudeFallback === true ? "Gemini·Claude API 키를 설정에서 넣어 주세요" : "Gemini API 키를 설정에서 넣어 주세요 (Claude 이어 쓰기는 꺼져 있음)");
      const e = new Error(`AI 분석 실패: ${why}`); e.paused = !!paused; throw e;
    }
    const ids = new Set(chunk.map((p) => p.id));
    for (const r of res) if (ids.has(r.id) && LABELS.includes(r.sentiment)) out.push(jackpotFix({ ...r, reason: String(r.reason || "").slice(0, 80), by }, chunk.find((p) => p.id === r.id)));
  }
  return out;
}

// 새 글 자동 AI 성향 분석 — 이슈 글만 (가비지 제외) · Gemini 무료 한도로만 (한도가 차면 규칙 성향으로 두고 나중에 aiBackfill 이 다시)
const ALL_CH = ["news", "cafe", "blog", "youtube", "instagram", "bobae", "clien", "ppomppu"];
const chansOf = (settings) => new Set(settings.ai?.autoChannels?.length ? settings.ai.autoChannels : ALL_CH);
export async function autoAnalyze(created, settings, secrets, log) {
  const chans = chansOf(settings);
  const targets = created.filter((p) => chans.has(p.channel) && p.sentimentBy === "rule" && (p.isIssue || p.must) && !p.manualGarbage).slice(0, 100);
  const useClaude = settings.ai?.claudeFallback === true && !!secrets.claudeKey;
  // 무료 한도가 하루 20회뿐이라 5분마다 몇 건씩 보내면 금방 바닥남 → 80건 넘게 모였을 때만 바로, 나머지는 aiBackfill 이 모아서 100건씩
  if (targets.length < 80 || (!secrets.geminiKey && !useClaude)) return;
  let res;
  try {
    res = await analyzePosts(targets, settings, secrets, [], { geminiOnly: !useClaude });
  } catch (e) {
    if (e.paused) return; // Gemini 무료 한도로 잠시 쉬는 중 → 경고 없이 다음에 다시
    log.push(`자동 AI 분석 건너뜀: ${String(e.message).slice(0, 120)}`);
    return;
  }
  const { applySentiment } = await import("./sentimentApply.js");
  // 게시물 · 통계 · 실시간 피드를 함께 (created 객체도 함께 바뀌어 알림에 새 성향이 쓰임)
  await applySentiment(res, new Map(targets.map((p) => [p.id, p])));
  log.push(`자동 AI 성향 분석: ${res.length}건`);
}

// 지난 글 AI 성향 다시 판정 (최근 31일 이슈 글 중 아직 규칙 성향인 것 · 최신 글부터)
// 하루 Gemini 몫 중 새 글용(reserve)은 남겨 두고 나머지로 조금씩
export async function aiBackfill(settings, secrets) {
  if (!secrets.geminiKey || settings.ai?.backfill === false) return null;
  // 오늘 무료 몫을 다 썼거나 쉬는 중이면 글을 읽지도 않음 (Firestore 읽기 아끼기)
  const st = await getState("ai");
  const maxDay = Math.max(1, Number(settings.ai?.geminiDailyMax) || 18);
  const reserve = Number(settings.ai?.geminiReserve ?? 2);
  if (!geminiPools(settings.ai).some((p) => poolOk(st, p, reserve))) return { paused: true };
  const since = new Date(Date.now() - 31 * 86400e3);
  const chans = [...chansOf(settings)];
  if (!chans.length) return null;
  // 고른 채널만 DB 에서 바로 걸러 읽음 (블로그처럼 뺀 채널 글이 자리를 차지하지 않게) · 요청 1번 몫(100건)만
  const qs = await db.collection("posts").where("sentimentBy", "==", "rule").where("isIssue", "==", true).where("channel", "in", chans).where("collectedAt", ">=", since)
    .orderBy("collectedAt", "desc").limit(100).select("channel", "source", "title", "desc", "targets", "kw", "sentiment", "sentimentBy", "isIssue", "must", "manualGarbage", "collectedAt").get();
  const posts = qs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.manualGarbage);
  if (!posts.length) return { left: 0 };
  // 요청 1번에 100건 → 80건 안 되게 모였으면 3시간 넘게 안 보냈을 때만 (하루 20회 무료 몫 아끼기)
  if (posts.length < 80 && Date.now() - (st.lastAt || 0) < 3 * 3600e3) return { wait: posts.length };
  const log = [];
  let res;
  try { res = await analyzePosts(posts, settings, secrets, log, { geminiOnly: true, reserve }); }
  catch (e) { return { err: String(e.message).slice(0, 120), paused: !!e.paused }; }
  const { applySentiment } = await import("./sentimentApply.js");
  const n = await applySentiment(res, new Map(posts.map((p) => [p.id, p])));
  return { done: res.length, changed: n, log: log.slice(-2) };
}

// 카톡 알림 직전 성향 확인 (동호회·자동차 커뮤니티) — Gemini 무료 키만 · 가벼운 모델(알림 AI와 같은 것) · 하루 150회까지
// 반환: [{id, sentiment, reason, by}] 또는 null(못 씀 → 규칙 성향 그대로)
export async function alertSentiment(posts, settings, secrets, log = []) {
  if (!posts.length || !secrets.geminiKey) return null;
  const st = await getState("ai_alert_sent");
  if (st.day !== ptDay()) { st.day = ptDay(); st.used = 0; }
  if (st.blockedUntil > Date.now() || (st.used || 0) >= (Number(settings.ai?.alertSentDailyMax) || 150)) return null;
  st.used = (st.used || 0) + 1; st.lastAt = Date.now();
  try {
    // 구글 서버 붐빔(503·500)은 잠깐이라: 4초 뒤 같은 모델로 한 번 더 → 그래도 붐비면 다른 모델(flash)로
    const model = settings.ai?.alertModel || "gemini-flash-lite-latest";
    const ex = await manualExamples();
    // 알림 직전이라 한 번에 20초까지만 기다림 · 시간 초과면 같은 모델 다시 말고 바로 다른 모델로
    const once = (m) => geminiOnce(posts.slice(0, 30), secrets.geminiKey, m, ex, 20000).catch((e) => { throw asTimeout(e); });
    const res = await once(model).catch(async (e) => {
      if (!e.retry) throw e;
      if (e.timeout) { log.push("알림 성향 AI: 응답 시간 초과 → 다른 모델로"); return once(settings.ai?.geminiModel || "gemini-flash-latest"); }
      await new Promise((r) => setTimeout(r, 4000));
      return once(model).catch((e2) => { if (!e2.retry) throw e2; log.push(`알림 성향 AI: 모델 붐빔(${String(e2.message).slice(7, 10)}) → 다른 모델로`); return once(settings.ai?.geminiModel || "gemini-flash-latest"); });
    });
    st.lastErr = null;
    await setState("ai_alert_sent", st);
    const ids = new Set(posts.map((p) => p.id));
    return res.filter((r) => ids.has(r.id) && LABELS.includes(r.sentiment)).map((r) => jackpotFix({ ...r, reason: String(r.reason || "").slice(0, 80), by: "gemini" }, posts.find((p) => p.id === r.id)));
  } catch (e) {
    st.lastErr = { at: Date.now(), msg: String(e.message).slice(0, 200) };
    if (e.quota) st.blockedUntil = Date.now() + 30 * 60e3;
    await setState("ai_alert_sent", st);
    log.push(`알림 성향 AI 건너뜀(규칙 성향으로): ${String(e.message).slice(0, 100)}`);
    return null;
  }
}
