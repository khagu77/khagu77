// 1회: 언론·카페·블로그·인스타·유튜브에도 '여론·비판' 이슈 그룹 (제목 + 현대차 단어 25자 안 · 주식 기사 제외 · 카톡 없음 · 부정) → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const groups = [...(s.keywordGroups || [])];
const com = groups.find((g) => g.id === "yt_opinion");
const CH = ["news", "cafe", "blog", "post", "instagram", "youtube"];
const G = { id: "opinion", name: "여론·비판 (언론·동호회·블로그·인스타·유튜브)", role: "issue", collect: false, issue: true, alert: false, requireTarget: true,
  channels: CH, titleOnlyCh: CH, nearTarget: 25, sentiment: "neg",
  except: "주가 + 증시 + 코스피 + 목표주가 + 목표가 + 증권 + 투자의견 + 시가총액 + 외국인 순매도 + 종목",
  rules: String(com.rules).split(/\s*\+\s*/).filter((r) => !["떨어져", "떨어지", "걱정"].includes(r)).join(" + ") };
const i = groups.findIndex((g) => g.id === "opinion");
if (i >= 0) groups[i] = G; else groups.splice(groups.findIndex((g) => g.id === "yt_opinion") + 1, 0, G);
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 전 채널 여론·비판 그룹")));
console.log(JSON.stringify(await reclassifyRange(31)));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 7 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => (p.kwGroups || []).includes("opinion"));
console.log("여론·비판(전 채널) 7일", l.length, JSON.stringify(l.reduce((a, p) => ((a[p.channel] = (a[p.channel] || 0) + 1), a), {})));
for (const p of l.slice(0, 70)) console.log("O", p.channel, "|", p.title, "|", (p.kw || []).join(","), "|", p.sentiment);
