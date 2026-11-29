// 점검(읽기 전용): 설정 저장이 됐는지 (마지막 저장 시각 · 키워드 그룹 · 크기)
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const kst = (d) => new Date(+d + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const s = await db.doc("settings/main").get();
const d = s.data();
console.log("문서 수정", kst(s.updateTime.toDate()), "| updatedAt", d.updatedAt?.toDate && kst(d.updatedAt.toDate()), "| 크기", JSON.stringify(d).length, "자");
for (const g of d.keywordGroups) console.log(" ", g.id, g.role, g.channels ? `채널:${g.channels}` : "", "규칙", String(g.rules || "").split("+").length, "|", g.name.slice(0, 40));
console.log("관심 유튜브", (d.favYoutube || []).length, "곳");
const bad = []; const walk = (v, p) => { if (v === undefined) bad.push(p); else if (Array.isArray(v)) v.forEach((x, i) => { if (Array.isArray(x)) bad.push(p + `[${i}] 배열 안 배열`); walk(x, `${p}[${i}]`); }); else if (v && typeof v === "object" && !v.toDate) for (const [k, x] of Object.entries(v)) walk(x, `${p}.${k}`); };
walk(d, "settings"); console.log("문제 값:", bad.slice(0, 10));
