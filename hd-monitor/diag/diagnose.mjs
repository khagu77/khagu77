// 설정 변경(사용자 요청) — 변경 기록의 'Claude (사용자 요청)' 표기를 '관리자 (사용자 요청)'으로
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, SETTINGS_REF } = await import("./src/db.js");
const OLD = "Claude (사용자 요청)", NEW = "관리자 (사용자 요청)";
const h = await db.collection("settingsHistory").where("by", "==", OLD).get();
await Promise.all(h.docs.map((d) => d.ref.update({ by: NEW })));
console.log(" R 기록 고침", h.size);
const s = (await SETTINGS_REF().get()).data() || {};
if (s.lastEditBy === OLD) { await SETTINGS_REF().update({ lastEditBy: NEW }); console.log(" R lastEditBy 고침"); } else console.log(" R lastEditBy", s.lastEditBy);
