// 사고 알림(화재·돌진·급발진) 보내기 전 AI 확인: 진짜 차량 사고 기사인지 · 기사 대표 사진으로 차종 추정
// - 성향 분석과 하루 무료 몫이 섞이지 않게 별도 모델(기본 flash-lite) · 별도 횟수(state ai_alert)
// - AI가 안 되면(키 없음·한도·오류·시간 초과) 지금처럼 규칙만으로 보냄 (진짜 사고 알림을 놓치지 않게)
import { getState, setState } from "./db.js";
import { asModel } from "./classify.js";

const ptDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const KIND_KO = { fire: "차량 화재", crash: "돌진·역주행 사고", sudden: "급발진 주장 사고", stall: "주행 중 시동꺼짐(동력 상실)" };
const LINEUP = "그랜저, 쏘나타, 아반떼, 싼타페, 팰리세이드, 투싼, 코나, 코나 EV, 베뉴, 캐스퍼, 캐스퍼 EV, 스타리아, 스타리아 EV, 스타렉스, 포터, 포터 EV, 마이티, 카운티, 쏠라티, 넥쏘, 아이오닉5, 아이오닉6, 아이오닉9, G70, G80, G90, GV60, GV70, GV80, GV90";

const PROMPT = (items) => `당신은 현대자동차 온라인 이슈 모니터링 담당자입니다. 아래 기사들은 키워드 규칙으로 고른 '사고 알림' 후보입니다. 각 글에 대해 다음 항목을 따로따로 판단하세요.
주의: desc(설명)는 검색 결과 요약이라 다른 기사의 문장이 섞여 있을 수 있습니다. 사건 판단은 반드시 title(제목)이 말하는 사건 기준으로 하세요.

- vehicle: 제목의 사건이 '자동차(승용차·SUV·트럭·버스·택시 등) 자체에 불이 남', '차가 돌진·역주행·충돌함', '급발진 주장 사고', '주행 중 시동꺼짐·동력 상실(로 인한 사고 포함)' 중 하나인가. 시동 꺼짐 '기능'(ISG·오토스탑) 소개, 방전·겨울철 시동 팁은 false. 차 안 물건(부탄가스·라이터·보조배터리)이 터져 차에 불이 난 것도 true.
  false 예: 건물·주택·식당·공장 가스폭발이나 화재, 산불·폭풍 같은 재해, 버스 운행·민원·정책, 캠페인·교육·보험·통계·주가, 영화·게임, 지명·이름이 차종과 같을 뿐인 글(미국 '○○ 카운티').
- foreign: 사건이 한국이 아닌 해외(중국·일본·미국 등)에서 났는가.
- hyundai: 사고 차량이 현대차·제네시스라고 글이나 사진에서 분명히 확인되는가. 차종이 안 나오면 false.
- reason: 판단 이유 30자 이내 한국어.
- model: 사고 차량의 차종. 글에 적혀 있거나 [사진 id=…] 사진에서 휠·전조등·후미등·그릴·차체 실루엣으로 알아볼 수 있으면 다음 중 하나로: ${LINEUP}. 현대·제네시스가 아니면 "타사", 모르면 "".
- conf: model 확신 정도 0~1 (사진이 흐리거나 다 탔거나, 자료사진·소방차만 보이면 낮게).

글 목록(JSON):
${JSON.stringify(items)}`;

// 기사 원문의 대표 사진(og:image) — 평범한 요청만 (브라우저 흉내 없음) · 실패하면 사진 없이
async function ogImage(url) {
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(6000) });
    if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) return null;
    const html = (await r.text()).slice(0, 400000);
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (!m) return null;
    const src = new URL(m[1].replace(/&amp;/g, "&"), r.url).href;
    const im = await fetch(src, { redirect: "follow", signal: AbortSignal.timeout(6000) });
    const type = (im.headers.get("content-type") || "").split(";")[0].trim();
    if (!im.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null;
    const buf = Buffer.from(await im.arrayBuffer());
    if (buf.length < 3000 || buf.length > 2.5e6) return null;
    return { mime_type: type, data: buf.toString("base64") };
  } catch { return null; }
}

// posts: 사고 알림 후보 · kindOf(p) → fire|crash|sudden · 반환: Map(id → { real, reason, model, conf }) 또는 null(AI 못 씀 → 규칙대로)
// real(보냄) = 제목 기준 차량 사고 && (국내 || 현대차·제네시스 확인)
export async function alertCheck(posts, kindOf, settings, secrets, log = []) {
  const ai = settings.ai || {};
  if (!posts.length || !secrets.geminiKey || settings.alert?.aiGate === false) return null;
  const st = await getState("ai_alert");
  if (st.day !== ptDay()) { st.day = ptDay(); st.used = 0; }
  const maxDay = Number(ai.alertDailyMax) || 200;
  if (st.blockedUntil > Date.now() || (st.used || 0) >= maxDay) return null;
  const list = posts.slice(0, 10);
  const imgs = await Promise.all(list.map((p) => (p.url && /^https?:/.test(p.url) ? ogImage(p.url) : null)));
  const items = list.map((p) => ({ id: p.id, kind: KIND_KO[kindOf(p)] || "사고", channel: p.channel, source: String(p.source || "").slice(0, 30), title: String(p.title || "").slice(0, 160), desc: String(p.desc || "").slice(0, 400), photo: !!imgs[list.indexOf(p)] }));
  const parts = [{ text: PROMPT(items) }];
  list.forEach((p, i) => { if (imgs[i]) parts.push({ text: `[사진 id=${p.id}]` }, { inline_data: imgs[i] }); });
  const model = ai.alertModel || "gemini-flash-lite-latest";
  st.used = (st.used || 0) + 1;
  st.lastAt = Date.now();
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(secrets.geminiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(40000),
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, vehicle: { type: "BOOLEAN" }, foreign: { type: "BOOLEAN" }, hyundai: { type: "BOOLEAN" }, reason: { type: "STRING" }, model: { type: "STRING" }, conf: { type: "NUMBER" } }, required: ["id", "vehicle", "foreign", "hyundai", "reason"] } },
        },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(`알림 AI ${r.status}: ${j.error?.message || ""}`.slice(0, 160));
      if (r.status === 429 || /quota|exhausted/i.test(j.error?.message || "")) st.blockedUntil = Date.now() + 30 * 60e3;
      throw e;
    }
    const arr = JSON.parse(j.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "[]");
    const out = new Map();
    for (const x of arr) if (list.some((p) => p.id === x.id)) out.set(x.id, { real: x.vehicle !== false && !(x.foreign === true && x.hyundai !== true && !photoModel({ model: x.model, conf: x.conf })), vehicle: x.vehicle, foreign: x.foreign, hyundai: x.hyundai, reason: String(x.reason || "").slice(0, 60), model: String(x.model || "").trim(), conf: Number(x.conf) || 0, photo: !!imgs[list.findIndex((p) => p.id === x.id)] });
    st.lastErr = null;
    await setState("ai_alert", st);
    return out;
  } catch (e) {
    st.lastErr = { at: Date.now(), msg: String(e.message).slice(0, 200) };
    await setState("ai_alert", st);
    log.push(`알림 AI 확인 건너뜀(규칙대로 발송): ${String(e.message).slice(0, 100)}`);
    return null;
  }
}

// AI가 고른 차종 → 표시용 차종 (사진·글 추정 · 확신 0.7 이상 · 라인업에 있는 이름만)
export function photoModel(r) {
  if (!r || !r.model || r.model === "타사" || r.conf < 0.7) return null;
  const m = asModel(r.model);
  return m ? m.replace(/\s*EV$/, " EV") : null;
}
