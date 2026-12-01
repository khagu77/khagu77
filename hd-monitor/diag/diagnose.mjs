// 점검(읽기 전용): 확장 1.6.2가 남긴 뽐뿌 게시판 목록 모양
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getState } = await import("./src/db.js");
const runs = (await getState("ext_runs")).items || [];
console.log("R", runs[0]?.at?.toDate?.().toISOString(), runs[0]?.client);
const d = await getState("ext_debug_rows");
console.log("AT", d.at?.toDate?.().toISOString());
for (const r of d.rows || []) { console.log("BOARD", r.board, r.stat); console.log("HTML", r.html); }
