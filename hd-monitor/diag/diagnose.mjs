// 1회 정리: 네이버 포스트(2025-04 서비스 종료) 걷어내기 — 카테고리 채널에서 post 제거, '블로그·포스트' → '블로그', 수집 설정의 post 제거
import { initializeApp } from "firebase-admin/app";
import { FieldValue } from "firebase-admin/firestore";
initializeApp();
const { db } = await import("./src/db.js");
const ref = db.doc("settings/main");
const s = (await ref.get()).data() || {};
const cats = (s.categories || []).map((c) => ({ ...c, channels: (c.channels || []).filter((x) => x !== "post"), ...(c.name === "블로그·포스트" ? { name: "블로그" } : {}) }));
const upd = { categories: cats };
if (s.collect?.naver && "post" in s.collect.naver) upd["collect.naver.post"] = FieldValue.delete();
await ref.update(upd);
console.log("정리 완료:", cats.map((c) => `${c.id}:${c.name}[${(c.channels || []).join(",")}]`).join(" · "), "| collect.naver.post 삭제:", "collect.naver.post" in upd);
