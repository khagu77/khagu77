// 점검(읽기 전용): 오늘 오전 차량 돌진 기사(654/0000215531) 수집·알림 여부 · AI 분석 진행
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toDate ? t.toDate() : new Date(t)).getTime() + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const urls = ["https://n.news.naver.com/mnews/article/654/0000215531?sid=102", "https://n.news.naver.com/mnews/article/654/0000215531", "https://n.news.naver.com/article/654/0000215531?sid=102", "https://n.news.naver.com/article/654/0000215531"];
for (const u of urls) { const q = await db.collection("posts").where("url", "==", u).get(); for (const d of q.docs) { const p = d.data(); console.log(" R 찾음", u, JSON.stringify({ title: p.title, src: p.source, time: kst(p.time), col: kst(p.collectedAt), isIssue: p.isIssue, alert: p.alert, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, alerted: p.alerted, dupOf: p.dupOf, garbage: p.manualGarbage, aiAlert: p.aiAlert })); } }
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 14 * 3600e3)).select("title", "channel", "source", "url", "collectedAt", "time", "isIssue", "alert", "alerted", "kwGroups", "dupOf", "aiAlert", "desc").get();
for (const d of snap.docs) { const p = d.data(); if (/654\/0000215531|돌진/.test(`${p.url} ${p.title}`)) console.log(" R 돌진글", kst(p.time), "수집", kst(p.collectedAt), p.channel, p.source, "| issue", p.isIssue, "alert", p.alert, "alerted", p.alerted, "dup", p.dupOf || "", "ai", JSON.stringify(p.aiAlert || ""), JSON.stringify(p.kwGroups), "|", p.title, "|", p.url); }
const runs = (await getState("runs")).items || [];
for (const r of runs) for (const l of r.log || []) if (/알림|돌진|AI/.test(l)) console.log(" R log", kst(r.at), String(l).slice(0, 220));
const st = await getState("ai");
console.log(" R state ai", JSON.stringify({ ...st, lastAt: kst(st.lastAt), lastErr: st.lastErr && `${kst(st.lastErr.at)} ${st.lastErr.msg}` }).slice(0, 500));
