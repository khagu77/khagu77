// 설정 변경(사용자 승인) — 인스타 감시 계정에 @jobless_kim 추가 (볼 수 있을 때만 · 토큰 값은 출력 안 함)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { SETTINGS_REF, getSecrets, getSettings } = await import("./src/db.js");
const { parseAccounts } = await import("./src/collectors/instagram.js");
const sec = await getSecrets();
console.log(" R 연결", sec.igUsername, "| 만료", sec.igTokenExp ? new Date(sec.igTokenExp).toISOString().slice(0, 10) : "-");
const pm = await (await fetch(`https://graph.facebook.com/me/permissions?${new URLSearchParams({ access_token: sec.igToken })}`)).json();
console.log(" R 권한", (pm.data || []).map((x) => `${x.permission}:${x.status}`).join(", "), pm.error ? pm.error.message : "");
const st0 = (await SETTINGS_REF().get()).data() || {}; console.log(" R 구성ID", st0.metaConfigId ? "있음" : "없음", "| sec", sec.metaConfigId ? "있음" : "없음");
const u = "jobless_kim";
const j = await (await fetch(`https://graph.facebook.com/${sec.igUserId}?${new URLSearchParams({ fields: `business_discovery.username(${u}){username,followers_count,media_count,media.limit(5){caption,timestamp}}`, access_token: sec.igToken })}`)).json();
if (j.error) { console.log(" R 확인 실패", j.error.code, String(j.error.message).slice(0, 160)); process.exit(0); }
const bd = j.business_discovery || {};
console.log(" R 확인", bd.username, "팔로워", bd.followers_count, "게시물", bd.media_count);
for (const m of bd.media?.data || []) console.log(" R  ", m.timestamp, String(m.caption || "").replace(/\s+/g, " ").slice(0, 70));
const s = (await SETTINGS_REF().get()).data() || {};
const ig = s.instagram || {};
if (parseAccounts(ig.watchAccounts).includes(u)) { console.log(" R 이미 있음"); process.exit(0); }
const next = [String(ig.watchAccounts || "").trim(), `@${u}`].filter(Boolean).join("\n");
await SETTINGS_REF().set({ instagram: { ...ig, watchAccounts: next }, lastEditBy: "관리자 (사용자 요청)" }, { merge: true });
await getSettings(true);
console.log(" R 저장", JSON.stringify(parseAccounts(next)));
