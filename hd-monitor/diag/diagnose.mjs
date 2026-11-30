// 1회: 지난 31일 동호회 이슈 글을 닉네임 확인 대기열에 넣음 (크롬 수집 도우미가 6건씩 읽어 옴)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { backfillCafe } = await import("./src/cafeAuthors.js");
console.log("대기열 추가", await backfillCafe(31));
