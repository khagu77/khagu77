// 점검(읽기 전용): 뽐뿌 글 조회수·댓글수 빈 칸 현황
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const s = await getSettings(true);
console.log("serverPpomppu", s.collect?.serverPpomppu, "boards", (s.boards || []).filter((b) => /ppomppu/.test(b.url)).map((b) => b.url).join(" "));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 2 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => p.channel === "ppomppu");
const g = {};
for (const p of l) { const k = `${p.via}|${p.sourceId}|views:${p.views == null ? "없음" : "있음"}|cm:${p.comments == null ? "없음" : "있음"}`; g[k] = (g[k] || 0) + 1; }
console.log("뽐뿌 2일", l.length); for (const [k, v] of Object.entries(g).sort()) console.log("G", k, v);
for (const p of l.filter((p) => p.views == null).slice(0, 8)) console.log("N", p.via, p.url, p.title.slice(0, 40), p.comments);
const runs = (await (await import("./src/db.js")).getState("ext_runs")).items || [];
for (const r of runs.slice(0, 3)) console.log("R", r.client, r.received, r.created, (r.log || []).join(" / ").slice(0, 200));
