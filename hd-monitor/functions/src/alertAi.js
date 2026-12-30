// 사고 알림(화재·돌진·급발진) 보내기 전 AI 확인: 진짜 차량 사고 기사인지 · 기사 대표 사진으로 차종 추정
// - 성향 분석과 하루 무료 몫이 섞이지 않게 별도 모델(기본 flash-lite) · 별도 횟수(state ai_alert)
// - AI가 안 되면(키 없음·한도·오류·시간 초과) 지금처럼 규칙만으로 보냄 (진짜 사고 알림을 놓치지 않게)
import { readFileSync, existsSync } from "node:fs";
import { getState, setState } from "./db.js";
import { asModel } from "./classify.js";
import { BODY, LINEUP, bookText } from "./carBook.js";
import { revealedNow } from "./leak.js";

const ptDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const KIND_KO = { fire: "차량 화재", crash: "돌진 사고", wrong: "역주행 사고", sudden: "급발진 주장 사고", stall: "주행 중 시동꺼짐(동력 상실)" };

const PROMPT = (items, photo) => `당신은 현대자동차 온라인 이슈 모니터링 담당자입니다. 아래 기사들은 키워드 규칙으로 고른 '사고 알림' 후보입니다. 각 글에 대해 다음 항목을 따로따로 판단하세요.
주의: desc(설명)는 검색 결과 요약이라 다른 기사의 문장이 섞여 있을 수 있습니다. 사건 판단은 반드시 title(제목)이 말하는 사건 기준으로 하세요.
예외 — 사건사고 모음 기사: 제목에 여러 사건이 나열되어 있거나(예: '[오늘(12일)의 사건·사고] 부천서 대형트럭에 치여 80대 사망.. 공주 국도 역주행 차량…'), body에 서로 다른 사건 여러 개(예: '++++'로 나뉜 부천 보행자 사고 · 제주 차량 화재 · 부산 선박 화재)가 한 꼭지로 실려 있고, 제목은 그중 한 사건인데 kind(예: "차량 화재")에 맞는 사건이 body에 따로 있으면 multi=true로 하고, vehicle·foreign·hyundai·body·model·cands·car·cause·claim·harm을 모두 'kind에 맞는 그 사건' 기준으로만 채우세요 (제목 사건의 차량·사망을 섞지 마세요). 사진은 다른 사건 사진일 수 있으니 이때 model·cands는 글에 적힌 차종으로만. body가 있으면 기사 원문 본문이니 차종·연식·인명 피해·원인은 body를 가장 믿으세요.

- vehicle: 제목의 사건이 '자동차(승용차·SUV·트럭·버스·택시 등) 자체에 불이 남', '차가 돌진·역주행·충돌함', '급발진 주장 사고', '주행 중 시동꺼짐·동력 상실(로 인한 사고 포함)' 중 하나인가. 시동 꺼짐 '기능'(ISG·오토스탑) 소개, 방전·겨울철 시동 팁은 false. 차 안 물건(부탄가스·라이터·보조배터리)이 터져 차에 불이 난 것도 true.
  false 예: 건물·주택·식당·공장 가스폭발이나 화재, 산불·폭풍 같은 재해, 낙뢰·폭우·강풍 '피해 속출' 같은 날씨·재해 종합 기사(창고·건물 화재로 차 한 대가 같이 탔다는 줄이 섞여 있어도 false), 버스 운행·민원·정책, 캠페인·교육·보험·통계·주가, 영화·게임, 지명·이름이 차종과 같을 뿐인 글(미국 '○○ 카운티').
- foreign: 사건이 한국이 아닌 해외(중국·일본·미국 등)에서 났는가.
- hyundai: 사고 차량이 현대차·제네시스라고 글이나 사진에서 분명히 확인되는가. 글에도 사진에도 근거가 없으면 false. 사진에서 휠 가운데 캡·그릴·트렁크의 현대 H 로고(기울어진 타원 속 H)나 제네시스 날개 로고가 보이면 현대·제네시스로 확인된 것입니다 (뒤집힌 차는 휠 캡을 잘 보세요).
- reason: 판단 이유 30자 이내 한국어.
- body: 사진(없으면 글)에서 본 사고 차량 차체 형태: "세단", "SUV", "해치백", "MPV", "트럭", "버스", "불명" 중 하나.
- evidence: model을 그렇게 본 근거로, 이 사진에서 실제로 눈에 보이는 그 차종만의 구체적 특징만 짧게 나열. 일반적인 말(휠 디자인·그릴 모양·충전구 위치처럼 어느 차에나 있는 것)은 근거가 아닙니다. 안 보이면 [].
- 차체에 차명 글자(레터링 · 예: 측면·도어 아래·후면의 "NEXO", "IONIQ 5", "PALISADE")가 사진에서 읽히면 가장 확실한 근거입니다. 뒤집히거나 기울어진 차도 글자를 찾아보고, 읽히면 evidence 맨 앞에 "측면 NEXO 레터링"처럼 적으세요. 휠 캡의 현대 로고도 evidence에 "휠 캡 현대 로고"로 적으세요.
- model: 사고 차량의 차종. 글에 차종이 적혀 있거나, 차명 레터링이 읽히거나, [사진 id=…] 사진에서 그 차종만의 결정적 특징이 2가지 이상 분명히 보일 때만 다음 중 하나로: ${LINEUP}. 차체 형태·크기·색만 비슷한 정도면 "". 현대·제네시스가 아니면 "타사".
  · 추측하지 마세요. 틀린 차종을 말하는 것보다 ""가 훨씬 낫습니다. 전기차 기사라고 해서 특정 전기차로 짐작하지 마세요. 확신이 없으면 model은 "", conf는 0.
- cands: [사진 id=…] 사진 속 사고 차량이 될 수 있는 현대·제네시스 차종 후보를 위 목록 이름으로 최대 3개 (확신 없어도 됨 · 비슷해 보이는 순). 사진이 없거나 차가 안 보이거나 분명히 타사면 []. 불에 다 탄 차도 도장·유리·플라스틱만 없어질 뿐 차체 뼈대·실루엣·펜더의 램프 자리(예: 제네시스 두 줄 사이드 리피터 홈)·휠 모양은 남습니다. 그런 특징이 분명히 보이면 탔다는 이유만으로 판단을 포기하지 마세요.
- car: 이 기사(body 우선, 없으면 title·desc)에 글자로 적힌 사고 차량 표기를 그대로 30자 이내로 (연식·제조사·차종·톤수 포함, 예: "2001년식 현대 카고 4.5톤 화물차", "아이오닉5", "1톤 포터", "마을버스"). 차종 이름이 없으면 차 종류라도 (예: "마을버스", "SUV", "1톤 트럭", "택시"). 기사에 안 적혀 있으면 "" — 사진·추측으로 채우지 마세요.
- cause: title·body 전문을 끝까지 다 읽고(desc는 다른 기사 문장이 섞일 수 있어 body가 없을 때만), 이 기사에 적힌 이 차량 사고의 원인·경위를 15자 이내 요약으로. 되도록 비우지 말고 기사에 적힌 만큼 요약하세요.
  · kind가 "화재"면 '불이 난 원인'을 먼저: 충돌·추돌·전복 뒤 불이 났으면 "충돌 후 화재"(음주 운전 충돌이면 "음주 충돌 후 화재"), 그 밖에 "배터리 열폭주 추정", "엔진룸 발화", "충전 중 화재", "방화", "운행 중 과열" 등. 충돌 경위(중앙선 침범 등)보다 불이 난 원인이 먼저입니다.
  · 공식 원인이 '조사 중'이어도 불·사고가 시작된 곳이나 처음 본 상황이 적혀 있으면 그것을 요약 (예: "왼쪽 앞바퀴에서 연기와 불꽃이 발생한 것을 발견" → "앞바퀴 연기·불꽃 발생", "엔진룸에서 연기가 나" → "엔진룸 연기 발생", "가속페달을 밟았다고 진술" → "가속페달 밟음 진술"). 그런 내용도 전혀 없을 때만 "".
  · 그 밖의 예: "페달 오조작 추정", "졸음운전", "운전자 건강 이상". "음주·약물 상태는 아니었다"처럼 아니라고 한 것은 원인이 아닙니다.
  · 기사에 실제로 적힌 말로만 요약하세요. 라이터·부탄가스·보조배터리·음주처럼 기사에 없는 물건·행위를 넣지 말고, 다른 기사·일반 상식으로 짐작하지 마세요. 한 기사에 여러 사건(예: 건물 화재와 별개의 교통사고)이 묶여 있으면 차량 사고의 원인만, 서로 다른 사건을 이어 붙이지 마세요.
- multi: 위 '사건사고 모음 기사' 예외에 해당하는가 (제목·본문에 여러 사건이 있고 kind 사건이 그중 하나면 true · 한 사건만 다루면 false).
  모음 기사인데 body가 없어 kind 사건 내용을 제목 한 조각밖에 모르면: cause는 "" (제목의 다른 사건 낱말 — 다른 조각의 '전복'·'교통사고' 등 — 을 섞어 "충돌 후 화재"로 짓지 말 것), brief는 그 조각에 적힌 만큼만.
- brief: 담당자가 다른 사람에게 전달할 때 쓰는 이 사건 한 문장 (70자 이내): '날짜 시각 장소에(서) {차량}이 사건한' 꼴로, 끝은 반드시 '~한'으로 (예: "돌진한", "불이 난", "역주행하다 버스와 충돌한"). 차 이름 자리에는 반드시 글자 그대로 '{차량}'이라고 쓰세요(차종·차 종류는 쓰지 말 것). 날짜는 기사 쓴 날이 아니라 사건이 난 날을 'N일'로 ('어제(20)'·'오늘(21일)'·'20일 밤'처럼 적혀 있으면 '20일'·'21일' · 날짜가 안 적혀 있으면 날짜는 빼세요), 시각은 '오전 11시 15분쯤'·'오후 9시 반쯤'처럼 body(없으면 title·desc)에 적힌 그대로, 장소는 시·군·구부터 읍·면·동·건물·시설까지 기사에 적힌 만큼 빠짐없이 (예: "제주 서귀포시 안덕면 동광리 한 음식점에", "경기 의왕시 고천동에 있는 1층짜리 자동차 전시장에서"). 기사에 없는 날짜·시각·장소는 지어내지 말고 그 부분만 빼세요. multi면 kind 사건 기준. 예: "21일 오전 11시 15분쯤 제주 서귀포시 안덕면 동광리 한 음식점에 {차량}이 돌진한".
- briefs: 이 기사에 kind와 같은 종류의 사건(예: 차량 화재)이 장소·차량이 서로 다른 별개 사건으로 2건 이상 적혀 있으면, 사건마다 brief와 같은 꼴의 한 문장을 배열로 (기사에 나온 순서 · 최대 5건). 단 briefs에서는 사건마다 차가 다를 수 있으니 '{차량}' 대신 그 사건에 적힌 차 표기를 그대로 (예: "승용차", "1톤 트럭", "쏘나타 택시" · 안 적혀 있으면 "차량"). 속보 제목 여러 줄·요약 줄처럼 같은 사건을 다르게 쓴 문장들은 한 건으로 합쳐 그 사건 brief 하나로 (예: '강변북로 일산 방향 차량 화재'와 '반포대교 북단 인근 차량 화재'가 같은 도로·같은 시각의 한 사건이면 한 건). 별개 사건인지 확실하지 않으면 한 건으로 보고 []. 한 건뿐이면 [].
- event: multi가 true일 때 kind에 맞는 그 사건을 다른 기사 제목처럼 한 줄로 (장소·차량·상황, 40자 이내 · 예: "제주시 조천읍 달리던 SUV 화재 전소"). multi가 false면 "".
- claim: 운전자·가족 등이 '급발진'을 주장하는가 (기사 전문 기준 · 기자가 가능성만 언급하거나 급발진이 아니라고 확인됐으면 false).
- harm: 이 기사 기준 인명 피해. "사망"(숨지거나 사망자 발생), "부상"(다쳤지만 사망 없음), "없음"(인명 피해 없다고 적힘), "불명"(안 나옴) 중 하나.
- conf: model 확신 정도 0~1 (사진이 흐리거나 가려졌거나, 자료사진·소방차만 보이면 0.5 이하 · 다 탄 차라도 결정적 특징이 2가지 이상 분명하면 낮추지 않음). 불에 다 탄 차도 도장·유리·플라스틱만 없어질 뿐 차체 뼈대·실루엣·펜더의 램프 자리(예: 제네시스 두 줄 사이드 리피터 홈)·휠 모양은 남습니다. 그런 특징이 분명히 보이면 탔다는 이유만으로 판단을 포기하지 마세요.

${photo ? `[차종 도감] 사진으로 차종을 볼 때 아래 특징과 실제로 맞춰 보세요. 도감 특징이 사진에서 2가지 이상 확인될 때만 그 차종입니다.\n${bookText()}\n\n` : ""}글 목록(JSON):
${JSON.stringify(items)}`;

