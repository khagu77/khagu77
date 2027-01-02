// 확장 아이콘 → 수집 화면 열기, 매일 정해진 시각 → 자동 수집 화면을 열어 수집 시작
importScripts("defaults.js", "hdbackup.js");
HdBackup.start(); // 데일리 DB 웹 보관 (저장할 때마다 바뀐 것만 시스템 웹 보관함으로)

const APP_URL = chrome.runtime.getURL("app.html");
const ALARM = "daily-collect";
const RETRY = "daily-collect-retry";

// 열려 있는 수집 화면 탭들 (tabs 권한 없이도 확장 자신의 화면은 getContexts 로 찾을 수 있다)
async function appTabs() {
  try {
    const ctxs = await chrome.runtime.getContexts({ contextTypes: ["TAB"] });
    return ctxs.filter((c) => c.tabId >= 0 && String(c.documentUrl || "").startsWith(APP_URL)).map((c) => ({ id: c.tabId, windowId: c.windowId, url: c.documentUrl }));
  } catch {
    return [];
  }
}

async function openApp(auto) {
  const url = auto ? `${APP_URL}?auto=1` : APP_URL;
  const tabs = await appTabs();
  if (!auto && tabs.length) {
    const t = tabs.find((x) => x.url.includes("auto=1")) || tabs[0]; // 자동 수집 탭이 있으면 그쪽으로
    await chrome.tabs.update(t.id, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
    return;
  }
  if (auto) {
    // 지난 자동 수집 탭이 남아 있으면 새 탭을 늘리지 않고 그 탭에서 다시 시작한다
    const old = tabs.find((t) => t.url.includes("auto=1"));
    if (old) {
      await chrome.tabs.update(old.id, { url: `${url}&t=${Date.now()}` });
      return;
    }
    // 담당자가 아이콘으로 띄워 둔 수집 화면이 있으면 새 창 대신 그 화면에서 자동 수집을 시작한다
    // (그 화면에서 수집·PPT 캡처를 하고 있거나 대답이 없으면 건드리지 않고 새로 연다)
    for (const t of tabs) {
      if (await appTabIdle(t.id)) {
        await chrome.tabs.update(t.id, { url: `${url}&t=${Date.now()}` });
        return;
      }
    }
  }
  await chrome.tabs.create({ url: auto ? `${url}&t=${Date.now()}` : url, active: !auto });
}

// 띄워 둔 수집 화면이 지금 쉬고 있는지 (수집·PPT 캡처 중이 아니면 true, 2초 안에 대답이 없으면 false)
async function appTabIdle(tabId) {
  try {
    const res = await Promise.race([
      chrome.runtime.sendMessage({ type: "appIdle?", tabId }),
      new Promise((r) => setTimeout(() => r(null), 2000)),
    ]);
    return !!(res && res.idle);
  } catch {
    return false;
  }
}

// 다른 탭에서 수집이 진행 중인지 (진행 신호가 10분 안에 있었으면)
async function runInProgress() {
  const { runHeartbeat: hb } = await chrome.storage.local.get("runHeartbeat");
  return !!(hb && Date.now() - hb.at < 10 * 60 * 1000 && (await appTabs()).length);
}

chrome.action.onClicked.addListener(() => openApp(false));

function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function nextRunTime(hhmm) {
  const [h, m] = String(hhmm || "06:00").split(":").map(Number);
  const now = new Date();
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0);
  if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1);
  return t.getTime();
}

async function schedule() {
  const s = await loadSettings();
  await chrome.alarms.clear(ALARM);
  if (s.autoRun) chrome.alarms.create(ALARM, { when: nextRunTime(s.autoRunTime) });
}

async function startAutoRun() {
  const { lastAutoRun } = await chrome.storage.local.get("lastAutoRun");
  if (lastAutoRun === todayKey()) return; // 오늘 이미 함
  const s = await loadSettings();
  if (s.workdayReport && !s.collectOnHolidays && !isWorkday(new Date(), s)) return; // 휴일엔 쉬기로 함
  if (await runInProgress()) {
    // 직접 돌리는 수집이 끝날 때까지 10분마다 다시 확인 (정오까지)
    if (new Date().getHours() < 12) chrome.alarms.create(RETRY, { delayInMinutes: 10 });
    return;
  }
  await chrome.storage.local.set({ lastAutoRun: todayKey() });
  await openApp(true);
}

