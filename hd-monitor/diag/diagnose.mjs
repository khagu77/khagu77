// 1회: 사고·화재 그룹 — 산불 예외어가 있어도 최초 발화가 차량이면 이슈 (예외 무시 조건) → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const UNLESS = ["차량 화재로", "차량화재로", "차량 화재가*번", "차량 화재*번져", "차량 화재*옮겨", "차량 화재*확산", "차량에서 불", "차에서 불", "자동차에서 불", "트럭에서 불", "버스에서 불", "차량에서 발화", "차량에서 시작", "차량 발화", "차량 불씨", "차량 화재 원인", "주행 중 불", "주행중 불", "엔진룸에서 불", "차량에서 난 불", "차에서 난 불"].join(" + ");
const IDS = ["accident", "acc_sudden", "acc_crash", "yt_accident"];
const groups = (s.keywordGroups || []).map((g) => (IDS.includes(g.id) ? { ...g, exceptUnless: UNLESS } : g));
console.log("적용", groups.filter((g) => IDS.includes(g.id)).map((g) => g.id).join(","));
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 산불이어도 차량 최초 발화면 이슈")));
console.log(JSON.stringify(await reclassifyRange(31)));