// 기사 본문 글자: 문장('…다.')만 모아 앞에서부터 (메뉴·광고·다른 기사 제목은 대개 '다.'로 안 끝나 빠짐)
export function bodyText(html) {
  // <form> 은 통째로 지우지 않음: ASP.NET 신문(View.aspx · 한국안전뉴스 등)은 화면 전체가 <form> 안이라 본문까지 지워져 AI가 제목만 보던 문제
  const b = String(html).replace(/<(script|style|noscript|svg|header|footer|nav|aside|button|select|textarea)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h\d|td)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    // 따옴표·가운뎃점 같은 이름 붙은 글자와 번호 글자도 제 글자로 (전달용 글에 '&ldquo;'가 그대로 나오던 문제)
    .replace(/&(ldquo|rdquo|lsquo|rsquo|middot|hellip|ndash|mdash|bull|lsaquo|rsaquo|laquo|raquo);/g, (_, n) => ({ ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", middot: "·", hellip: "…", ndash: "–", mdash: "—", bull: "·", lsaquo: "‹", rsaquo: "›", laquo: "«", raquo: "»" })[n])
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(+d); } catch { return " "; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return " "; } })
    .replace(/&[a-z]{2,8};/gi, " ");
  const out = [];
  for (const line of b.split(/\n+/)) for (const sct of line.split(/(?<=다\.)\s+/)) {
    const t = sct.replace(/\s+/g, " ").trim();
    if (t.length >= 15 && t.length <= 400 && /[가-힣]/.test(t) && /다\.$/.test(t) && !out.includes(t)) out.push(t);
  }
  return out.join(" ").slice(0, 6000);
}
// 기사 원문: 대표 사진(og:image) + 본문 — 평범한 요청 한 번 (브라우저 흉내 없음) · 실패하면 없이
export async function fetchArticle(url) {
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(7000) });
    if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) return { img: null, text: "" };
    const html = (await r.text()).slice(0, 600000);
    return { img: await imgFrom(html, r.url), text: bodyText(html) };
  } catch { return { img: null, text: "" }; }
}
// 사진을 못 받은 이유 (주소별 · 사고 알림 차종 판별 기록용)
export const imgFail = new Map();
const failNote = (k, why) => { if (k) { imgFail.set(k, why); if (imgFail.size > 200) imgFail.delete(imgFail.keys().next().value); } return null; };
export async function ogImage(url) {
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(6000) });
    if (!r.ok || !/html/i.test(r.headers.get("content-type") || "")) return failNote(url, `기사 페이지 ${r.status} ${r.headers.get("content-type") || ""}`.slice(0, 60));
    const v = await imgFrom((await r.text()).slice(0, 400000), r.url);
    if (!v) failNote(url, imgFail.get("_last") || "대표 사진 없음");
    return v;
  } catch (e) { return failNote(url, `기사 페이지 오류 ${String(e.message).slice(0, 40)}`); }
}
async function imgFrom(html, base) {
  try {
    const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    if (!m) return failNote("_last", "og:image 없음");
    return await fetchImg(new URL(m[1].replace(/&#x3[dD];|&#61;/g, "=").replace(/&amp;|&#x26;|&#38;/g, "&"), base).href);
  } catch { return null; }
}
// 사진 한 장 받기 (평범한 요청 · 실패하면 null)
export async function fetchImg(src) {
  try {
    const im = await fetch(src, { redirect: "follow", signal: AbortSignal.timeout(6000) });
    const type = (im.headers.get("content-type") || "").split(";")[0].trim();
    if (!im.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return failNote("_last", `사진 ${im.status} ${type}`.slice(0, 60));
    const buf = Buffer.from(await im.arrayBuffer());
    if (buf.length < 3000 || buf.length > 2.5e6) return failNote("_last", `사진 크기 ${buf.length}`);
    return { mime_type: type, data: buf.toString("base64") };
  } catch (e) { return failNote("_last", `사진 오류 ${String(e.message).slice(0, 40)}`); }
}


// Gemini 호출: 무료 키 먼저 → 무료 한도 초과(429)면 결제 연결된 유료 키로 한 번 더 (하루 상한 50회 · 상태 ai_paid)
// skipFree: 무료 한도가 막힌 걸 이미 알 때 바로 유료로
const kstDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });
const isQuota = (r, j) => r.status === 429 || /quota|exhausted/i.test(j?.error?.message || "");
async function gfetch(model, body, secrets, settings, timeout = 75000, skipFree = false) {
  const call = async (key) => {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(timeout), body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  };
  let res = null;
  if (!skipFree && secrets.geminiKey) { res = await call(secrets.geminiKey); if (res.ok || !isQuota(res, res.j)) return { ...res, paid: false }; }
  if (!secrets.geminiPaidKey) return res ? { ...res, paid: false, freeQuota: true } : { ok: false, status: 429, j: { error: { message: "무료 한도 막힘" } }, paid: false, freeQuota: true };
  const ps = await getState("ai_paid");
  if (ps.day !== kstDay()) { ps.day = kstDay(); ps.used = 0; }
  if ((ps.used || 0) >= (Number(settings.ai?.paidDailyMax) || 50)) return { ok: false, status: 429, j: { error: { message: "유료 하루 상한" } }, paid: false, freeQuota: true };
  ps.used = (ps.used || 0) + 1; ps.lastAt = Date.now();
  await setState("ai_paid", ps);
  return { ...(await call(secrets.geminiPaidKey)), paid: true, freeQuota: true };
}

// posts: 사고 알림 후보 · kindOf(p) → fire|crash|sudden · 반환: Map(id → { real, reason, model, conf }) 또는 null(AI 못 씀 → 규칙대로)
// real(보냄) = 제목 기준 차량 사고 && (국내 || 현대차·제네시스 확인)
export async function alertCheck(posts, kindOf, settings, secrets, log = []) {
  const ai = settings.ai || {};
  if (!posts.length || !(secrets.geminiKey || secrets.geminiPaidKey) || settings.alert?.aiGate === false) return null;
  const st = await getState("ai_alert");
  if (st.day !== ptDay()) { st.day = ptDay(); st.used = 0; }
  const maxDay = Number(ai.alertDailyMax) || 200;
  const freeBlocked = st.blockedUntil > Date.now();
  if ((freeBlocked && !secrets.geminiPaidKey) || (st.used || 0) >= maxDay) return null;
  const list = posts.slice(0, 10);
  const imgs = await Promise.all(list.map((p) => (p._img !== undefined ? p._img : p.url && /^https?:/.test(p.url) ? ogImage(p.url) : null)));
  // 본문을 읽었으면 본문까지 (차종·원인·인명 피해를 본문으로 판단)
  const items = list.map((p) => ({ id: p.id, kind: KIND_KO[kindOf(p)] || "사고", channel: p.channel, source: String(p.source || "").slice(0, 30), title: String(p.title || "").slice(0, 160), desc: String(p.desc || "").slice(0, 400), ...(p._body ? { body: String(p._body).slice(0, 6000) } : {}), photo: !!imgs[list.indexOf(p)] }));
  const parts = [{ text: PROMPT(items, imgs.some(Boolean)) }];
  list.forEach((p, i) => { if (imgs[i]) parts.push({ text: `[사진 id=${p.id}]` }, { inline_data: imgs[i] }); });
  const model = ai.alertModel || "gemini-flash-lite-latest";
  st.used = (st.used || 0) + 1;
  st.lastAt = Date.now();
  try {
    const r = await gfetch(model, {
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, vehicle: { type: "BOOLEAN" }, foreign: { type: "BOOLEAN" }, hyundai: { type: "BOOLEAN" }, reason: { type: "STRING" }, body: { type: "STRING" }, evidence: { type: "ARRAY", items: { type: "STRING" } }, model: { type: "STRING" }, cands: { type: "ARRAY", items: { type: "STRING" } }, conf: { type: "NUMBER" }, car: { type: "STRING" }, cause: { type: "STRING" }, claim: { type: "BOOLEAN" }, multi: { type: "BOOLEAN" }, event: { type: "STRING" }, brief: { type: "STRING" }, briefs: { type: "ARRAY", items: { type: "STRING" } }, harm: { type: "STRING", enum: ["사망", "부상", "없음", "불명"] } }, required: ["id", "vehicle", "foreign", "hyundai", "reason"] } },
        },
      }, secrets, settings, 75000, freeBlocked);
    const j = r.j;
    if (r.freeQuota && !freeBlocked) st.blockedUntil = Date.now() + 30 * 60e3;
    if (r.paid) log.push("알림 AI: 무료 한도 초과 → 유료 키로 확인");
    if (!r.ok) {
      const e = new Error(`알림 AI ${r.status}: ${j.error?.message || ""}`.slice(0, 160));
      throw e;
    }
    const arr = JSON.parse(j.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "[]");
    const out = new Map();
    for (const x of arr) if (list.some((p) => p.id === x.id)) out.set(x.id, { real: x.vehicle !== false && !(x.foreign === true && x.hyundai !== true && !photoModel({ model: x.model, conf: Number(x.conf) || 0, body: String(x.body || ""), evidence: Array.isArray(x.evidence) ? x.evidence : [], text: `${list.find((p) => p.id === x.id)?.title || ""} ${list.find((p) => p.id === x.id)?.desc || ""}` })), vehicle: x.vehicle, foreign: x.foreign, hyundai: x.hyundai, reason: String(x.reason || "").slice(0, 60), model: String(x.model || "").trim(), conf: Number(x.conf) || 0, body: String(x.body || ""), evidence: Array.isArray(x.evidence) ? x.evidence.slice(0, 5).map(String) : [], text: `${list.find((p) => p.id === x.id)?.title || ""} ${list.find((p) => p.id === x.id)?.desc || ""}`, photo: !!imgs[list.findIndex((p) => p.id === x.id)], img: imgs[list.findIndex((p) => p.id === x.id)] || null, car: String(x.car || "").trim().slice(0, 30), cause: String(x.cause || "").trim().slice(0, 24), harm: ["사망", "부상", "없음"].includes(x.harm) ? x.harm : "", claim: typeof x.claim === "boolean" ? x.claim : null, multi: x.multi === true, event: String(x.event || "").trim().slice(0, 60), brief: String(x.brief || "").replace(/\s+/g, " ").trim().slice(0, 100), briefs: Array.isArray(x.briefs) ? x.briefs.map((b) => String(b || "").replace(/\s+/g, " ").trim().slice(0, 100)).filter(Boolean).slice(0, 5) : [], cands: Array.isArray(x.cands) ? x.cands.map((c) => asModel(String(c))).filter(Boolean).map((c) => c.replace(/\s*EV$/, " EV")).slice(0, 3) : [] });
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

