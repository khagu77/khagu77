// 점검(읽기 전용): 벤투라 카운티 · 증평 가스폭발 글이 걸린 규칙
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const snap = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 6 * 3600e3)).get();
for (const p of snap.docs.map((d) => d.data()).filter((p) => /벤투라|증평/.test(p.title))) console.log("A", JSON.stringify({ title: p.title, ch: p.channel, source: p.source, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, desc: String(p.desc || "").slice(0, 300) }));
const s = await getSettings(true);
for (const g of s.keywordGroups || []) {
  if (g.role === "target") console.log("T", String(g.rules).split(/\s*\+\s*/).filter((r) => r.startsWith("카운티")).join(" | "));
  if (g.id === "accident") { console.log("ACC rules", String(g.rules).slice(0, 600)); console.log("ACC except", String(g.except || "").slice(0, 800)); console.log("ACC keys", Object.keys(g).join(",")); }
}
