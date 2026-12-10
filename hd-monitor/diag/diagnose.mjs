// 사용자 승인: 현대차 관련 기본어(target 그룹)에 상용차(버스·트럭) 단어 추가
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const ADD = ["유니버스*버스", "현대*유니버스", "일렉시티", "쏠라티", "뉴파워트럭", "슈퍼에어로시티", "카운티*일렉트릭", "현대*ST1", "현대*버스", "현대*트럭"];
const ref = db.doc("settings/main");
const s = (await ref.get()).data() || {};
const gs = s.keywordGroups || [];
const g = gs.find((x) => x.role === "target");
if (!g) { console.log(" R no target group"); process.exit(0); }
const cur = String(g.rules || "").split(/\s*\+\s*/).map((x) => x.trim()).filter(Boolean);
const low = new Set(cur.map((x) => x.toLowerCase().replace(/\s+/g, "")));
const add = ADD.filter((x) => !low.has(x.toLowerCase().replace(/\s+/g, "")));
console.log(" R before", cur.length, "add", JSON.stringify(add));
if (add.length) { g.rules = [...cur, ...add].join(" + "); await ref.set({ keywordGroups: gs, lastEditBy: "자동(상용차 기본어 추가)" }, { merge: true }); }
console.log(" R after", String(g.rules).split(" + ").length);
