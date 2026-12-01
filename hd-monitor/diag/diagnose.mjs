// 1회: 여론·비판 규칙 다듬기 (분위기·쓰레기통·…으로 비용 같은 엉뚱한 겹침 빼기) → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const DROP = new Set(["로비", "과장", "후진", "기술*없", "위기", "쓰레기", "바가지", "불만"]);
const ADD = ["위기*!분위기", "쓰레기*!쓰레기통*!음식물*!수거", "바가지*!절연", "기술이 없", "기술력이 없", "과장 광고", "과장광고", "불만*!불만족", "불만 폭주", "불만 속출"];
const DROP_ALL = new Set(["아쉽", "아쉬운", "아쉬움", "안 사", "안사요", "막는 이유", "막는이유"]); // 블로그 홍보글('없으면 아쉬운 옵션', '안 사면 후회') 때문에 전 채널 그룹에선 뺌
const fix = (rules, all) => [...String(rules).split(/\s*\+\s*/).filter((r) => r && !DROP.has(r) && !(all && DROP_ALL.has(r))), ...ADD].filter((x, i, a) => a.indexOf(x) === i).join(" + ");
const groups = (s.keywordGroups || []).map((g) => (g.id === "yt_opinion" ? { ...g, rules: fix(g.rules, false) } : g.id === "opinion" ? { ...g, rules: fix(g.rules, true) } : g));
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 여론·비판 규칙 다듬기")));
console.log(JSON.stringify(await reclassifyRange(31)));
const snap = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 7 * 86400e3)).get();
const l = snap.docs.map((d) => d.data()).filter((p) => (p.kwGroups || []).some((g) => g === "opinion" || g === "yt_opinion"));
console.log("여론·비판 7일", l.length, JSON.stringify(l.reduce((a, p) => ((a[p.channel] = (a[p.channel] || 0) + 1), a), {})));
const only = l.filter((p) => (p.kwGroups || []).every((g) => g === "opinion" || g === "yt_opinion" || g === "fav_target"));
console.log("여론·비판으로만 이슈 된 글", only.length);
for (const p of only.filter((p) => p.channel === "blog" || p.channel === "cafe").slice(0, 60)) console.log("O", p.channel, "|", p.title, "|", (p.kw || []).join(","));
