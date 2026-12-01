// 1회: 카톡 발송 제외어에 '차량 화재가 아닌 소방·행정 홍보 기사' 문구 추가 (저장은 그대로 · 알림만 안 보냄)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const ADD = ["화재*표창", "화재*유공", "화재*감사장", "화재*포상", "화재*감시체계", "화재*감시 시스템", "화재*안전망", "화재*대응체계", "화재*대응 체계", "화재*관제", "화재*인공지능", "화재*AI", "화재*소방차*도입", "화재*소방 특장차", "화재*특장차", "화재*소형 소방차", "화재*소방장비", "화재*합동훈련", "화재*훈련", "화재*캠페인", "화재*예방 교육", "화재*예방교육", "화재*업무협약", "화재*MOU", "화재*제련소", "자동차연구원*화재", "연구원*시험동*화재", "실험실*화재"];
const s = await getSettings(true);
let g = (s.keywordGroups || []).find((x) => x.role === "noalert");
const groups = [...(s.keywordGroups || [])];
if (!g) { g = { id: "noalert", name: "카톡 발송 제외어 (저장은 하고 알림만 안 보냄)", role: "noalert", collect: false, issue: false, alert: false, requireTarget: false, rules: "" }; groups.push(g); }
const have = new Set(String(g.rules || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim().toLowerCase()).filter(Boolean));
const add = ADD.filter((x) => !have.has(x.toLowerCase()));
console.log("기존 제외어:", String(g.rules || "").slice(0, 300));
console.log("추가:", add.join(" + "));
const next = groups.map((x) => (x === g ? { ...x, rules: [String(x.rules || "").trim(), ...add].filter(Boolean).join(" + ") } : x));
if (add.length) console.log(JSON.stringify(await saveTracked({ keywordGroups: next }, "자동: 화재 홍보 기사 카톡 제외")));
