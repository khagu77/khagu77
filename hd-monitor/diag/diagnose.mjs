// 점검(읽기 전용): 자동 고도화로 성향 사전에 넣은 단어가 지금 사전에 남아 있는지 · 그 단어가 든 최근 글 성향
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { norm } = await import("./src/keywords.js");
const s = await getSettings(true);
const lex = s.lexicon || {};
const list = (v) => (Array.isArray(v) ? v : String(v || "").split(/\s*\+\s*|\n|,/)).map((x) => String(x).trim()).filter(Boolean);
console.log(" R 사전 형태", Object.keys(lex).map((k) => `${k}:${typeof lex[k]}:${list(lex[k]).length}`).join(" "));
const q = await db.collection("kwlog").where("action", "==", "add").get();
const rows = q.docs.map((d) => d.data()).filter((e) => String(e.group || "").startsWith("lexicon:"));
for (const e of rows) { const b = e.group.split(":")[1]; console.log(" R", b, e.word, e.undone ? "되돌림" : list(lex[b]).some((w) => norm(w) === norm(e.word)) ? "적용중" : "없음"); }
const sel = await db.collection("kwlog").where("action", "==", "remove").get();
for (const d of sel.docs) { const e = d.data(); console.log(" R 삭제기록", e.group, e.word, String(e.reason || "").slice(0, 60)); }