const TEXT_BODY = [["세단", /세단|승용차(?!.*SUV)/], ["SUV", /SUV|스포츠유틸리티/i], ["트럭", /트럭|화물차|덤프|트레일러|탱크로리/], ["버스", /버스/]];
// AI가 고른 차종 → 표시용 차종 (사진 근거 2가지 이상 · 확신 0.9 이상 · 라인업에 있는 이름 · 기사·사진의 차체 형태와 맞을 때만)
export function photoModel(r, minConf = 0.9) {
  // 차명 레터링이 읽혔으면 그 하나로도 인정 (그 밖에는 사진 근거 2가지 이상)
  const letter = (r.evidence || []).some((e) => /레터링|차명 글자/.test(e));
  if (!r || !r.model || r.model === "타사" || r.conf < minConf || (r.evidence && r.evidence.length < (letter ? 1 : 2))) return null;
  const m0 = asModel(r.model);
  if (!m0) return null;
  const m = m0.replace(/\s*EV$/, " EV");
  const want = BODY[m];
  if (want && r.body && !/불명/.test(r.body) && r.body !== want && !(want === "해치백" && r.body === "SUV")) return null;
  // 기사 글이 다른 차체(예: 'SUV')라고 하면 버림 · 아이오닉5는 기사에서 SUV로도 불러 SUV 표기는 허용
  const said = TEXT_BODY.find(([, re]) => re.test(r.text || ""))?.[0];
  if (want && said && said !== want && !(want === "해치백" && said === "SUV") && !(said === "세단" && want !== "세단" && /승용차/.test(r.text || ""))) return null;
  return m;
}

