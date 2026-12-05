// 점검(읽기 전용): 화재 카드로 잘못 간 기사 · 걸린 키워드
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const qs = await db.collection("posts").where("url", "==", "https://www.newsfreezone.co.kr/news/articleView.html?idxno=723007").get();
for (const d of qs.docs) { const p = d.data(); console.log("글", JSON.stringify({ title: p.title, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, desc: String(p.desc || "").slice(0, 200) })); }
const s = await getSettings(true);
const g = (s.keywordGroups || []).filter((x) => /accident|acc_/.test(x.id)).map((x) => ({ id: x.id, name: x.name, rules: String(x.rules || x.words || "").slice(0, 600) }));
console.log("사고 그룹", JSON.stringify(g));
