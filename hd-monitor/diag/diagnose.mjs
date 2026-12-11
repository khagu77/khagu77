// 점검(읽기 전용) — 공장 협착 사고 글 수집 여부 · 인스타 설정 · 산재 관련 키워드
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db, SETTINGS_REF, getState } = await import("./src/db.js");
const s = (await SETTINGS_REF().get()).data() || {};
const ig = s.instagram || {};
console.log(" R ig on", ig.on, "| tags", String(ig.hashtags || "").slice(0, 400), "| watch", String(ig.watchAccounts || "").slice(0, 300));
const st = await getState("instagram"); console.log(" R ig auto", Object.keys(st.auto || {}).join(","));
const W = /협착|끼임|끼여|산재|산업\s*재해|중대\s*재해|공장|작업자|근로자|노동자|의식\s*불명|중상/;
for (const g of s.keywordGroups || []) { const hit = String(g.rules || "").split(/\s*\+\s*|\n/).filter((r) => W.test(r)); console.log(" R grp", g.id, g.name, `collect:${g.collect} issue:${g.issue} alert:${g.alert} reqT:${g.requireTarget}`, "|", hit.join(" , ").slice(0, 300)); }
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 30 * 3600e3)).select("title", "channel", "source", "isIssue", "alert", "alerted", "kwGroups", "targets", "issues", "via", "query").get();
let n = 0; for (const d of snap.docs) { const p = d.data(); if (!/울산.{0,4}공장|협착|끼임 사고|작업자.*의식/.test(p.title || "")) continue; n++;
  if (n <= 25) console.log(" R post", p.channel, p.via, "|", String(p.title).slice(0, 60), "| issue", p.isIssue, "alert", p.alert, "alerted", p.alerted, "| g", (p.kwGroups || []).join(","), "| iss", JSON.stringify(p.issues || []).slice(0, 120)); }
console.log(" R posts", snap.size, "match", n);
