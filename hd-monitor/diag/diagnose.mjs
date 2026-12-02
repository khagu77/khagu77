// 점검(읽기 전용): 엉뚱한 글이 카톡으로 나간 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const snap = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 36 * 3600e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => /골프존|파경|이혼|은평구|공동주택/.test(p.title));
for (const p of l) console.log("A", JSON.stringify({ title: p.title.slice(0, 50), ch: p.channel, source: p.source, via: p.via, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, must: p.must, fav: p.fav, unknownModel: p.unknownModel, noAlert: p.noAlert, desc: String(p.desc || "").slice(0, 160) }));
console.log("최근 36시간 카톡", snap.size);
