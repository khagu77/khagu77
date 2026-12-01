// 점검(읽기 전용): 확장 1.6.3 이후 뽐뿌 조회수
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const runs = (await getState("ext_runs")).items || [];
for (const r of runs.slice(0, 3)) console.log("R", r.at?.toDate?.().toISOString(), r.client, (r.log || []).filter((x) => /게시판/.test(x)).join(" / "));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 2 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => p.channel === "ppomppu");
const g = {};
for (const p of l) { const k = `${p.sourceId}|views:${p.views == null ? "없음" : "있음"}`; g[k] = (g[k] || 0) + 1; }
for (const [k, v] of Object.entries(g).sort()) console.log("G", k, v);
for (const p of l.filter((p) => p.sourceId === "ppomppu:car").sort((a, b) => b.collectedAt.toMillis() - a.collectedAt.toMillis()).slice(0, 5)) console.log("C", p.title.slice(0, 25), "조회", p.views, "댓글", p.comments);