// ── 2단계: 기사 사진을 공식 기준 사진(차체 여러 각도 · 트림별 휠)과 나란히 놓고 대조 ──
const REF_DIR = new URL("../carref/", import.meta.url);
const refCache = new Map();
function refImg(name) {
  if (refCache.has(name)) return refCache.get(name);
  const f = new URL(encodeURIComponent(`${name}.jpg`), REF_DIR);
  const v = existsSync(f) ? { mime_type: "image/jpeg", data: readFileSync(f).toString("base64") } : null;
  refCache.set(name, v);
  return v;
}
const VERIFY_PROMPT = (cands, text) => `당신은 자동차 외관 감별 전문가입니다. [기사 사진]은 같은 사고를 다룬 기사들의 사진이고(여러 장일 수 있음 · 사고 차량이 아닌 차·사람·현장만 찍힌 사진은 무시), 그 뒤는 현대·제네시스 후보 차종의 공식 기준 사진(차체 여러 각도, 트림별 휠)입니다.
기사 제목·요약: ${text.slice(0, 300)}
후보: ${cands.join(", ")}

기사 사진 속 사고 차량을 기준 사진과 하나하나 대조하세요: 전체 실루엣(루프 라인·C필러·뒷유리 각도·차체 길이와 높이), 헤드램프·주간등·테일램프 그래픽, 그릴, 캐릭터 라인, 휠 스포크 모양, 충전구 위치.
- 후보 중 하나와 결정적 특징이 2가지 이상 일치하고 어긋나는 특징이 없을 때만 model에 그 이름. 구세대 기준 사진(세대별 실차 사진)과 차종 도감도 함께 보고 판단하세요. 오래된 차일수록 구세대 사진이 더 중요합니다.
- 하나라도 분명히 어긋나면(예: 실루엣이 다름, 램프 모양이 다름) 그 후보는 아닙니다. 어느 후보도 아니거나 사진이 흐려서 판단이 안 되면 model은 "". 불에 다 탄 차도 도장·유리·플라스틱만 없어질 뿐 차체 뼈대·실루엣·펜더의 램프 자리(예: 제네시스 두 줄 사이드 리피터 홈)·휠 모양은 남습니다. 그런 특징이 분명히 보이면 탔다는 이유만으로 판단을 포기하지 마세요.
- match: model로 고른 차종과 실제로 일치한 특징, mismatch: model로 고른 차종과 어긋나는 특징만 (다른 후보가 아닌 이유는 쓰지 마세요 · model이 ""면 []), body: 기사 사진 차체 형태(세단/SUV/해치백/MPV/트럭/버스/불명), conf: 0~1.
[차종 도감]
${bookText()}`;
// img: 기사 사진(inline_data) · cands: 후보 차종 · 반환: 차종 이름 또는 null
export async function photoVerify(img, cands, text, settings, secrets, log = []) {
  const ai = settings.ai || {};
  const imgs = (Array.isArray(img) ? img : [img]).filter(Boolean).slice(0, 3);
  img = imgs[0];
  cands = (cands || []).filter((c) => refImg(c) || refImg(`${c}-구형`)).slice(0, 3);
  // 시험 중: 설정 ai.photoVerify가 true일 때만 (가벼운 모델이 틀린 차종을 확신하는 경우가 있어 기본은 꺼 둠)
  if (!img || !cands.length || !(secrets.geminiKey || secrets.geminiPaidKey) || ai.photoVerify !== true) return null;
  const st = await getState("ai_alert");
  if (st.day !== ptDay()) { st.day = ptDay(); st.used = 0; }
  const photoBlocked = st.photoBlockedUntil > Date.now();
  if ((photoBlocked && !secrets.geminiPaidKey) || (st.used || 0) >= (Number(ai.alertDailyMax) || 200)) return null;
  const parts = [{ text: VERIFY_PROMPT(cands, text) }];
  imgs.forEach((x, i) => parts.push({ text: `[기사 사진 ${i + 1}]` }, { inline_data: x }));
  for (const c of cands) {
    if (refImg(c)) parts.push({ text: `[기준 사진: ${c} 최신 세대 차체]` }, { inline_data: refImg(c) });
    const w = refImg(`${c}-휠`);
    if (w) parts.push({ text: `[기준 사진: ${c} 휠]` }, { inline_data: w });
    const o = refImg(`${c}-구형`);
    if (o) parts.push({ text: `[기준 사진: ${c} 구세대 — 줄마다 왼쪽에 세대 코드·연식]` }, { inline_data: o });
  }
  st.used = (st.used || 0) + 1;
  try {
    // 가벼운 모델(lite)은 틀린 차종도 확신하는 일이 있어, 사진 대조는 기본 gemini-flash (따로 바꿀 수 있음)
    const model = ai.photoModel || "gemini-flash-latest";
    const r = await gfetch(model, { contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json",
        responseSchema: { type: "OBJECT", properties: { model: { type: "STRING" }, match: { type: "ARRAY", items: { type: "STRING" } }, mismatch: { type: "ARRAY", items: { type: "STRING" } }, body: { type: "STRING" }, conf: { type: "NUMBER" } }, required: ["model", "match", "mismatch", "conf"] } } }, secrets, settings, 75000, photoBlocked);
    const j = r.j;
    // 사진 모델 무료 한도 막힘은 따로 기록 (사고 알림 확인 모델과 섞지 않음) · 30분 동안은 바로 유료 키로
    if (r.freeQuota && !photoBlocked) st.photoBlockedUntil = Date.now() + 30 * 60e3;
    if (r.paid) log.push("사진 대조: 무료 한도 초과 → 유료 키");
    if (!r.ok) throw new Error(`사진 대조 ${r.status}`);
    const x = JSON.parse(j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "{}");
    await setState("ai_alert", st);
    const v = { model: String(x.model || "").trim(), conf: Number(x.conf) || 0, body: String(x.body || ""), evidence: Array.isArray(x.match) ? x.match : [], text };
    if (Array.isArray(x.mismatch) && x.mismatch.length) return { model: null, raw: x };
    const m = cands.includes(asModel(v.model)?.replace(/\s*EV$/, " EV")) ? photoModel(v, 0.8) : null;
    return { model: m, raw: x };
  } catch (e) {
    await setState("ai_alert", st);
    log.push(`사진 대조 건너뜀: ${String(e.message).slice(0, 80)}`);
    return null;
  }
}

