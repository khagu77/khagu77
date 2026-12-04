// 점검(읽기 전용): 네이버판 찾기 — 찾을 목록, 수집 도우미 기록, 찾아서 대기열에 들어간 기사
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const now = Date.now();
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(11, 16);
const f = (await db.doc("state/news_find_queue").get()).data() || {};
const it = f.items || [];
console.log("찾을 목록", it.length, "· 안 물어봄", it.filter((x) => !x.asks).length, "· 1번", it.filter((x) => x.asks === 1).length, "· 2번", it.filter((x) => x.asks === 2).length, "· 3번", it.filter((x) => x.asks >= 3).length);
console.log("목록:", it.slice(-8).map((x) => `[${x.asks}] ${x.q.slice(0, 26)}`).join(" | "));
const r = (await db.doc("state/ext_runs").get()).data() || {};
const runs = r.items || [];
console.log("마지막 보고", runs[0] ? `${kst(runs[0].at.toDate())} (${Math.round((now - runs[0].at.toMillis()) / 60e3)}분 전) ${runs[0].client}` : "없음");
let tried = 0, found = 0;
for (const x of runs) for (const l of x.log || []) { const m = l.match(/네이버판 찾기 (\d+)건 · 찾음 (\d+)건/); if (m) { tried += +m[1]; found += +m[2]; console.log("FINDLOG", kst(x.at.toDate()), l); } }
console.log("최근 보고 30회 합계: 찾기", tried, "· 찾음", found);
const q = (await db.doc("state/news_cmt_queue").get()).data() || {};
const recent = (q.items || []).filter((x) => now - x.at < 3 * 3600e3);
const snaps = recent.length ? await db.getAll(...recent.map((x) => db.doc(`posts/${x.id}`)), { fieldMask: ["url", "title", "comments"] }) : [];
const via = snaps.filter((s) => s.exists && !/n\.news\.naver\.com/.test(s.data().url || ""));
console.log("최근 3시간 대기열", snaps.length, "· 네이버판 찾기로 들어온 것", via.length);
for (const s of via.slice(0, 10)) console.log("FOUND", s.data().comments ?? "-", String(s.data().title).slice(0, 40));
