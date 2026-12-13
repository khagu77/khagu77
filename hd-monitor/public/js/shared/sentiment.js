// 규칙 기반 기본 성향: pos(긍정) / neu(중립) / neg(부정) / abuse(단순비난)
import { norm, parseRules, matchRules } from "./keywords.js";

export function compileLexicon(lex = {}) {
  return {
    abuse: parseRules(lex.abuse),
    negative: parseRules(lex.negative),
    positive: parseRules(lex.positive),
  };
}

export function ruleSentiment(text, lex) {
  const t = norm(text);
  const a = matchRules(t, lex.abuse).length;
  const n = matchRules(t, lex.negative).length;
  const p = matchRules(t, lex.positive).length;
  // 구체적인 문제(부정어) 없이 욕·비아냥만 있으면 단순비난
  if (a > 0 && n === 0) return "abuse";
  if (n + a > p) return "neg";
  if (p > n + a) return "pos";
  return "neu";
}

// 결함·고장을 '당첨'으로 비꼬는 글 (예: '습기 당첨', 'ICCU 당첨', '누유 당첨됐습니다') — 동호회·커뮤니티(언론 제외)
//  복권 당첨이 아니라 결함이 생겼다는 말이라 긍정·중립일 수 없음 → 부정 (욕·조롱뿐이면 단순비난 그대로)
//  로또·복권·경품·이벤트·청약·분양·추첨·응모·사연 당첨처럼 진짜 당첨 이야기는 제외
const JACKPOT = /당첨/;
const REAL_PRIZE = /로또|복권|연금복권|경품|이벤트|추첨|응모|청약|당첨자|당첨금|당첨\s*번호|당첨\s*확률|사은품|증정|기프티콘|쿠폰|나눔|무료\s*체험|체험단|시승\s*(단|이벤트)|분양|가점|재당첨|\d\s*순위|아파트|입주|올렸더니|사연|선물|당첨\s*(?:축하|기념)/;
export const isDefectJackpot = (p) => !!p && p.channel !== "news" && JACKPOT.test(String(p.title || "")) && !REAL_PRIZE.test(`${p.title || ""} ${p.desc || ""}`);
