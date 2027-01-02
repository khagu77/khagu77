// 점검(읽기 전용): 유튜브 분석 시스템 rules284 시작 실패 오류 전문
const { GoogleAuth } = await import("google-auth-library");
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: ["projects/linesquare--monitor"], filter: `resource.labels.revision_name="hyundai-youtube-monitor-rules284" AND severity>=ERROR`, orderBy: "timestamp desc", pageSize: 20 } });
for (const e of r.data.entries || []) { const t = String(e.textPayload || JSON.stringify(e.jsonPayload || "")); const lines = t.split("\n"); console.log(" R 오류", e.timestamp, "|", lines.slice(-6).join(" ⏎ ").slice(0, 700)); }
console.log(" R 끝");
