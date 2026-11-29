// 점검(읽기 전용): 최근 '다시 분류' 호출 결과와 오류 기록
import { initializeApp, applicationDefault } from "firebase-admin/app";
const P = process.env.GCLOUD_PROJECT;
initializeApp();
const kst = (d) => new Date(new Date(d).getTime() + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const { access_token } = await applicationDefault().getAccessToken();
const q = async (filter, n = 50) => { const r = await fetch("https://logging.googleapis.com/v2/entries:list", { method: "POST", headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ resourceNames: [`projects/${P}`], filter, orderBy: "timestamp desc", pageSize: n }) }); const j = await r.json(); if (!r.ok) console.log("로그 실패", j.error?.message); return j.entries || []; };
const since = new Date(Date.now() - 3 * 3600e3).toISOString();
for (const e of await q(`timestamp>="${since}" AND resource.type="cloud_run_revision" AND resource.labels.service_name="reclassify" AND httpRequest.requestMethod="POST"`, 10)) console.log("호출", kst(e.timestamp), e.httpRequest.status, e.httpRequest.latency || "");
for (const e of await q(`timestamp>="${since}" AND resource.type="cloud_run_revision" AND resource.labels.service_name="reclassify" AND severity>=WARNING`, 15)) console.log("경고", kst(e.timestamp), e.severity, (e.textPayload || JSON.stringify(e.jsonPayload || {})).slice(0, 400));
