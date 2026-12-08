// 신차 발표·엠바고 해제처럼 한 차종 기사가 갑자기 몰리면 → 그 차종을 6시간 동안 5분마다 Google 뉴스에서 따로 검색
//  (검색어가 180개 넘어 차례로 돌면 같은 검색어가 30분 넘게 한 번이라 '더 뉴 싼타페' 기사가 늦게 들어오던 문제)
import { getState, setState } from "./db.js";
import { modelOf } from "./classify.js";

const WIN = 2 * 3600e3; // 최근 2시간 기사 수로 판단
const HOLD = 6 * 3600e3; // 몰린 차종은 6시간 동안 자주 검색
const MIN = 4; // 2시간에 새 언론 기사 4건 이상이면 '몰림'
const MAX = 5; // 한 번에 최대 5개 차종 (Google 검색 1번에 묶음)

const base = (m) => String(m || "").replace(/\(.*?\)/g, "").trim().split(/\s+/)[0];

export async function updateHot(created, log = []) {
  const now = Date.now();
  const ms = created.filter((p) => p.channel === "news" && !p.excluded).map((p) => base(modelOf(p))).filter((m) => m && m.length >= 2 && m !== "차종");
  if (!ms.length) return;
  const st = await getState("hot_models");
  const hits = (st.hits || []).filter((x) => now - x.at < WIN);
  for (const m of ms) hits.push({ m, at: now });
  const cnt = {};
  for (const x of hits) cnt[x.m] = (cnt[x.m] || 0) + 1;
  const hot = Object.fromEntries(Object.entries(st.hot || {}).filter(([, until]) => until > now));
  const fresh = [];
  for (const [m, n] of Object.entries(cnt).sort((a, b) => b[1] - a[1])) {
    if (n < MIN) break;
    if (!hot[m]) fresh.push(`${m}(${n}건)`);
    hot[m] = now + HOLD;
  }
  const keep = Object.entries(hot).sort((a, b) => (cnt[b[0]] || 0) - (cnt[a[0]] || 0)).slice(0, MAX);
  if (fresh.length) log.push(`기사 몰린 차종 → 6시간 동안 5분마다 따로 검색: ${fresh.join(", ")}`);
  await setState("hot_models", { hits: hits.slice(-400), hot: Object.fromEntries(keep) });
}

export async function hotModels() {
  const now = Date.now();
  return Object.entries((await getState("hot_models")).hot || {}).filter(([, until]) => until > now).map(([m]) => m).slice(0, MAX);
}
