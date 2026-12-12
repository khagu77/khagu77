// 이미 공식 공개된 차(디자인·가격 발표·사전계약·출시) — 이런 차의 '신형·페이스리프트 + 사진·모습' 글은 유출로 안 봄
//  · SEED: 직접 적어 둔 공개 차 (날짜부터 150일)
//  · 자동: 언론 기사 제목에 '차종 + 신형·페이스리프트·더 뉴 + 디자인 공개·사전계약·가격 공개·출시'가 나오면 status/revealed 에 기록
import { db } from "./db.js";
import { setRevealed, revealedModels } from "./leak.js";

const DOC = () => db.doc("status/revealed");
const NEWISH = /페이스\s*리프트|부분\s*변경|더\s*뉴|신형|풀\s*체인지|완전\s*변경|차세대|새\s*얼굴|\b[A-Z]{1,3}\d{1,2}\s*PE\b/i;
const REVEAL = /디자인\s*(최초\s*)?공개|최초\s*공개|(세계|월드)\s*(최초|프리미어)|외관\s*(최초\s*)?공개|실내\s*공개|공식\s*공개|티저|사전\s*계약|가격\s*(공개|확정|책정|발표)|출시/;
// 언론이 쓴 예상도·출시 예정·유출 기사는 공식 공개가 아님
const NOT_YET = /예상도|렌더링|상상도|출시\s*(예정|앞|임박|전|될|된다|할|시기|일정)|공개\s*(예정|앞|임박|전)|유출|포착|스파이|위장/;

export async function loadRevealed() {
  try { setRevealed((await DOC().get()).data()?.models || {}); } catch {}
}

// 새로 저장된 언론 기사에서 공식 공개 차 찾기 → 바뀐 것만 저장
export async function updateRevealed(created, log = []) {
  const found = {};
  for (const p of created || []) {
    if (p.channel !== "news") continue;
    const t = String(p.title || "");
    if (!NEWISH.test(t) || !REVEAL.test(t) || NOT_YET.test(t)) continue;
    const ms = revealedModels(t);
    if (ms.length !== 1) continue; // 차종이 하나만 분명할 때만
    found[ms[0]] = { at: new Date().toISOString().slice(0, 10), kind: /풀\s*체인지|완전\s*변경|차세대/.test(t) ? "full" : "pe", title: t.slice(0, 80) };
  }
  if (!Object.keys(found).length) return 0;
  const cur = (await DOC().get()).data()?.models || {};
  const add = Object.fromEntries(Object.entries(found).filter(([m, v]) => !cur[m] || cur[m].kind !== v.kind || (Date.now() - Date.parse(cur[m].at)) > 30 * 864e5));
  if (!Object.keys(add).length) return 0;
  const models = { ...cur, ...add };
  await DOC().set({ models, at: new Date() }, { merge: true });
  setRevealed(models);
  log.push(`공식 공개 차 기록: ${Object.keys(add).join(", ")}`);
  return Object.keys(add).length;
}
