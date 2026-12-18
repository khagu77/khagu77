// 유튜브 분석 시스템(linesquare--monitor.web.app)과 동기화 — 그 시스템이 수집한 영상 중 우리에게 없는 것을 가져와 저장
//  그 시스템의 DB 백업(Cloud Storage · 같은 서울 리전)을 읽기 전용으로 내려받아 봄 — 그 시스템 자체에는 손대지 않음
import { createWriteStream, rmSync, statSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { getStorage } from "firebase-admin/storage";
import { db, getSettings, getSecrets, getState, setState, Timestamp } from "./db.js";
import { buildContext } from "./classify.js";
import { hash, canonicalUrl } from "./util.js";

const BUCKET = "linesquare--monitor-db-backups94";
const OBJECT = "state/monitor.db";
const FILE = "/tmp/ytsys.db";
const WINDOW_H = 72; // 최근 3일 수집분을 확인
const VID_RE = /^[A-Za-z0-9_-]{11}$/;

export const vidOf = (s) => {
  const m = String(s || "").match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : VID_RE.test(String(s || "")) ? String(s) : null;
};
// '2026-12-17'처럼 날짜만 있으면 한국 시각 0시로
export const ytsDate = (s) => {
  const t = String(s || "").trim();
  if (!t) return null;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t}T00:00:00+09:00` : t);
  return isNaN(d) ? null : d;
};

// 그 시스템 DB의 시각은 '2026-12-18T10:12:29+09:00' 꼴 문자열 → 같은 꼴로 비교
export const kstIso = (ms) => new Date(ms + 9 * 3600e3).toISOString().replace("Z", "+09:00");

// 그 시스템의 행(collection_items · videos) → 우리 수집 항목
export function ytsItem(row, desc = "") {
  const vid = vidOf(row.video_id) || vidOf(row.url);
  if (!vid || !row.title) return null;
  return {
    channel: "youtube",
    title: String(row.title),
    desc: String(desc || ""),
    url: `https://www.youtube.com/watch?v=${vid}`,
    source: String(row.channel_name || row.channel || ""),
    sourceId: String(row.channel_id || ""),
    postedAt: ytsDate(row.published_at),
    thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
    vid,
    via: "yt:sys",
    ytSys: true,
  };
}

// 내려받은 DB에서 최근 영상 목록 (영상 ID 기준 중복 제거)
export function readRecent(dbx, sinceIso) {
  const out = new Map();
  const items = dbx.prepare("select video_id, url, title, channel_name, channel_id, published_at from collection_items where collected_at >= ?").all(sinceIso);
  let videos = [];
  try { videos = dbx.prepare("select video_id, url, title, channel, published_at from videos where requested_at >= ?").all(sinceIso); } catch {}
  for (const r of [...items, ...videos]) {
    const vid = vidOf(r.video_id) || vidOf(r.url);
    if (vid && !out.has(vid)) out.set(vid, r);
  }
  const desc = new Map();
  try {
    for (const r of dbx.prepare("select video_id, data_json from collection_metadata72").all()) {
      try { const d = JSON.parse(r.data_json); const s = d?.snippet?.description || d?.description; if (s) desc.set(r.video_id, String(s)); } catch {}
    }
  } catch {}
  return [...out].map(([vid, r]) => ytsItem({ ...r, video_id: vid }, desc.get(vid))).filter(Boolean);
}

export async function runYtSync() {
  const started = Date.now();
  const log = [];
  const st = await getState("yt_sync");
  const seen = Object.fromEntries(Object.entries(st.seen || {}).filter(([, t]) => t > started - 7 * 86400e3));
  let found = 0, fresh = [], created = [];
  try {
    await pipeline(getStorage().bucket(BUCKET).file(OBJECT).createReadStream(), createWriteStream(FILE));
    const mb = Math.round(statSync(FILE).size / 1048576);
    const { DatabaseSync } = await import("node:sqlite");
    const dbx = new DatabaseSync(FILE, { readOnly: true });
    let items;
    try { items = readRecent(dbx, kstIso(started - WINDOW_H * 3600e3)); } finally { dbx.close(); }
    rmSync(FILE, { force: true });
    found = items.length;
    const todo = items.filter((it) => !seen[it.vid]);
    // 우리에게 이미 있는 영상 (글 ID = 주소의 해시)
    const refs = todo.map((it) => db.doc(`posts/${hash(canonicalUrl(it.url))}`));
    const snaps = refs.length ? await db.getAll(...refs, { fieldMask: ["url"] }) : [];
    fresh = todo.filter((_, i) => !snaps[i].exists);
    if (fresh.length) {
      const settings = await getSettings(true);
      const secrets = await getSecrets();
      const ctx = buildContext(settings);
      const yt = await import("./collectors/youtube.js");
      await yt.markShorts(fresh).catch(() => {});
      await yt.addVideoStats(fresh, secrets).catch((e) => log.push(`유튜브 통계: ${e.message}`.slice(0, 100)));
      await (await import("./revealed.js")).loadRevealed();
      const { ingestAndAlert } = await import("./collect.js");
      created = await ingestAndAlert(fresh, { ctx, settings, secrets, log });
    }
    // 저장이 실패하면 다음 회차에 다시 시도
    if (!log.some((l) => /저장\/알림 오류/.test(l))) for (const it of todo) seen[it.vid] = started;
    log.unshift(`DB ${mb}MB · 최근 ${WINDOW_H}시간 ${found}개 · 새로 확인 ${todo.length} · 우리에게 없음 ${fresh.length} · 저장 ${created.length}`);
  } catch (e) {
    rmSync(FILE, { force: true });
    log.push(`오류: ${e.message}`.slice(0, 200));
  }
  const run = { at: Timestamp.now(), ms: Date.now() - started, found, missing: fresh.length, created: created.length, vids: fresh.map((x) => x.vid).slice(0, 30), log: log.slice(0, 20) };
  await setState("yt_sync", { seen, last: run, runs: [run, ...(st.runs || [])].slice(0, 20) });
  return run;
}
