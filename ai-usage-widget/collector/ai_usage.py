#!/usr/bin/env python3
"""ChatGPT · Claude · Gemini 사용량을 모아 아이폰 위젯(Scriptable)이 읽을 JSON으로 저장.

맥에서 30분마다(launchd) 실행됩니다. 표준 라이브러리만 씁니다.

- Claude : Claude Code 로그인 토큰(키체인 'Claude Code-credentials')으로
           https://api.anthropic.com/api/oauth/usage 조회
           → Settings > Usage 의 5시간 한도(five_hour) · 주간 한도(seven_day) %
           setup-token 토큰은 user:profile 권한이 없어 조회 불가 → `claude auth login` 필요
- ChatGPT: Codex CLI 로그인(~/.codex/auth.json)으로
           https://chatgpt.com/backend-api/wham/usage 조회
           → 5시간(primary) · 주간(secondary) 사용 % + 남은 추가 크레딧
- Gemini : Antigravity CLI `agy usage` 출력에서 남은 % 를 읽어 사용 % 로 바꿈

결과를 아이폰으로 넘기는 방법 (둘 중 설정된 것 모두):
- GitHub 비밀 Gist : ~/.ai-usage-widget/config.json 의 gist_id 로 usage.json 을 올림
                     (토큰은 키체인 'ai-usage-widget-github'). 처음 설정: --setup-gist
- iCloud Drive     : ~/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents/ai-usage/usage.json
                     (그 폴더가 있을 때만)
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HOME = Path.home()
STATE_DIR = Path(os.environ.get("AI_USAGE_STATE", HOME / ".ai-usage-widget"))
ICLOUD_SCRIPTABLE = HOME / "Library/Mobile Documents/iCloud~dk~simonbs~Scriptable/Documents"
OUT_PATH = Path(os.environ.get("AI_USAGE_OUT", ICLOUD_SCRIPTABLE / "ai-usage" / "usage.json"))
TIMEOUT = 20
UA = "ai-usage-widget/1.0"

# Claude Code 와 같은 값 (Claude Code 2.1.x 번들에서 확인)
CLAUDE_KEYCHAIN_SERVICE = "Claude Code-credentials"
CLAUDE_CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e"
CLAUDE_TOKEN_URLS = ["https://platform.claude.com/v1/oauth/token", "https://console.anthropic.com/v1/oauth/token"]
CLAUDE_SCOPES = "user:profile user:inference user:sessions:claude_code user:mcp_servers"

CODEX_HOME = Path(os.environ.get("CODEX_HOME", HOME / ".codex"))
CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"


class UsageError(Exception):
    """위젯에 짧게 보여 줄 오류 (short: 8자 안팎)."""

    def __init__(self, short: str, detail: str = ""):
        super().__init__(detail or short)
        self.short = short
        self.detail = detail or short


# ---------------------------------------------------------------- 공통

def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def log(msg: str) -> None:
    print(f"[{dt.datetime.now():%Y-%m-%d %H:%M:%S}] {msg}", flush=True)


def http_json(url: str, *, headers: dict | None = None, body: dict | None = None, form: bool = False, method: str | None = None):
    data = None
    h = {"User-Agent": UA, "Accept": "application/json", **(headers or {})}
    if body is not None:
        if form:
            from urllib.parse import urlencode
            data = urlencode(body).encode()
            h["Content-Type"] = "application/x-www-form-urlencoded"
        else:
            data = json.dumps(body).encode()
            h["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=h, method=method or ("POST" if data else "GET"))
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return json.loads(r.read().decode() or "null")
    except urllib.error.HTTPError as e:
        text = e.read().decode(errors="replace")[:300]
        raise HttpError(e.code, text) from None
    except (urllib.error.URLError, TimeoutError) as e:
        raise UsageError("Offline", str(e)) from None


class HttpError(Exception):
    def __init__(self, code: int, text: str):
        super().__init__(f"HTTP {code}: {text}")
        self.code = code
        self.text = text


def pct(v) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return max(0.0, min(100.0, f))


def epoch_to_iso(sec) -> str | None:
    try:
        return dt.datetime.fromtimestamp(float(sec), dt.timezone.utc).isoformat(timespec="seconds")
    except (TypeError, ValueError, OSError):
        return None


def secure_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


# ---------------------------------------------------------------- Claude

def _keychain_account() -> str:
    return os.environ.get("USER") or os.getlogin()


def claude_read_creds() -> tuple[dict, str]:
    """(credentials JSON, 저장 위치) — 키체인 우선, 없으면 ~/.claude/.credentials.json"""
    if sys.platform == "darwin" and shutil.which("security"):
        r = subprocess.run(
            ["security", "find-generic-password", "-a", _keychain_account(), "-w", "-s", CLAUDE_KEYCHAIN_SERVICE],
            capture_output=True, text=True,
        )
        if r.returncode == 0 and r.stdout.strip():
            return json.loads(r.stdout.strip()), "keychain"
    f = HOME / ".claude" / ".credentials.json"
    if f.exists():
        return json.loads(f.read_text()), "file"
    raise UsageError("Login needed", "Claude Code 로그인 정보가 없습니다. `claude auth login` 을 실행하세요.")


def claude_write_creds(creds: dict, where: str) -> None:
    text = json.dumps(creds, separators=(",", ":"))
    if where == "keychain":
        r = subprocess.run(
            ["security", "add-generic-password", "-U", "-a", _keychain_account(), "-s", CLAUDE_KEYCHAIN_SERVICE,
             "-X", text.encode().hex()],
            capture_output=True, text=True,
        )
        if r.returncode != 0:
            raise UsageError("Save failed", r.stderr.strip())
    else:
        secure_write(HOME / ".claude" / ".credentials.json", text)


def claude_refresh(creds: dict, where: str) -> dict:
    oauth = creds["claudeAiOauth"]
    rt = oauth.get("refreshToken")
    if not rt:
        raise UsageError("Re-login", "refresh token 이 없습니다. `claude auth login` 을 다시 하세요.")
    last = None
    for url in CLAUDE_TOKEN_URLS:
        try:
            res = http_json(url, body={"grant_type": "refresh_token", "refresh_token": rt,
                                       "client_id": CLAUDE_CLIENT_ID, "scope": CLAUDE_SCOPES})
            break
        except (HttpError, UsageError) as e:
            last = e
    else:
        raise UsageError("Re-login", f"토큰 갱신 실패: {last}")
    # 새 refresh token 이 발급되면 옛 것은 무효 → 받은 즉시 저장 (Claude Code 와 같은 곳)
    oauth["accessToken"] = res["access_token"]
    if res.get("refresh_token"):
        oauth["refreshToken"] = res["refresh_token"]
    if res.get("expires_in"):
        oauth["expiresAt"] = int((time.time() + float(res["expires_in"])) * 1000)
    if res.get("scope"):
        oauth["scopes"] = res["scope"].split()
    creds["claudeAiOauth"] = oauth
    try:
        claude_write_creds(creds, where)
    except UsageError:
        secure_write(STATE_DIR / "claude-refreshed-unsaved.json", json.dumps(creds))
        raise
    log("Claude 토큰 갱신·저장 완료")
    return creds


def fetch_claude() -> dict:
    creds, where = claude_read_creds()
    oauth = creds.get("claudeAiOauth") or {}
    if not oauth.get("accessToken"):
        raise UsageError("Login needed", "claudeAiOauth.accessToken 없음")
    scopes = oauth.get("scopes") or []
    if scopes and "user:profile" not in scopes:
        raise UsageError("No permission", "user:profile 권한이 없는 토큰(setup-token)입니다. `claude auth login` 으로 다시 로그인하세요.")

    if (oauth.get("expiresAt") or 0) / 1000 < time.time() + 120:
        creds = claude_refresh(creds, where)
        oauth = creds["claudeAiOauth"]

    def call(token):
        return http_json("https://api.anthropic.com/api/oauth/usage",
                         headers={"Authorization": f"Bearer {token}", "anthropic-beta": "oauth-2025-04-20"})

    try:
        u = call(oauth["accessToken"])
    except HttpError as e:
        if e.code == 401:
            creds = claude_refresh(creds, where)
            u = call(creds["claudeAiOauth"]["accessToken"])
        elif e.code == 403:
            raise UsageError("No permission", e.text)
        else:
            raise UsageError(f"Error {e.code}", e.text)

    def win(k):
        w = u.get(k) or {}
        if w.get("utilization") is None:
            return None
        return {"used": pct(w["utilization"]), "resetsAt": w.get("resets_at")}

    out = {"session": win("five_hour"), "weekly": win("seven_day"), "plan": creds["claudeAiOauth"].get("subscriptionType")}
    ex = u.get("extra_usage") or {}
    if ex.get("is_enabled") and isinstance(ex.get("used_credits"), (int, float)):
        if ex.get("monthly_limit"):
            left = max(0, ex["monthly_limit"] - ex["used_credits"]) / 100
            out["extra"] = f"Extra ${left:,.0f} left"
        else:
            out["extra"] = f"Extra ${ex['used_credits'] / 100:,.0f} used"
    return out


# ---------------------------------------------------------------- ChatGPT (Codex)

def codex_read_auth() -> dict:
    f = CODEX_HOME / "auth.json"
    if not f.exists():
        raise UsageError("Login needed", "~/.codex/auth.json 이 없습니다. `codex login` (ChatGPT 계정) 을 실행하세요.")
    return json.loads(f.read_text())


def codex_refresh(auth: dict) -> dict:
    rt = (auth.get("tokens") or {}).get("refresh_token")
    if not rt:
        raise UsageError("Re-login", "refresh_token 없음 — `codex login` 다시")
    try:
        res = http_json("https://auth.openai.com/oauth/token",
                        body={"client_id": CODEX_CLIENT_ID, "grant_type": "refresh_token",
                              "refresh_token": rt, "scope": "openid profile email"})
    except HttpError as e:
        raise UsageError("Re-login", f"토큰 갱신 실패 {e}") from None
    for k in ("id_token", "access_token", "refresh_token"):
        if res.get(k):
            auth["tokens"][k] = res[k]
    auth["last_refresh"] = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    secure_write(CODEX_HOME / "auth.json", json.dumps(auth, indent=2))
    log("Codex 토큰 갱신·저장 완료")
    return auth


def fetch_chatgpt() -> dict:
    auth = codex_read_auth()
    tokens = auth.get("tokens") or {}
    if not tokens.get("access_token"):
        raise UsageError("Login needed", "ChatGPT 계정 로그인이 아닙니다(API 키 로그인). `codex login` 으로 ChatGPT 로그인하세요.")

    def call(t):
        h = {"Authorization": f"Bearer {t['access_token']}", "User-Agent": "codex_cli_rs"}
        if t.get("account_id"):
            h["ChatGPT-Account-Id"] = t["account_id"]
        return http_json("https://chatgpt.com/backend-api/wham/usage", headers=h)

    try:
        u = call(tokens)
    except HttpError as e:
        if e.code == 401:
            u = call(codex_refresh(auth)["tokens"])
        else:
            raise UsageError(f"Error {e.code}", e.text)

    rl = u.get("rate_limit") or {}

    def win(w):
        if not w or w.get("used_percent") is None:
            return None
        reset = w.get("reset_at")
        if reset is None and w.get("reset_after_seconds") is not None:
            reset = time.time() + float(w["reset_after_seconds"])
        return {"used": pct(w["used_percent"]), "resetsAt": epoch_to_iso(reset), "windowSec": w.get("limit_window_seconds")}

    a, b = win(rl.get("primary_window")), win(rl.get("secondary_window"))
    # 창 길이로 5시간/주간 구분 (못 찾으면 primary=5시간, secondary=주간)
    session, weekly = a, b
    if a and b and (a.get("windowSec") or 0) > (b.get("windowSec") or 0):
        session, weekly = b, a
    elif a and not b and (a.get("windowSec") or 0) >= 86400:
        session, weekly = None, a

    out = {"session": session, "weekly": weekly, "plan": u.get("plan_type")}
    cr = u.get("credits") or {}
    if cr.get("unlimited"):
        out["extra"] = "Extra unlimited"
    elif cr.get("has_credits") or cr.get("balance") not in (None, "", "0", 0):
        try:
            out["extra"] = f"Extra {float(cr.get('balance') or 0):,.0f} left"
        except ValueError:
            out["extra"] = f"Extra {cr.get('balance')}"
    else:
        out["extra"] = "Extra 0"
    return out


# ---------------------------------------------------------------- Gemini (Antigravity CLI)

ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
PCT = re.compile(r"(\d{1,3}(?:\.\d+)?)\s*%")
RE_WEEK = re.compile(r"week|weekly|7\s*-?\s*day|주간|일주일", re.I)
RE_SESSION = re.compile(r"5\s*-?\s*h|five|hour|session|5\s*시간|시간", re.I)
RE_USED = re.compile(r"\bused\b|consumed|사용(?!\s*가능)", re.I)
RE_RESET = re.compile(r"(?:reset|refresh|재설정|초기화)\w*\s*(?:in|:|까지|후)?\s*((?:\d+\s*(?:d|h|m|일|시간|분)\s*)+)", re.I)


def _dur_to_iso(s: str) -> str | None:
    total = 0
    for n, unit in re.findall(r"(\d+)\s*(d|h|m|일|시간|분)", s):
        total += int(n) * {"d": 86400, "일": 86400, "h": 3600, "시간": 3600, "m": 60, "분": 60}[unit]
    return epoch_to_iso(time.time() + total) if total else None


def find_agy() -> str:
    p = os.environ.get("AGY_BIN") or shutil.which("agy")
    for c in [p, HOME / "Library/Application Support/Antigravity/bin/agy", HOME / ".antigravity/bin/agy", "/opt/homebrew/bin/agy", "/usr/local/bin/agy", HOME / ".local/bin/agy",
              *Path("/Applications").glob("Antigravity*.app/Contents/Resources/app/bin/agy")]:
        if c and Path(c).exists():
            return str(c)
    raise UsageError("agy missing", "Antigravity CLI(agy)를 찾지 못했습니다. AGY_BIN 에 경로를 넣으세요.")


RE_ISO = re.compile(r"\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?")
RE_GEMINI = re.compile(r"gemini", re.I)
RE_OTHER_POOL = re.compile(r"claude|gpt|openai|anthropic", re.I)


def _norm_time(t: str) -> str:
    """'2026-12-20 10:19' (시간대 없음, 이 맥의 현지 시각) → 시간대가 붙은 ISO (아이폰에서도 읽히게)"""
    try:
        d = dt.datetime.fromisoformat(t.replace("Z", "+00:00").replace(" ", "T"))
    except ValueError:
        return t
    if d.tzinfo is None:
        d = d.astimezone()
    return d.isoformat(timespec="seconds")


def _only_gemini(rows):
    """agy 는 Gemini 묶음과 Claude/GPT 묶음을 따로 보여 줌 → Gemini 쪽만 (없으면 다른 묶음은 빼고 전부)"""
    keep = [r for r in rows if RE_GEMINI.search(r[0]) or not RE_OTHER_POOL.search(r[0])]
    return keep or rows


def parse_agy(text: str) -> dict:
    """agy usage 출력 → {session, weekly}. 숫자는 '남은 %' 로 보고 사용 % = 100 - 남은 %."""
    text = ANSI.sub("", text)
    # JSON 출력이면 먼저 시도
    try:
        j = json.loads(text)
        return parse_agy_json(j)
    except (ValueError, TypeError):
        pass

    rows, group, label = [], "", ""
    for line in text.splitlines():
        m = PCT.search(line)
        iso = RE_ISO.search(line)
        rm = RE_RESET.search(line)
        reset = _norm_time(iso.group(0)) if iso else (_dur_to_iso(rm.group(1)) if rm else None)
        if not m:
            t = line.strip()
            if not t:
                continue
            if reset and rows and rows[-1][2] is None:
                rows[-1] = (rows[-1][0], rows[-1][1], reset)  # % 다음 줄의 '초기화' 시각
            elif RE_GEMINI.search(t) or RE_OTHER_POOL.search(t):
                group, label = t, ""  # 묶음 제목 (GEMINI MODELS 등)
            elif RE_WEEK.search(t) or RE_SESSION.search(t) or re.search(r"limit|quota|한도", t, re.I):
                label = t  # 다음 줄 % 의 이름표 (Weekly Limit Remaining 등)
            continue
        v = float(m.group(1))
        ctx = f"{group} {label} {line}"
        left = 100 - v if RE_USED.search(f"{label} {line}") else v
        rows.append((ctx, left, reset))
        label = ""
    if not rows:
        raise UsageError("Parse failed", "agy usage 출력에서 % 를 찾지 못했습니다.")
    return _summarize([(lbl, 100 - left, reset) for lbl, left, reset in _only_gemini(rows)])


def _summarize(rows) -> dict:
    """rows: (설명, 사용 %, 초기화 시각) → 주간 / 5시간(그 밖) 중 가장 많이 쓴 것"""
    s, w = [], []
    for label, used, reset in rows:
        (w if RE_WEEK.search(label) else s).append((used, reset))
    out = {}
    if s:
        used, reset = max(s, key=lambda x: x[0])
        out["session"] = {"used": pct(used), "resetsAt": reset}
    if w:
        used, reset = max(w, key=lambda x: x[0])
        out["weekly"] = {"used": pct(used), "resetsAt": reset}
    return out


def parse_agy_json(j) -> dict:
    rows = []

    def walk(o, ctx=""):
        if isinstance(o, dict):
            here = ctx + " " + " ".join(f"{k}={v}" for k, v in o.items() if isinstance(v, str))
            used = None
            for k in ("remaining_fraction", "remainingFraction"):
                if isinstance(o.get(k), (int, float)):
                    used = 100 - float(o[k]) * 100
            for k in ("remaining_percent", "remainingPercent", "percent_remaining", "remaining", "left"):
                if used is None and isinstance(o.get(k), (int, float)):
                    v = float(o[k])
                    used = 100 - (v * 100 if 0 < v < 1 and isinstance(o[k], float) else v)
            for k in ("used_percent", "usedPercent", "utilization", "used"):
                if used is None and isinstance(o.get(k), (int, float)):
                    used = float(o[k])
            if used is not None:
                reset = o.get("reset_time") or o.get("resetTime") or o.get("resets_at") or o.get("resetAt")
                rows.append((here, used, reset))
            for k, v in o.items():
                if isinstance(v, (dict, list)):
                    walk(v, f"{here} {k}")
        elif isinstance(o, list):
            for v in o:
                walk(v, ctx)

    walk(j)
    if not rows:
        raise UsageError("Parse failed", "agy usage JSON 에서 % 를 찾지 못했습니다.")
    return _summarize(_only_gemini(rows))


def fetch_gemini() -> dict:
    agy = find_agy()
    raw = ""
    # agy 1.5.22+ 는 `agy usage`, 그 전 버전은 `agy -p "/usage"` (JSON 이 되면 JSON 으로)
    timed_out = False
    for args in (["usage"], ["usage", "--output-format", "json"], ["-p", "/usage", "--output-format", "json"], ["-p", "/usage"]):
        try:
            r = subprocess.run([agy, *args], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL,
                               env={**os.environ, "NO_COLOR": "1", "TERM": "dumb"})
        except subprocess.TimeoutExpired:
            timed_out = True
            continue
        raw = (r.stdout or "") + ("\n" + r.stderr if r.stderr else "")
        if r.returncode == 0 and PCT.search(ANSI.sub("", r.stdout)) or (r.returncode == 0 and r.stdout.strip().startswith(("{", "["))):
            raw = r.stdout
            break
        if re.search(r"log ?in|auth|sign ?in|로그인", raw, re.I) and r.returncode != 0:
            secure_write(STATE_DIR / "agy-usage-last.txt", raw)
            raise UsageError("Login needed", raw.strip()[:200])
    else:
        if timed_out and not raw.strip():
            raise UsageError("Timed out", "agy usage 가 60초 안에 끝나지 않았습니다.")
    secure_write(STATE_DIR / "agy-usage-last.txt", raw)  # 형식이 바뀌면 이 파일을 보고 고침
    return parse_agy(raw)


SERVICES = [("chatgpt", "ChatGPT", fetch_chatgpt), ("claude", "Claude", fetch_claude), ("gemini", "Gemini", fetch_gemini)]


# ---------------------------------------------------------------- GitHub 비밀 Gist

GH_KEYCHAIN_SERVICE = "ai-usage-widget-github"
CONFIG_PATH = STATE_DIR / "config.json"
WIDGET_NAME = "ai-usage.js"


def load_config() -> dict:
    try:
        return json.loads(CONFIG_PATH.read_text())
    except Exception:
        return {}


def github_token() -> str | None:
    if os.environ.get("AI_USAGE_GITHUB_TOKEN"):
        return os.environ["AI_USAGE_GITHUB_TOKEN"]
    if sys.platform == "darwin" and shutil.which("security"):
        r = subprocess.run(["security", "find-generic-password", "-a", _keychain_account(), "-w", "-s", GH_KEYCHAIN_SERVICE],
                           capture_output=True, text=True)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    return None


def gh(method: str, path: str, body: dict | None = None) -> dict:
    tok = github_token()
    if not tok:
        raise UsageError("No token", f"키체인 '{GH_KEYCHAIN_SERVICE}' 에 GitHub 토큰이 없습니다.")
    # 방금 고친 Gist 를 곧바로 또 고치면 409 가 나므로 잠깐 쉬었다 다시
    for wait in (3, 8, 15, None):
        try:
            return _gh_once(tok, method, path, body)
        except HttpError as e:
            if wait is None or not (e.code == 409 or e.code >= 500):
                raise
            time.sleep(wait)


def _gh_once(tok: str, method: str, path: str, body: dict | None) -> dict:
    return http_json("https://api.github.com" + path, method=method, body=body,
                     headers={"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json",
                              "X-GitHub-Api-Version": "2022-11-28"})


def public_copy(result: dict) -> str:
    """Gist 에는 숫자만: 자세한 오류 설명(계정 정보가 섞일 수 있음)은 빼고 올림"""
    out = {"updated": result["updated"], "services": {}}
    for k, v in result["services"].items():
        out["services"][k] = {kk: vv for kk, vv in (v or {}).items() if kk not in ("errorDetail",)}
    return json.dumps(out, ensure_ascii=False, indent=2)


def publish_gist(result: dict) -> None:
    gid = load_config().get("gist_id")
    if not gid:
        return
    try:
        gh("PATCH", f"/gists/{gid}", {"files": {"usage.json": {"content": public_copy(result)}}})
        log("Gist 갱신 완료")
    except (HttpError, UsageError) as e:
        log(f"Gist 올리기 실패 — {e}")


def setup_gist(widget_src: Path) -> None:
    """비밀 Gist 를 만들고(이미 있으면 재사용), 주소를 넣은 위젯 스크립트를 만들어 같이 올림"""
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    cfg = load_config()
    try:
        prev = json.loads((STATE_DIR / "usage.json").read_text())
    except Exception:
        prev = {"updated": now_iso(), "services": {}}
    gid = cfg.get("gist_id")
    if gid:
        try:
            g = gh("GET", f"/gists/{gid}")
        except HttpError as e:
            if e.code != 404:
                raise
            gid = None
    if not gid:
        g = gh("POST", "/gists", {"description": "AI usage widget data", "public": False,
                                  "files": {"usage.json": {"content": public_copy(prev)}}})
        gid = g["id"]
    login = g["owner"]["login"]
    raw = f"https://gist.githubusercontent.com/{login}/{gid}/raw/usage.json"
    code = widget_src.read_text(encoding="utf-8")
    code = re.sub(r'const DATA_URL = ".*?"', f'const DATA_URL = "{raw}"', code, count=1)
    out = STATE_DIR / WIDGET_NAME
    out.write_text(code, encoding="utf-8")
    gh("PATCH", f"/gists/{gid}", {"files": {"widget.js": {"content": code}}})
    cfg.update({"gist_id": gid, "raw_url": raw,
                "widget_url": f"https://gist.githubusercontent.com/{login}/{gid}/raw/widget.js",
                "gist_page": f"https://gist.github.com/{login}/{gid}"})
    secure_write(CONFIG_PATH, json.dumps(cfg, indent=2))
    print(json.dumps(cfg, indent=2))


# ---------------------------------------------------------------- 아이폰 직접 확인용 설정 코드

def claude_service_for(config_dir: str) -> str:
    """Claude Code 가 CLAUDE_CONFIG_DIR 마다 쓰는 키체인 이름 (Claude Code 2.1.x 와 같은 규칙)"""
    import hashlib
    import unicodedata
    h = hashlib.sha256(unicodedata.normalize("NFC", config_dir).encode()).hexdigest()[:8]
    return f"{CLAUDE_KEYCHAIN_SERVICE}-{h}"


def phone_code(ph: Path) -> str:
    """위젯 전용 로그인(맥의 Claude Code·Codex 로그인과 별개)을 아이폰용 코드로 묶고, 맥 쪽 사본은 지움"""
    import base64
    code: dict = {"v": 1}
    svc = claude_service_for(str(ph / "claude"))
    r = subprocess.run(["security", "find-generic-password", "-a", _keychain_account(), "-w", "-s", svc],
                       capture_output=True, text=True)
    if r.returncode == 0 and r.stdout.strip():
        o = json.loads(r.stdout.strip()).get("claudeAiOauth") or {}
        if "user:profile" in (o.get("scopes") or ["user:profile"]) and o.get("refreshToken"):
            code["claude"] = {"access": o.get("accessToken"), "refresh": o["refreshToken"], "expiresAt": o.get("expiresAt")}
    f = ph / "codex" / "auth.json"
    if f.exists():
        t = (json.loads(f.read_text()).get("tokens") or {})
        if t.get("refresh_token"):
            code["chatgpt"] = {"access": t.get("access_token"), "refresh": t["refresh_token"], "accountId": t.get("account_id")}
    if len(code) == 1:
        raise UsageError("No login", "위젯 전용 로그인을 찾지 못했습니다.")
    # 맥에는 남기지 않음: 아이폰이 토큰을 갱신하면 맥 사본은 어차피 무효가 되고, 다른 프로그램이 쓰면 안 됨
    subprocess.run(["security", "delete-generic-password", "-a", _keychain_account(), "-s", svc], capture_output=True)
    shutil.rmtree(ph, ignore_errors=True)
    return "AIUSAGE1:" + base64.b64encode(json.dumps(code).encode()).decode()


# ---------------------------------------------------------------- main

def main() -> int:
    if "--phone-code" in sys.argv:
        code = phone_code(Path(sys.argv[sys.argv.index("--phone-code") + 1]))
        subprocess.run(["pbcopy"], input=code, text=True, check=True)  # 화면에는 안 보이게 클립보드로만
        services = [k for k in ("claude", "chatgpt") if f'"{k}"' in __import__("base64").b64decode(code[9:]).decode()]
        print("OK " + " ".join(services))
        return 0
    if "--setup-gist" in sys.argv:
        setup_gist(Path(sys.argv[sys.argv.index("--setup-gist") + 1]))
        return 0
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    # 둘이 동시에 돌지 않게 (손으로 실행 + 30분 자동 실행)
    import fcntl
    lock = open(STATE_DIR / ".lock", "w")
    for _ in range(180):
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            break
        except OSError:
            time.sleep(1)
    prev = {}
    for f in (STATE_DIR / "usage.json", OUT_PATH):
        try:
            prev = json.loads(f.read_text())
            break
        except Exception:
            pass
    result = {"updated": now_iso(), "services": {}}
    only = set(sys.argv[1:]) - {"--print"}
    for key, name, fn in SERVICES:
        old = (prev.get("services") or {}).get(key) or {}
        if only and key not in only:
            result["services"][key] = old
            continue
        try:
            data = fn()
            entry = {"name": name, "ok": True, **data, "checkedAt": now_iso(), "lastOkAt": now_iso()}
            log(f"{name}: 5h {fmt(data.get('session'))} · 주간 {fmt(data.get('weekly'))} {data.get('extra', '')}")
        except UsageError as e:
            # 지난번 숫자는 남겨 두고 오류 표시
            entry = {**old, "name": name, "ok": False, "error": e.short, "errorDetail": e.detail[:300], "checkedAt": now_iso()}
            log(f"{name}: 실패 — {e.detail}")
        except Exception as e:  # noqa: BLE001
            entry = {**old, "name": name, "ok": False, "error": "Error", "errorDetail": repr(e)[:300], "checkedAt": now_iso()}
            log(f"{name}: 실패 — {e!r}")
        result["services"][key] = entry
    text = json.dumps(result, ensure_ascii=False, indent=2)
    secure_write(STATE_DIR / "usage.json", text)
    publish_gist(result)
    if OUT_PATH.parent.parent.exists():  # iCloud Scriptable 폴더가 있을 때만
        try:
            secure_write(OUT_PATH, text)
            os.chmod(OUT_PATH, 0o644)
        except OSError as e:
            log(f"iCloud 폴더에 쓰지 못함({e}) — 'Operation not permitted' 이면 "
                "시스템 설정 > 개인정보 보호 및 보안 > 전체 디스크 접근 권한에 python3 를 추가하세요.")
    if "--print" in sys.argv:
        print(text)
    return 0


def fmt(w):
    return "-" if not w else f"{w['used']:.0f}%"


if __name__ == "__main__":
    sys.exit(main())
