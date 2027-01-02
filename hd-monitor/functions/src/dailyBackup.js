// 일일동향 확장의 데일리 DB를 웹 저장소(비공개 버킷)에 그대로 모아 두기 (담당자 요청 2027-01-02)
//  확장이 기록을 저장할 때마다 바뀐 것만 올림: 수집 기록(dailyDb)·PPT 최종본·엑셀·RAW·주간·월간 보고 자료·학습 규칙
//  올리는 길: 확장 → [begin] 이 함수가 그 파일 전용 업로드 주소를 만들어 줌 → 확장이 저장소로 바로 올림 (큰 PPT 도 나눠서)
//  같은 내용(지문 sha 같음)이면 다시 올리지 않음 · 나중에 웹 일일동향 화면이 이 저장소를 읽음
import { getStorage } from "firebase-admin/storage";

export const DAILY_BUCKET = "linesquare--monitor-daily";
const MAX_SIZE = 500 * 1024 * 1024;

// 올릴 자리: local/… (크롬 저장소) · idb/… (PPT·엑셀 파일 저장소) — 다른 곳·상위 폴더(..)는 안 됨
export function safePath(p) {
  const s = String(p || "");
  if (s.length > 400 || !/^(local|idb)\/[^\\\s]+$/.test(s)) return null;
  if (s.split("/").some((x) => x === "" || x === "." || x === "..")) return null;
  return s;
}

const bucket = () => getStorage().bucket(DAILY_BUCKET);

export async function dailyBackup(req = {}, client = "") {
  if (req.op === "begin") {
    const path = safePath(req.path);
    if (!path) throw new Error("올릴 자리가 올바르지 않습니다");
    const size = Number(req.size);
    if (!Number.isFinite(size) || size < 0 || size > MAX_SIZE) throw new Error("파일 크기가 올바르지 않습니다 (500MB 까지)");
    const sha = String(req.sha || "").replace(/[^0-9a-f]/gi, "").slice(0, 64);
    const f = bucket().file(path);
    const [meta] = await f.getMetadata().catch(() => [null]);
    if (meta && sha && meta.metadata?.sha === sha && Number(meta.size) === size) return { same: true };
    const [uri] = await f.createResumableUpload({
      metadata: {
        contentType: /^[\w.+-]+\/[\w.+-]+$/.test(req.type || "") ? req.type : "application/octet-stream",
        metadata: { sha, client: String(client || "").slice(0, 40), at: String(Date.now()) },
      },
    });
    return { uri };
  }
  if (req.op === "status") return backupStatus();
  throw new Error("알 수 없는 요청");
}

// 보관 현황: 파일 수 · 전체 크기 · 마지막으로 올라온 때 · 수집 기록 수
export async function backupStatus() {
  const [files] = await bucket().getFiles({ autoPaginate: true });
  let size = 0, last = 0, runs = 0, ppts = 0;
  for (const f of files) {
    size += Number(f.metadata.size || 0);
    last = Math.max(last, Date.parse(f.metadata.updated || 0) || 0);
    if (f.name.startsWith("local/dailyDb/")) runs++;
    if (f.name.startsWith("idb/dailyPpt:")) ppts++;
  }
  return { files: files.length, size, last, runs, ppts };
}
