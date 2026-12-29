// 점검(읽기 전용): 카톡 전송 실패한 사고 글 (놓친 사고 기록 · 최근 알림 기록)
import { db } from "./src/db.js";
const m = (await db.doc("state/acc_missed").get()).data() || {};
for (const x of (m.items || []).slice(-12)) console.log(" R 놓침", JSON.stringify(x).slice(0, 260));
const s = await db.collection("posts").orderBy("collectedAt", "desc").limit(300).select("title", "url", "channel", "source", "alerted", "img", "image", "thumb", "kwGroups", "collectedAt").get();
for (const d of s.docs) { const x = d.data(); if ((x.kwGroups || []).includes("accident") && !x.alerted) console.log(" R 사고미발송", d.id, x.channel, x.source, String(x.title).slice(0, 50), x.collectedAt?.toDate?.().toISOString(), x.img || x.image || x.thumb || ""); }
process.exit(0);
