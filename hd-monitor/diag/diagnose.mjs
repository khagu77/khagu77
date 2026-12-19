// 설정 변경(사용자 요청) — 인스타 유출 감시 계정에 @autohausmag 추가 (볼 수 있을 때만 · 토큰 값은 출력 안 함)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { SETTINGS_REF, getSecrets } = await import("./src/db.js");
const { parseAccounts } = await import("./src/collectors/instagram.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const sec = await getSecrets();
const u = "autohausmag";
const j = await (await fetch(`https://graph.facebook.com/${sec.igUserId}?${new URLSearchParams({ fields: `business_discovery.username(${u}){username,followers_count,media_count,media.limit(5){caption,timestamp}}`, access_token: sec.igToken })}`)).json();
if (j.error) { console.log(" R 확인 실패", j.error.code, String(j.error.message).slice(0, 160)); process.exit(0); }
const bd = j.business_discovery || {};
console.log(" R 확인", bd.username, "팔로워", bd.followers_count, "게시물", bd.media_count);
for (const m of bd.media?.data || []) console.log(" R  ", m.timestamp, String(m.caption || "").replace(/\s+/g, " ").slice(0, 70));
const s = (await SETTINGS_REF().get()).data() || {};
const ig = s.instagram || {};
const cur = parseAccounts(ig.watchAccounts);
console.log(" R 기존", cur.length, "곳", JSON.stringify(cur));
if (cur.includes(u)) { console.log(" R 이미 있음"); process.exit(0); }
const next = [String(ig.watchAccounts || "").trim(), `@${u}`].filter(Boolean).join("\n");
await saveTracked({ instagram: { ...ig, watchAccounts: next } }, "관리자 (사용자 요청)");
console.log(" R 저장", parseAccounts(next).length, "곳", JSON.stringify(parseAccounts(next)));
