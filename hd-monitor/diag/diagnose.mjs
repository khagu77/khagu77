// 점검(읽기 전용): 오늘 아이오닉로 잡힌 글 제목
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { modelOf } = await import("./src/classify.js");
const { kstParts } = await import("./src/util.js");
const { day } = kstParts();
const start = new Date(Date.parse(`${day}T00:00:00+09:00`));
const q = await db.collection("posts").where("collectedAt", ">=", start).select("title", "desc", "targets", "source", "region", "isIssue", "must").get();
for (const d of q.docs) { const p = d.data(); if (!(p.isIssue || p.must) || !p.region) continue; const m = modelOf(p); if (/^아이오닉/.test(m)) console.log(m, "|", p.region, "|", String(p.title || "").slice(0, 60), "| 대상:", (p.targets || []).join(",").slice(0, 60)); }
