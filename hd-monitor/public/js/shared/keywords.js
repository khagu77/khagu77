// 키워드 규칙 해석·매칭
// 문법: '+' ',' 줄바꿈 = OR / '*' = AND / '#숫자'(기존 시스템 표기)는 무시 / 비교할 때 띄어쓰기·대소문자 무시

// 싼타페 영문 정식 표기(SANTA FE)를 섞어 쓴 '싼타 Fe'·'싼타 페'·'싼타fe'·'산타FE'·'santa fe' 도 '싼타페'로
// 줄임말도 풀어서 비교: 디사미 = 디지털사이드미러, 프렁크 = 프론트트렁크 (키워드 '사이드미러'·'트렁크'로도 걸리게)
export const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, "").replace(/(싼|산)타(fe|페)|santa-?fe/g, "싼타페").replace(/디사미/g, "디지털사이드미러").replace(/프렁크/g, "프론트트렁크");

// 추가 문법 (돈 안 드는 정밀 매칭)
//   '!단어'  = 이 단어가 있으면 이 규칙은 안 걸림   예) 급발진*!감정*!멘탈
//   'A~B'    = A와 B가 가까이(띄어쓰기 빼고 20글자 안) 함께 있을 때만   예) 차량~화재
export const NEAR = 20;
export function parseRules(text) {
  const seen = new Set();
  const out = [];
  for (const piece of String(text || "").split(/[+,\n]/)) {
    const raw = piece.replace(/#\d+/g, "").trim();
    if (!raw) continue;
    const all = [], neg = [], near = [];
    for (const term of raw.split("*")) {
      const t = term.trim();
      if (!t) continue;
      if (t.startsWith("!")) { const w = norm(t.slice(1)); if (w) neg.push(w); continue; }
      if (t.includes("~")) { const ws = t.split("~").map(norm).filter(Boolean); if (ws.length > 1) near.push(ws); else if (ws.length) all.push(ws[0]); continue; }
      const w = norm(t);
      if (w) all.push(w);
    }
    if (!all.length && !near.length) continue;
    const key = [...all, ...near.map((n) => n.join("~")), ...neg.map((w) => "!" + w)].join("*");
    if (seen.has(key)) continue;
    seen.add(key);
    const words = [...near.flat(), ...all];
    // 화면에 보일 이름: '!제외어'는 빼고 (예: '현대*!현대인*!현대카드' → '현대')
    const label = raw.split("*").map((x) => x.trim()).filter((x) => x && !x.startsWith("!")).join("*") || raw;
    out.push({ raw, label, all, neg, near, query: [...new Set(words)].join(" ") });
  }
  return out;
}

const positions = (t, w) => { const out = []; let i = t.indexOf(w); while (i >= 0 && out.length < 50) { out.push(i); i = t.indexOf(w, i + 1); } return out; };
// 단어들이 서로 NEAR 글자 안에 붙어 있는지 (첫 단어 기준)
export function nearHit(t, ws, gap = NEAR) {
  const first = positions(t, ws[0]);
  if (!first.length) return false;
  const rest = ws.slice(1).map((w) => positions(t, w));
  if (rest.some((p) => !p.length)) return false;
  return first.some((a) => rest.every((ps, k) => ps.some((b) => (b >= a ? b - (a + ws[0].length) : a - (b + ws[k + 1].length)) <= gap)));
}

// 영문·숫자로만 된 단어(ECU·PTC·GN7 등)는 다른 영어 단어 속에 섞여 걸리지 않게 '낱말'로만 비교
//  (molecule 속 ecu ✕ · 'ECU 결함'·'ECU결함' ○ · 복수형·숫자 붙은 형태 ECUs·GV80e·ioniq5 ○)
export const asciiTokens = (s) => new Set(String(s || "").toLowerCase().match(/[a-z0-9]+/g) || []);
const ASCII_WORD = /^[a-z0-9]+$/;
function asciiHit(tk, w) {
  if (tk.has(w)) return true;
  for (const x of tk) if (x.length > w.length && x.startsWith(w) && /^(s|es|e|\d+[a-z]?)$/.test(x.slice(w.length))) return true;
  return false;
}
const has = (t, w, tk) => (tk && ASCII_WORD.test(w) ? asciiHit(tk, w) : t.includes(w));
export const ruleHit = (t, r, tk) => r.all.every((w) => has(t, w, tk)) && !(r.neg || []).some((w) => has(t, w, tk)) && (r.near || []).every((ws) => nearHit(t, ws));
export const matchRules = (t, rules, tk) => rules.filter((r) => ruleHit(t, r, tk)).map((r) => r.label || r.raw);
export const ruleWords = (r) => [...r.all, ...(r.near || []).flat()];

// 설정의 키워드 그룹을 한 번만 해석해 둔다
export function compileGroups(settings) {
  // context(필수 문맥어): 이 중 하나도 함께 있어야 그룹이 걸림 / except(예외 문맥어): 하나라도 있으면 그룹이 안 걸림
  // exceptUnless(예외 무시): 이 말이 있으면 예외어가 있어도 그룹이 걸림 (예: 산불이어도 '차량에서 불' 이면 차량 화재)
  const groups = (settings.keywordGroups || []).map((g) => ({ ...g, parsed: parseRules(g.rules), ctx: parseRules(g.context), exc: parseRules(g.except), excUnless: parseRules(g.exceptUnless) }));
  const target = groups.filter((g) => g.role === "target").flatMap((g) => g.parsed);
  const exclude = groups.filter((g) => g.role === "exclude").flatMap((g) => g.parsed);
  // 카톡 발송 제외어: 글은 그대로 저장·분류하고 카톡 알림만 보내지 않음
  const noalert = groups.filter((g) => g.role === "noalert").flatMap((g) => g.parsed);
  return { groups, target, exclude, noalert };
}

// 수집 검색어 목록 (collect 가 켜진 그룹의 규칙, 중복 제거)
export function collectQueries(compiled) {
  const seen = new Set();
  const out = [];
  for (const g of compiled.groups) {
    if (!g.collect || g.role === "exclude" || g.role === "noalert") continue;
    for (const r of g.parsed) {
      const k = r.all.join(" ");
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r.query);
    }
  }
  return out;
}
