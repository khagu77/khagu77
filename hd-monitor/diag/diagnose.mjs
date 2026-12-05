// 점검: 새 AI 성향 기준으로 최근 이슈 글 40건을 판정해 보기 (게시물은 바꾸지 않음 · 결과만 출력)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings, getSecrets } = await import("./src/db.js");
const { analyzePosts } = await import("./src/ai.js");
const qs = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 86400e3)).orderBy("collectedAt", "desc").limit(400)
  .select("channel", "source", "title", "desc", "targets", "kw", "sentiment", "sentimentBy", "isIssue", "must", "manualGarbage").get();
const all = qs.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => (p.isIssue || p.must) && !p.manualGarbage && p.sentimentBy === "rule");
// 채널 고루 섞어 40건
const by = {}; for (const p of all) (by[p.channel] ||= []).push(p);
const pick = []; for (let i = 0; pick.length < 40 && i < 40; i++) for (const k of Object.keys(by)) if (by[k][i] && pick.length < 40) pick.push(by[k][i]);
const log = [];
const res = await analyzePosts(pick, await getSettings(), await getSecrets(), log, { geminiOnly: true });
const m = new Map(res.map((r) => [r.id, r]));
let diff = 0;
for (const p of pick) { const r = m.get(p.id); if (r && r.sentiment !== p.sentiment) diff++; console.log(`${p.sentiment.padEnd(5)}→${(r?.sentiment || "-").padEnd(5)} [${p.channel}] ${String(p.title).slice(0, 60)} | ${r?.reason || ""}`); }
console.log("결과", res.length, "/", pick.length, "바뀜", diff, log.join(" / "));
