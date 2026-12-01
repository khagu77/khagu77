// 1회: 커뮤니티(보배·클리앙·뽐뿌) '여론·비판' 이슈 그룹 추가 (현대차 단어 + 비판 표현 · 카톡 알림 없음) → 31일 다시 분류
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked, reclassifyRange } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const groups = [...(s.keywordGroups || [])];
const base = groups.find((g) => g.id === "yt_cs") || {};
const G = { ...base, id: "yt_opinion", name: "[커뮤니티] 여론·비판", role: "issue", collect: false, issue: true, alert: false, requireTarget: true,
  channels: ["bobae", "clien", "ppomppu"], rules: "정신 차려 + 정신차려 + 정신 못 차 + 정신못차 + 말아 먹 + 말아먹 + 볼품 없 + 볼품없 + 상품성*없 + 실망 + 망했 + 망할 + 망해 + 망하는 + 답이 없 + 답없 + 노답 + 최악 + 욕먹 + 욕 먹 + 욕을 먹 + 비판 + 논란 + 불만 + 어이없 + 황당 + 호구 + 내수차별 + 내수 차별 + 역차별 + 배신 + 양아치 + 뒤통수 + 갑질 + 꼼수 + 폭리 + 바가지 + 가격*인상 + 안 살수록 + 안살수록 + 안 사 + 안사요 + 안 삽니다 + 탈현대 + 다시는*안 + 한국에*팔아야 + 한국엔*안 팔 + 국내*차별 + 왜 이 모양 + 이 모양 + 한심 + 개판 + 엉망 + 수준*떨어 + 수준이*낮 + 실력*없 + 기술*없 + 기술력*부족 + 뒤처 + 뒤쳐 + 도태 + 후진 + 쓰레기 + 똥차 + 흉기 + 문제점 + 문제가 많 + 문제 많 + 성과가 없 + 성과 없 + 뻥 + 과장 + 빨대 + 특혜 + 로비 + 안타까 + 여전하 + 여전히*문제 + 위기 + 막는 이유 + 막는이유 + 아쉽 + 아쉬운 + 아쉬움 + 걱정 + 거품 + 떨어져 + 떨어지 + 이해가 안 + 이해 안 + 어이가 + 진짜*정신 + 왜 이렇게 + 왜이렇게" };
delete G.except; delete G.context; delete G.contextNear; delete G.alertNoTarget;
const i = groups.findIndex((g) => g.id === "yt_opinion");
if (i >= 0) groups[i] = G; else groups.splice(groups.findIndex((g) => g.id === "yt_cs") + 1, 0, G);
console.log("그룹", JSON.stringify({ ...G, rules: G.rules.slice(0, 120) }));
console.log(JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 커뮤니티 여론·비판 그룹")));
console.log(JSON.stringify(await reclassifyRange(31)));
