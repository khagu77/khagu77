// 점검(읽기 전용): 아반떼N 인스타 릴스가 유출로 안 잡힌 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { isLeak } = await import("./src/alerts.js");
const L = await import("./src/leak.js");
for (const u of ["https://www.instagram.com/reel/Dg_YF8_SCfH/", "https://www.instagram.com/reel/Dgcok_7uu09/"]) {
  const q = await db.collection("posts").where("url", "==", u).get();
  for (const d of q.docs) { const p = d.data(); const t = `${p.title || ""} ${p.desc || ""}`;
    console.log(" R", u.slice(-12), "leak", isLeak(p), "raw", L.LEAK_STRONG.test(t), "new", L.LEAK_NEW.test(t), "show", L.LEAK_SHOW.test(t), "not", (t.match(L.LEAK_NOT) || [""])[0], "launched", (t.match(L.LEAK_LAUNCHED) || [""])[0], "revealed", L.revealedText(t), "alert", p.alert, "alerted", p.alerted, "noAlert", JSON.stringify(p.noAlert || []), "src", p.source);
    console.log(" R  desc", String(p.descFull || p.desc || "").replace(/\s+/g, " ").slice(0, 700)); }
}