// 기사 사진만 보고 후보 차종 고르기 (1단계에서 후보가 없을 때 · 다른 기사 사진까지 볼 때)
export async function photoCands(imgs, text, settings, secrets, log = []) {
  const ai = settings.ai || {};
  if (!imgs?.length || !(secrets.geminiKey || secrets.geminiPaidKey) || ai.photoVerify !== true) return [];
  const st = await getState("ai_alert");
  if (st.day !== ptDay()) { st.day = ptDay(); st.used = 0; }
  const photoBlocked = st.photoBlockedUntil > Date.now();
  if ((photoBlocked && !secrets.geminiPaidKey) || (st.used || 0) >= (Number(ai.alertDailyMax) || 200)) return [];
  st.used = (st.used || 0) + 1;
  const parts = [{ text: `아래 사진들은 같은 사고를 다룬 기사 사진입니다. 기사: ${text.slice(0, 200)}
사고 차량(사람·현장·다른 차 말고)이 보이면, 그 차가 될 수 있는 현대·제네시스 차종 후보를 최대 3개 (비슷해 보이는 순, 확신 없어도 됨). 목록: ${LINEUP}
차가 안 보이거나 분명히 타사면 [].
[차종 도감]
${bookText()}` }];
  imgs.slice(0, 3).forEach((x, i) => parts.push({ text: `[기사 사진 ${i + 1}]` }, { inline_data: x }));
  try {
    const model = ai.photoModel || "gemini-flash-latest";
    const r = await gfetch(model, { contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", responseSchema: { type: "OBJECT", properties: { cands: { type: "ARRAY", items: { type: "STRING" } } }, required: ["cands"] } } }, secrets, settings, 60000, photoBlocked);
    const j = r.j;
    if (r.freeQuota && !photoBlocked) st.photoBlockedUntil = Date.now() + 30 * 60e3;
    await setState("ai_alert", st);
    if (!r.ok) throw new Error(`후보 고르기 ${r.status}`);
    const x = JSON.parse(j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "{}");
    return (x.cands || []).map((c) => asModel(String(c))).filter(Boolean).map((c) => c.replace(/\s*EV$/, " EV")).slice(0, 3);
  } catch (e) {
    log.push(`사진 후보 건너뜀: ${String(e.message).slice(0, 80)}`);
    return [];
  }
}

// ── 보내기 직전 최종 검수 ──
// 카톡 카드가 다 정해진 뒤, 카드 내용(종류·차종/원인 줄)과 원문을 같이 보고 한 번 더 확인
//  send: 그대로 · plain: 카드 종류만 틀림 → 일반 카드로 · drop: 분명히 보내면 안 됨 (옛 기사·현대차 무관·광고 등)
//  애매하면 send (중요한 알림을 빠뜨리지 않게) · AI를 못 쓰면 null(모두 그대로 보냄)
const REVIEW_PROMPT = (items, today, revealed) => `당신은 현대자동차 온라인 이슈 모니터링 알림의 최종 검수자입니다. 오늘은 ${today}(한국 시간)입니다.
[최신 정보 — 당신이 알고 있는 것보다 이것을 믿으세요]
· 이미 출시되어 판매 중인 현대차·제네시스 차종: ${LINEUP}. 이 차들의 현재 모델 실물·주행 모습·사진·시승·후기는 유출이 아닙니다 (예: GV90은 이미 출시된 차).
· 최근 디자인이 공식 공개된 부분변경(페이스리프트): ${revealed.join(", ") || "없음"}. 이 차들의 페이스리프트 실물·주행 모습도 유출이 아닙니다.
· 기아(모닝·레이·레이 EV·K3·K5·K8·K9·스팅어·니로·셀토스·스포티지·쏘렌토·모하비·카니발·봉고·EV3·EV4·EV5·EV6·EV9·PV5·타스만·리오 등), BMW·벤츠 등은 현대차·제네시스가 아닙니다. 해시태그(#현대자동차)만 붙은 다른 브랜드 글은 현대차 무관입니다.
아래 글들은 담당자들에게 카카오톡 알림으로 곧 나갈 카드입니다. card는 카드 종류, line은 카드에 적힐 차종·원인 줄, posted는 시스템이 아는 게시 시각입니다.
각 글의 title·desc·body(있으면 원문 본문)를 꼼꼼히 끝까지 읽고 다음을 확인하세요.

1) 날짜: 본문·제목에 적힌 사건 날짜·연도가 오늘 소식이 아니라 분명히 몇 달·몇 년 전 일인가 (예: 본문에 '2020년 4월 1일', 입력 2020.04.02). 과거 사건을 '오늘 새로' 다룬 기사(재판 선고, 1주기 추모, 후속 보도)는 오늘 소식입니다.
2) 대상: card가 "보안·유출"·"리콜·무상수리" 또는 "일반 이슈"인데 현대차·제네시스와 전혀 상관없는 글인가 (다른 브랜드 차 이야기, 광고·홍보·구인·판매글, 일반 생활 글). 사고 카드(차량 화재·돌진·역주행·급발진·시동꺼짐)는 차종을 몰라도 차량 사고면 정상입니다.
3) 카드 종류: card가 본문 내용과 맞는가.
   - "보안·유출": 아직 공개되지 않은 신차·내부 문서·위장막 테스트카·스파이샷 같은 '유출' 내용이어야 함. 이미 공식 공개·출시된 차 소개·시승·후기·홍보, 다른 브랜드 차, 단순 '신차' 해시태그는 아님.
   - "산재 사고": 공장·작업장 안전사고나 임직원 사망·사건사고. "노사 갈등": 현대차·제네시스(또는 그 공장·노조) 노조·파업·교섭 갈등.
   - 사고 카드: 그 종류의 차량 사고가 글에 실제로 있어야 함 (여러 사건 모음 기사면 그중 하나라도 있으면 맞음).
4) line: 차종·원인·인명 피해 표시가 본문과 분명히 어긋나는가 (예: 화재 카드인데 다른 사건의 '트럭'·'사망'이 적힘).

판정 v:
- "drop": 1)에서 분명히 옛 기사이거나, 2)에서 분명히 현대차·제네시스와 무관(사고 카드 제외)하거나, 3)에서 카드 종류가 틀렸고 일반 이슈로도 현대차와 무관할 때.
- "plain": 3) 카드 종류만 틀리고 현대차·제네시스 관련 이슈로는 볼 만할 때 (일반 카드로 보냄).
- "send": 그 밖 모두. 확실하지 않으면 반드시 "send". 4)만 어긋나면 "send"로 하고 fix에 고칠 점을 적으세요.
reason: 판단 이유 40자 이내 한국어. fix: line이 틀렸으면 무엇이 틀렸는지 30자 이내, 아니면 "".

글 목록(JSON):
${JSON.stringify(items)}`;
export async function finalReview(items, settings, secrets, log = []) {
  const ai = settings.ai || {};
  if (!items.length || !(secrets.geminiKey || secrets.geminiPaidKey) || ai.finalReview === false) return null;
  const st = await getState("ai_review");
  if (st.day !== ptDay()) { st.day = ptDay(); st.used = 0; }
  if ((st.used || 0) >= (Number(ai.reviewDailyMax) || 300)) { log.push("최종 검수: 하루 상한 → 그대로 보냄"); return null; }
  st.used = (st.used || 0) + 1;
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  try {
    const body = { contents: [{ role: "user", parts: [{ text: REVIEW_PROMPT(items, today, revealedNow()) }] }], generationConfig: { responseMimeType: "application/json",
      responseSchema: { type: "ARRAY", items: { type: "OBJECT", properties: { id: { type: "STRING" }, v: { type: "STRING", enum: ["send", "plain", "drop"] }, reason: { type: "STRING" }, fix: { type: "STRING" } }, required: ["id", "v", "reason"] } } } };
    // 서버가 붐비면(503·500) 가벼운 모델로 한 번 더
    //  60초 안에 답이 없을 때(시간 초과) · 무료 한도 초과(429)도 가벼운 모델로 한 번 더 (가벼운 모델은 한도가 따로) — 그래도 안 되면 그대로 보냄
    let r = await gfetch(ai.reviewModel || "gemini-flash-latest", body, secrets, settings, 60000).catch((e) => ({ ok: false, status: 0, err: e }));
    if (!r.ok && (r.status >= 500 || r.status === 429 || r.err)) { log.push(`최종 검수: ${r.err ? "응답 시간 초과" : r.status === 429 ? "한도 초과(429)" : `모델 붐빔(${r.status})`} → 가벼운 모델로`); r = await gfetch("gemini-flash-lite-latest", body, secrets, settings, r.err ? 30000 : 45000); }
    await setState("ai_review", st);
    if (r.paid) log.push("최종 검수: 무료 한도 초과 → 유료 키");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const arr = JSON.parse(r.j.candidates?.[0]?.content?.parts?.map((x) => x.text || "").join("") || "[]");
    return new Map((Array.isArray(arr) ? arr : []).filter((x) => x && x.id).map((x) => [String(x.id), { v: ["send", "plain", "drop"].includes(x.v) ? x.v : "send", reason: String(x.reason || "").slice(0, 60), fix: String(x.fix || "").slice(0, 40) }]));
  } catch (e) {
    await setState("ai_review", st).catch(() => {});
    log.push(`최종 검수 건너뜀(그대로 보냄): ${String(e.message).slice(0, 80)}`);
    return null;
  }
}
