// 점검(읽기 전용) — 같은 사고 기사에서 '넥쏘'를 빌려 온 원인
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { getState } = await import("./src/db.js");

const st = await getState("alert_recent");
const cr = (st.crashes || []).filter((x) => x.m === "넥쏘" || (x.w || []).some((w) => /국회|분신|대법원장/.test(w)));
for (const x of cr) console.log(" R", JSON.stringify({ w: x.w, k: x.k, m: x.m, pm: x.pm, u: x.u, at: new Date(x.at).toISOString() }));
console.log(" R n", (st.crashes || []).length);
