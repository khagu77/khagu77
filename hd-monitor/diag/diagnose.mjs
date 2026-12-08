// 점검(읽기 전용): 수집 글 AI 성향 분석이 도는지 — 상태 · 최근 24시간 성향 판정 주체 · 대기 중인 규칙 성향 글
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState, getSettings } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const s = await getSettings();
console.log(" R ai설정", JSON.stringify(s.ai || {}).slice(0, 500));
const st = await getState("ai");
console.log(" R state ai", JSON.stringify({ ...st, lastAt: kst(st.lastAt), geminiBlockedUntil: kst(st.geminiBlockedUntil), lastErr: st.lastErr && `${kst(st.lastErr.at)} ${st.lastErr.msg}` }).slice(0, 600));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 864e5)).select("collectedAt", "sentimentBy", "isIssue", "manualGarbage", "channel").get();
const by = {};
for (const d of snap.docs) { const p = d.data(); if (!p.isIssue || p.manualGarbage) continue; const h = kst(p.collectedAt).slice(0, 8) + "시"; (by[h] ??= {}); by[h][p.sentimentBy || "?"] = (by[h][p.sentimentBy || "?"] || 0) + 1; }
for (const [h, v] of Object.entries(by).sort()) console.log(" R", h, JSON.stringify(v));
const chans = s.ai?.autoChannels?.length ? s.ai.autoChannels : ["news", "cafe", "blog", "youtube", "instagram", "bobae", "clien", "ppomppu"];
const q = await db.collection("posts").where("sentimentBy", "==", "rule").where("isIssue", "==", true).where("channel", "in", chans.slice(0, 10)).where("collectedAt", ">=", new Date(Date.now() - 31 * 864e5)).orderBy("collectedAt", "desc").limit(300).select("collectedAt").get().catch((e) => { console.log(" R 대기 쿼리 오류", e.message.slice(0, 200)); return { size: -1, docs: [] }; });
console.log(" R 대기(규칙 성향 이슈 글, 최대 300)", q.size, "가장 최근", kst(q.docs[0]?.data().collectedAt), "가장 오래", kst(q.docs.at(-1)?.data().collectedAt));
