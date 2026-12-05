// 1회(사용자 승인): 배포 이미지 저장소 자동 정리 — 7일 지난 옛 이미지 삭제 · 이미지 종류별 최신 3개는 항상 남김
import { GoogleAuth } from "google-auth-library";
const P = "linesquare--monitor", L = "asia-northeast3";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const H = { Authorization: `Bearer ${(await (await auth.getClient()).getAccessToken()).token}`, "Content-Type": "application/json" };
const policies = {
  "delete-old": { id: "delete-old", action: "DELETE", condition: { tagState: "ANY", olderThan: `${7 * 86400}s` } },
  "keep-recent": { id: "keep-recent", action: "KEEP", mostRecentVersions: { keepCount: 3 } },
};
for (const repo of ["cloud-run-source-deploy", "gcf-artifacts"]) {
  const url = `https://artifactregistry.googleapis.com/v1/projects/${P}/locations/${L}/repositories/${repo}`;
  const r = await fetch(`${url}?updateMask=cleanupPolicies,cleanupPolicyDryRun`, { method: "PATCH", headers: H, body: JSON.stringify({ cleanupPolicies: policies, cleanupPolicyDryRun: false }) });
  const j = await r.json();
  console.log("R", repo, r.status, r.ok ? `정리 규칙 ${Object.keys(j.cleanupPolicies || {}).join(",")} · 시험모드 ${j.cleanupPolicyDryRun ? "켜짐" : "꺼짐"} · 현재 ${Math.round(Number(j.sizeBytes || 0) / 1e6)}MB` : JSON.stringify(j.error || j).slice(0, 300));
}
