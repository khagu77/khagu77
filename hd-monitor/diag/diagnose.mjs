// 1회: 차량 화재 그룹에 '불'로만 쓴 제목(화물차서 불·트럭 불·배터리서 불 등) 추가 → 최근 3일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const NOT = "*!불법*!불편*!불만*!불량*!불황*!불티*!불신*!불가*!불안";
const ADD = ["차서 불", "차량서 불", "차에서 불", "트럭서 불", "화물차서 불", "버스서 불", "승용차서 불", "택시서 불", "승합차서 불", "배터리서 불", "전기차서 불", "SUV서 불",
  `트럭 불${NOT}`, `화물차 불${NOT}`, `버스 불${NOT}`, `승용차 불${NOT}`, `차량 불${NOT}`, `전기차 불${NOT}`,
  "차량~불에 타", "트럭~불에 타", "버스~불에 타", "트럭~전소", "버스~전소", "화물차~전소", "승용차~전소", "트럭~불길", "화물차~불길", "버스~불길"];
const s = await getSettings(true);
const groups = (s.keywordGroups || []).map((g) => {
  if (g.id === "accident") { const have = String(g.rules).split(/\s*\+\s*/); return { ...g, rules: [...have, ...ADD.filter((x) => !have.includes(x))].join(" + ") }; }
  if (g.id === "acc_collect") { const have = String(g.rules).split(/\s*\+\s*/); return { ...g, rules: [...have, ...["화물차 불", "트럭 불", "차량서 불"].filter((x) => !have.includes(x))].join(" + ") }; }
  return g;
});
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 차량 화재 '불' 제목")));
console.log(JSON.stringify(await reclassifyRange(3)));
const { db } = await import("./src/db.js");
const snap = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", new Date(Date.now() - 3 * 86400e3)).select("title", "isIssue", "kw").get();
for (const p of snap.docs.map((d) => d.data()).filter((p) => /서 불|트럭 불|화물차서|배터리서 불/.test(p.title)).slice(0, 12)) console.log("F", p.isIssue ? "이슈" : "가비지", "|", p.title.slice(0, 50), "|", (p.kw || []).join(","));
