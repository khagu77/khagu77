// 점검(읽기 전용): 앤스로픽·제네시스 네스트 등 '제네시스'가 현대차 아닌 뜻으로 쓰인 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const q = await db.collection("posts").orderBy("collectedAt", "desc").limit(5000).select("title", "desc", "channel", "source", "targets", "isIssue", "sentiment", "garbage", "collectedAt", "kakaoAt", "alerted").get();
console.log(" R 읽음", q.size, "가장 오래된", kst(q.docs.at(-1)?.data().collectedAt));
const AI = /앤스로픽|앤트로픽|엔스로픽|엔서픽|앤서픽|anthropic|claude|클로드|네스트|nest|제네시스\s*미션|genesis\s*mission|오픈ai|openai|엔비디아|nvidia|ai\b|인공지능/i;
let n = 0;
for (const d of q.docs) {
  const p = d.data(); const t = `${p.title} ${p.desc || ""}`;
  if (!/제네시스|genesis/i.test(t) || !AI.test(t)) continue;
  if (/현대|gv\d|g\d0|자동차|차량/i.test(p.title)) continue;
  n++; if (n > 40) continue;
  const m = (t.match(/.{0,25}(제네시스|genesis).{0,25}/i) || [""])[0];
  console.log(" R", kst(p.collectedAt), p.channel, p.garbage ? "G" : p.isIssue ? "I" : "-", p.sentiment || "", "|", p.title.slice(0, 60), "| tg", JSON.stringify(p.targets), "| ctx", m.replace(/\s+/g, " "), p.kakaoAt || p.alerted ? "| 카톡" : "");
}
console.log(" R 합계", n);
