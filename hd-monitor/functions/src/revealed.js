// 이미 공식 공개된 차(디자인·가격 발표·사전계약·출시) — 이런 차의 '신형·페이스리프트 + 사진·모습' 글은 유출로 안 봄
//  · SEED: 직접 적어 둔 공개 차
//  · 자동: 언론 기사 제목에 '차종 + 디자인 공개·가격 공개·사전계약·월드 프리미어'(또는 신차 말 + 티저·출시)가 나오면 status/revealed 에 기록
//  · 기간 제한 없음: 다음 단계 차(다음 부분변경·다음 세대) 글만 다시 유출로
import { db } from "./db.js";
import { setRevealed, revealedModels } from "./leak.js";

const DOC = () => db.doc("status/revealed");
const NEWISH = /페이스\s*리프트|부분\s*변경|더\s*뉴|신형|풀\s*체인지|완전\s*변경|차세대|새\s*얼굴|\b[A-Z]{1,3}\d{1,2}\s*PE\b/i;
// 디자인·가격 공개·사전계약·월드 프리미어: 어떤 차든 이 기사가 나오면 공개된 차 (아침 언론 기사가 가장 빠름)
const STRONG = /디자인\s*(최초\s*)?공개|외관\s*(최초\s*)?공개|실내\s*(디자인\s*)?공개|최초\s*공개|(세계|월드)\s*(최초|프리미어)|공식\s*공개|베일\s*(을\s*)?벗|사전\s*계약|가격\s*(공개|확정|책정|발표)|판매\s*가격\s*(공개|확정)/;
// 티저·출시는 신차 말과 함께일 때만
const SOFT = /티저|출시/;
// 언론이 쓴 예상도·출시 예정·유출 기사, '공개 앞둔·계약 예정'은 아직 공개가 아님
const NOT_YET = /예상도|렌더링|상상도|유출|포착|스파이|위장|(공개|계약|발표|출시)\s*(예정|앞|임박|전|한다|할|될|된다|하나|되나|일정|시기)|예고|[?？]/;
export function revealFromTitle(title) {
  const t = String(title || "");
  if (NOT_YET.test(t)) return null;
  if (!STRONG.test(t) && !(NEWISH.test(t) && SOFT.test(t))) return null;
  const ms = revealedModels(t);
  if (ms.length !== 1) return null; // 차종이 하나만 분명할 때만
  const kind = /풀\s*체인지|완전\s*변경|차세대/.test(t) ? "full" : /페이스\s*리프트|부분\s*변경|더\s*뉴|\bPE\b/i.test(t) ? "pe" : "new";
  return { model: ms[0], kind };
}

// 언론 첫 공개 기사 (엠바고 풀리는 아침 8시~8시 반에 몰림): 디자인 공개 · 가격 공개(○○만원부터) — 차종·종류마다 첫 기사 1건만 카톡
//  · 출시 전 다른 채널(동호회·인스타)에 먼저 보이면 그건 '보안·유출'로 따로 감
const R_DESIGN = /디자인\s*(최초\s*)?공개|외관\s*(최초\s*)?공개|실내\s*(디자인\s*)?공개|최초\s*공개|(세계|월드)\s*(최초\s*공개|프리미어)|공식\s*공개|베일\s*(을\s*)?벗|첫\s*선|티저\s*(이미지\s*)?공개/;
const R_PRICE = /(사전\s*)?계약\s*(개시|시작|돌입)|사전\s*예약|예약\s*(개시|시작|돌입)|판매\s*(개시|돌입)|가격\s*(공개|확정|책정|발표)|판매\s*가격|시작\s*가격|\d[\d,.]*\s*(만\s*)?원\s*부터|부터\s*시작|사전\s*계약/;
// 공개 뒤 후속 기사(계약 대수·흥행·시승기·비교)는 첫 기사가 아님
const R_LATER = /돌파|흥행|대수|만\s*대|역대|시승|비교|후기|인기|몰려|대박|\bvs\b|대결|라이벌/i;
export function revealNews(title) {
  const t = String(title || "");
  if (NOT_YET.test(t) || R_LATER.test(t)) return null;
  const types = [R_DESIGN.test(t) && "design", R_PRICE.test(t) && "price"].filter(Boolean);
  if (!types.length) return null;
  const ms = revealedModels(t);
  if (ms.length !== 1) return null;
  return { model: ms[0], types };
}
export const REVEAL_LABEL = { design: "디자인 공개", price: "가격 공개" };

export async function loadRevealed() {
  try { setRevealed((await DOC().get()).data()?.models || {}); } catch {}
}

// 새로 저장된 언론 기사에서 공식 공개 차 찾기 → 바뀐 것만 저장
export async function updateRevealed(created, log = []) {
  const found = {};
  for (const p of created || []) {
    if (p.channel !== "news") continue;
    const r = revealFromTitle(p.title);
    if (r) found[r.model] = { at: new Date().toISOString().slice(0, 10), kind: r.kind, title: String(p.title).slice(0, 80) };
  }
  if (!Object.keys(found).length) return 0;
  const cur = (await DOC().get()).data()?.models || {};
  const add = Object.fromEntries(Object.entries(found).filter(([m, v]) => !cur[m] || cur[m].kind !== v.kind)); // 같은 차·같은 단계는 처음 기록 그대로 (기간 없이 유지)
  if (!Object.keys(add).length) return 0;
  const models = { ...cur, ...add };
  await DOC().set({ models, at: new Date() }, { merge: true });
  setRevealed(models);
  log.push(`공식 공개 차 기록: ${Object.keys(add).join(", ")}`);
  await notifyReveal(add).catch(() => {});
  return Object.keys(add).length;
}

// 관리자에게 카톡: 어떤 기사로 어떤 차를 '공개된 차'로 보기 시작했는지 (잘못 잡았으면 바로 알 수 있게)
async function notifyReveal(add) {
  const { kakaoSend } = await import("./kakao.js");
  const { getSecrets } = await import("./db.js");
  const { SITE_URL } = await import("./alerts.js");
  const secrets = await getSecrets();
  if (!secrets.kakaoRestKey) return;
  const text = ["🔓 공개 차 기록 (이제 유출로 안 봄)", ...Object.entries(add).map(([m, v]) => `· ${m}: ${v.title}`)].join("\n").slice(0, 200);
  const q = await db.collection("users").where("status", "==", "active").where("role", "==", "admin").get();
  for (const d of q.docs) if (d.data().kakaoConnected) await kakaoSend(d.id, text, SITE_URL, secrets, "모니터링 열기").catch(() => {});
}
