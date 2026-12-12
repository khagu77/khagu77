// 점검(Gemini 무료 호출만 · 글 데이터 안 바꿈) — 최종 검수 판정 시험(최신 차종 정보 추가): 오늘 잘못 나간 알림 + 정상 알림
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { infoLines } = await import("./src/alerts.js");
const { finalReview } = await import("./src/alertAi.js");
const settings = await getSettings(true), secrets = await getSecrets();
const cases = [["관악터널", "차량 화재", "옛 기사 → drop"], ["GV90 실물 보면", "보안·유출", "출시 차 → drop/plain"], ["I7 페리", "보안·유출", "BMW → drop"], ["플래그십의 기준", "보안·유출", "출시 홍보 → drop/plain"], ["싼타페 페이스리프트 주행", "보안·유출", "공개 차 → drop/plain"], ["덤프트럭에 치인 80대", "차량 화재", "모음 기사 → send(+fix)"], ["약수역 인도로 승용차 돌진", "돌진 사고", "정상 → send"], ["달리던 SUV서 갑자기 연기", "차량 화재", "정상 → send"], ["양천소방서, 양천구", "돌진 사고", "옛 기사 → drop"], ["K3(리오)", "보안·유출", "기아 → drop"]];
const q = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).get();
const items = [], want = {};
for (const [k, card, exp] of cases) {
  const d = q.docs.find((d) => (d.data().title || "").includes(k));
  if (!d) { console.log(" R 못 찾음", k); continue; }
  const p = { id: d.id, ...d.data() };
  want[p.id] = `${k} [${exp}]`;
  const t = p.postedAt?.toDate?.(); const posted = t ? new Date(t.getTime() + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "";
  items.push({ id: p.id, card, channel: p.channel, source: String(p.source || "").slice(0, 30), posted, title: String(p.title || "").slice(0, 200), desc: String(p.desc || "").slice(0, 500), line: infoLines(p).join(" · ").slice(0, 120) });
}
const log = [];
const rv = await finalReview(items, settings, secrets, log);
console.log(" R", log.join(" / "));
for (const it of items) { const x = rv?.get(it.id); console.log(" R", x?.v || "?", "|", want[it.id], "|", x?.reason, x?.fix ? `| fix: ${x.fix}` : ""); }
