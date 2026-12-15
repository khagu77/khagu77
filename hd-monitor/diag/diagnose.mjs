// 점검(읽기 전용): 설정 키워드 중 '앤서픽'에 걸리는 규칙
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const s = (await db.doc("settings/main").get()).data();
for (const g of s.keywordGroups || []) for (const line of String(g.rules || "").split(/\n|\+/)) if (/앤|서픽|픽/.test(line) && /앤서|서픽|앤스|앤트|anth/i.test(line)) console.log(" R", g.id, g.name, "|", line.trim());
for (const g of s.keywordGroups || []) if (/앤서픽/.test(g.rules || "")) console.log(" R 포함 그룹", g.id, g.name, g.role, "editedBy", g.editedBy || s.editedBy || "-");
console.log(" R 설정 마지막 수정", s.updatedBy || s.editedBy || "-", s.updatedAt?.toDate?.().toISOString?.() || "");
