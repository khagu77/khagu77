// 점검(읽기 전용): 차량 화재 그룹 규칙
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const s = await getSettings(true);
for (const g of s.keywordGroups || []) if (["accident", "acc_collect", "yt_accident"].includes(g.id)) console.log("G", g.id, JSON.stringify({ ch: g.channels, titleOnlyCh: g.titleOnlyCh, titleWordCh: g.titleWordCh, nearTarget: g.nearTarget, unknownModel: g.unknownModel, alertNoTarget: g.alertNoTarget, context: String(g.context || "").slice(0, 300), contextNear: g.contextNear, rules: String(g.rules).slice(0, 1200) }));
