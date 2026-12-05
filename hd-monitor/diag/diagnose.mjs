// 점검(읽기 전용): 블로그 이슈 글 중 증시·주식 글 — 걸린 키워드 그룹
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").where("channel", "==", "blog").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).select("title", "isIssue", "kw", "kwGroups", "targets").get();
const RE = /주가|증시|종목|코스피|코스닥|급등|급락|상한가|하한가|관련주|수혜주|테마주|특징주|시황|목표가|매수|매도|주식|투자의견|외국인|기관|시가총액|배당|실적발표|ETF|공시|장마감|장중|마감시황|증권/;
const iss = qs.docs.map((d) => d.data()).filter((p) => p.isIssue);
const st = iss.filter((p) => RE.test(p.title || ""));
console.log("블로그 이슈", iss.length, "증시 의심", st.length);
const g = {}; for (const p of st) for (const k of p.kwGroups || []) g[k] = (g[k] || 0) + 1; console.log("그룹", JSON.stringify(g));
const kw = {}; for (const p of st) for (const k of p.kw || []) kw[k] = (kw[k] || 0) + 1; console.log("키워드", JSON.stringify(Object.entries(kw).sort((a, b) => b[1] - a[1]).slice(0, 25)));
st.slice(0, 45).forEach((p) => console.log("  ", String(p.title).slice(0, 75), "|", (p.kw || []).slice(0, 3).join(",")));