// 정해진 시각에 PC 가 꺼져 있었으면, 그날 정오 전에 크롬이 켜질 때 한 번 실행
async function catchUp() {
  const s = await loadSettings();
  if (!s.autoRun) return;
  const [h, m] = String(s.autoRunTime || "06:00").split(":").map(Number);
  const now = new Date();
  const runAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  if (now >= runAt && now.getHours() < 12) await startAutoRun();
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === RETRY) {
    const s = await loadSettings();
    if (s.autoRun) await startAutoRun();
    return;
  }
  if (alarm.name !== ALARM) return;
  await schedule(); // 다음 날 예약
  const s = await loadSettings();
  if (s.autoRun) await startAutoRun();
});

chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(async () => {
  await schedule();
  await catchUp();
});
chrome.storage.onChanged.addListener((changes) => {
  if (changes.settings) schedule();
});

// 수집 감시: 진행 신호가 5분 넘게 없으면(크롬이 뒤쪽 탭을 얼렸거나 맥이 잠들었다 깬 경우) 수집 탭을 앞으로 가져와 깨운다
const WATCHDOG = "run-watchdog";
const STALL_MS = 5 * 60 * 1000;

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== WATCHDOG) return;
  const { runHeartbeat, watchdogNudgedAt = 0 } = await chrome.storage.local.get(["runHeartbeat", "watchdogNudgedAt"]);
  const tabs = await appTabs();
  if (!runHeartbeat || !tabs.length) {
    await chrome.alarms.clear(WATCHDOG);
    return;
  }
  const now = Date.now();
  if (now - runHeartbeat.at < STALL_MS || now - watchdogNudgedAt < STALL_MS) return;
  await chrome.storage.local.set({ watchdogNudgedAt: now });
  const tab = tabs.find((t) => t.url.includes("auto=1")) || tabs[0];
  try {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true, drawAttention: true });
  } catch {}
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "runStarted") chrome.alarms.create(WATCHDOG, { periodInMinutes: 1 });
  if (msg && msg.type === "runEnded") chrome.alarms.clear(WATCHDOG);
  if (msg && msg.type === "autoRunDone") {
    chrome.notifications.create({
      type: "basic",
      iconUrl: "icons/icon128.png",
      title: msg.holiday ? "오전 일일동향: 휴일 수집 완료" : "오전 일일동향 수집 완료",
      message: msg.holiday
        ? `${msg.count}건 수집 (${msg.holiday}) → 다음 근무일 아침 보고서에 합쳐집니다.`
        : msg.blocked
          ? `${msg.count}건 저장 (주의: ${msg.blocked})`
          : `${msg.count}건을 엑셀로 저장했습니다${msg.where ? ` (${msg.where})` : ""}.`,
    });
  }
});

// ---------------------------------------------------------------------------
// 주간 보고서 자동 작성 (설정에서 켰을 때만, 처음엔 꺼짐): 그 주 마지막 근무일 정해진 시각에
// 수집 화면을 ?weekly=1 로 열어 주간 보고서 탭이 추천 10건으로 만들고 저장한다
// ---------------------------------------------------------------------------
const WEEKLY_ALARM = "weekly-report";

async function scheduleWeekly() {
  await chrome.alarms.clear(WEEKLY_ALARM);
  const { weeklyAuto } = await chrome.storage.local.get("weeklyAuto");
  if (weeklyAuto && weeklyAuto.on) chrome.alarms.create(WEEKLY_ALARM, { when: nextRunTime(weeklyAuto.time || "16:00") });
}

function isLastWorkdayOfWeek(d, s) {
  if (!isWorkday(d, s)) return false;
  for (let i = 1; i <= 7 - ((d.getDay() + 6) % 7) - 1; i++) {
    if (isWorkday(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i), s)) return false;
  }
  return true;
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== WEEKLY_ALARM) return;
  await scheduleWeekly(); // 다음 날 예약
  const s = await loadSettings();
  if (!isLastWorkdayOfWeek(new Date(), s)) return;
  if (await runInProgress()) {
    chrome.alarms.create(WEEKLY_ALARM, { delayInMinutes: 15 }); // 수집 중이면 끝난 뒤 다시
    return;
  }
  const url = `${APP_URL}?weekly=1&t=${Date.now()}`;
  for (const t of await appTabs()) {
    if (await appTabIdle(t.id)) {
      await chrome.tabs.update(t.id, { url });
      return;
    }
  }
  await chrome.tabs.create({ url, active: false });
});

chrome.runtime.onInstalled.addListener(scheduleWeekly);
chrome.runtime.onStartup.addListener(scheduleWeekly);
chrome.storage.onChanged.addListener((changes) => {
  if (changes.weeklyAuto) scheduleWeekly();
});
