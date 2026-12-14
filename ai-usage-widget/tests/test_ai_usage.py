import json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "collector"))
import ai_usage as A


def test_parse_agy_text_remaining():
    out = A.parse_agy("""
\x1b[1mAntigravity usage\x1b[0m
Gemini 3 Pro      72% remaining   resets in 3h 10m
Gemini 3 Flash    90% remaining   resets in 1h
Weekly limit      55% left        resets in 4d 2h
""")
    assert out["session"]["used"] == 28          # 가장 많이 쓴 모델
    assert out["weekly"]["used"] == 45
    assert out["weekly"]["resetsAt"]


def test_parse_agy_used_words_and_korean():
    out = A.parse_agy("5시간 한도: 30% 사용\n주간 한도: 80% 남음")
    assert out["session"]["used"] == 30 and out["weekly"]["used"] == 20


def test_parse_agy_json():
    j = {"quotas": [{"model": "gemini-3-pro", "window": "5h", "remainingPercent": 40},
                    {"model": "all", "window": "weekly", "remainingPercent": 70, "resetTime": "2026-12-15T00:00:00Z"}]}
    out = A.parse_agy(json.dumps(j))
    assert out["session"]["used"] == 60 and out["weekly"]["used"] == 30


def test_claude(monkeypatch):
    creds = {"claudeAiOauth": {"accessToken": "a", "refreshToken": "r", "expiresAt": int((time.time() + 3600) * 1000),
                               "scopes": ["user:inference", "user:profile"], "subscriptionType": "max"}}
    monkeypatch.setattr(A, "claude_read_creds", lambda: (creds, "file"))
    seen = {}
    def fake(url, headers=None, body=None, form=False):
        seen.update(headers)
        return {"five_hour": {"utilization": 12.0, "resets_at": "2026-12-13T05:00:00Z"},
                "seven_day": {"utilization": 47.5, "resets_at": "2026-12-18T00:00:00Z"},
                "extra_usage": {"is_enabled": True, "monthly_limit": 2000, "used_credits": 800, "utilization": 40}}
    monkeypatch.setattr(A, "http_json", fake)
    out = A.fetch_claude()
    assert seen["anthropic-beta"] == "oauth-2025-04-20"
    assert out["session"]["used"] == 12 and out["weekly"]["used"] == 47.5
    assert out["extra"] == "Extra $12 left"


def test_claude_setup_token_rejected(monkeypatch):
    creds = {"claudeAiOauth": {"accessToken": "a", "expiresAt": 0, "scopes": ["user:inference"]}}
    monkeypatch.setattr(A, "claude_read_creds", lambda: (creds, "file"))
    try:
        A.fetch_claude(); assert False
    except A.UsageError as e:
        assert e.short == "No permission"


def test_chatgpt(monkeypatch, tmp_path):
    (tmp_path / "auth.json").write_text(json.dumps({"tokens": {"access_token": "t", "account_id": "acc"}}))
    monkeypatch.setattr(A, "CODEX_HOME", tmp_path)
    seen = {}
    def fake(url, headers=None, body=None, form=False):
        seen.update(headers)
        return {"plan_type": "plus", "rate_limit": {
            "primary_window": {"used_percent": 18, "limit_window_seconds": 18000, "reset_after_seconds": 3600},
            "secondary_window": {"used_percent": 41, "limit_window_seconds": 604800, "reset_at": 1797000000}},
            "credits": {"has_credits": True, "unlimited": False, "balance": "120"}}
    monkeypatch.setattr(A, "http_json", fake)
    out = A.fetch_chatgpt()
    assert seen["ChatGPT-Account-Id"] == "acc"
    assert out["session"]["used"] == 18 and out["weekly"]["used"] == 41
    assert out["extra"] == "Extra 120 left"


def test_main_keeps_old_numbers_on_error(monkeypatch, tmp_path):
    out = tmp_path / "usage.json"
    out.write_text(json.dumps({"services": {"gemini": {"weekly": {"used": 10}}}}))
    monkeypatch.setattr(A, "OUT_PATH", out)
    monkeypatch.setattr(A, "STATE_DIR", tmp_path / "state")
    def boom(): raise A.UsageError("agy missing")
    monkeypatch.setattr(A, "SERVICES", [("gemini", "Gemini", boom)])
    monkeypatch.setattr(sys, "argv", ["x"])
    A.main()
    g = json.loads(out.read_text())["services"]["gemini"]
    assert g["ok"] is False and g["error"] == "agy missing" and g["weekly"]["used"] == 10


def test_gist_setup_and_publish(monkeypatch, tmp_path):
    monkeypatch.setattr(A, "STATE_DIR", tmp_path)
    monkeypatch.setattr(A, "CONFIG_PATH", tmp_path / "config.json")
    calls = []
    def fake_gh(method, path, body=None):
        calls.append((method, path, body))
        if method == "POST":
            return {"id": "abc123", "owner": {"login": "someone"}}
        return {"id": "abc123", "owner": {"login": "someone"}}
    monkeypatch.setattr(A, "gh", fake_gh)
    src = tmp_path / "w.js"
    src.write_text('const DATA_URL = ""\nconst X = 1\n', encoding="utf-8")
    A.setup_gist(src)
    out = (tmp_path / A.WIDGET_NAME).read_text(encoding="utf-8")
    assert 'const DATA_URL = "https://gist.githubusercontent.com/someone/abc123/raw/usage.json"' in out
    assert calls[0][0] == "POST" and calls[0][2]["public"] is False
    assert "widget.js" in calls[-1][2]["files"]

    calls.clear()
    A.publish_gist({"updated": "x", "services": {"claude": {"ok": False, "error": "Re-login", "errorDetail": "secret@mail"}}})
    content = calls[0][2]["files"]["usage.json"]["content"]
    assert "Re-login" in content and "secret@mail" not in content


def test_gh_retries_409(monkeypatch):
    monkeypatch.setattr(A, "github_token", lambda: "t")
    monkeypatch.setattr(A.time, "sleep", lambda s: None)
    n = {"c": 0}
    def once(tok, m, p, b):
        n["c"] += 1
        if n["c"] < 3:
            raise A.HttpError(409, "Gist cannot be updated.")
        return {"ok": 1}
    monkeypatch.setattr(A, "_gh_once", once)
    assert A.gh("PATCH", "/gists/x", {}) == {"ok": 1} and n["c"] == 3


def test_parse_agy_json_fraction_gemini_pool_only():
    j = {"groups": [
        {"name": "Gemini models", "buckets": [
            {"label": "5h", "remaining_fraction": 0.62, "reset_time": "2026-12-13T15:00:00Z"},
            {"label": "weekly", "remaining_fraction": 0.8, "reset_time": "2026-12-18T00:00:00Z"}]},
        {"name": "Claude and GPT models", "buckets": [
            {"label": "5h", "remaining_fraction": 0.05, "reset_time": "2026-12-13T12:00:00Z"}]}]}
    out = A.parse_agy(json.dumps(j))
    assert round(out["session"]["used"]) == 38 and round(out["weekly"]["used"]) == 20
    assert out["weekly"]["resetsAt"]


def test_parse_agy_tab_text_iso_reset():
    t = "Gemini\t5h limit\t72%\t2026-12-13T15:00:00Z\nClaude/GPT\t5h limit\t3%\t2026-12-13T12:00:00Z\nGemini\tWeekly limit\t90%\t2026-12-18T00:00:00Z\n"
    out = A.parse_agy(t)
    assert out["session"]["used"] == 28 and out["weekly"]["used"] == 10
    assert out["session"]["resetsAt"].startswith("2026-12-13T15:00:00")


AGY_REAL = """
└ Models & Quota

  Account: someone@example.com

GEMINI MODELS
  Models within this group: Gemini 4 Hydrogen

  Weekly Limit Remaining
    [████████████████████████████████] 100.00%
    Quota available

CLAUDE AND GPT MODELS
  Models within this group: Claude, GPT

  Weekly Limit Remaining
    [██████████                      ] 31.00%
    Resets in 2d 4h

  Within each group, models share a weekly limit. Quota is consumed
  proportionally to the cost of the tokens.
"""


def test_parse_agy_real_layout():
    out = A.parse_agy(AGY_REAL)
    assert "session" not in out            # Gemini 는 주간 한도뿐
    assert out["weekly"]["used"] == 0      # 100% 남음 → 0% 사용 (Claude/GPT 묶음 31% 는 무시)


def test_parse_agy_real_layout_with_reset():
    t = AGY_REAL.replace("100.00%\n    Quota available", "58.50%\n    Resets in 3d 2h")
    out = A.parse_agy(t)
    assert out["weekly"]["used"] == 41.5 and out["weekly"]["resetsAt"]


def test_parse_agy_usage_command_line():
    out = A.parse_agy("Quota:\nGemini Models  Weekly Limit Remaining  100%  2026-12-20 10:19 KST\n")
    assert out["weekly"]["used"] == 0 and "session" not in out
    r = out["weekly"]["resetsAt"]
    assert r.startswith("2026-12-20T10:19") and ("+" in r[10:] or r.endswith("Z") or "-" in r[11:])


def test_claude_service_name_matches_claude_code():
    # Claude Code: "Claude Code-credentials-" + sha256(CLAUDE_CONFIG_DIR)[:8]
    import hashlib
    d = "/Users/x/.ai-usage-widget/phone/claude"
    assert A.claude_service_for(d) == "Claude Code-credentials-" + hashlib.sha256(d.encode()).hexdigest()[:8]


def test_phone_code(monkeypatch, tmp_path):
    import base64
    ph = tmp_path / "phone"
    (ph / "codex").mkdir(parents=True)
    (ph / "codex" / "auth.json").write_text(json.dumps({"tokens": {"access_token": "a", "refresh_token": "cr", "account_id": "acc"}}))
    creds = {"claudeAiOauth": {"accessToken": "ca", "refreshToken": "rr", "expiresAt": 5, "scopes": ["user:profile"]}}
    calls = []
    def fake_run(cmd, **kw):
        calls.append(cmd)
        class R: returncode = 0; stdout = json.dumps(creds) if "find-generic-password" in cmd else ""
        return R()
    monkeypatch.setattr(A.subprocess, "run", fake_run)
    monkeypatch.setenv("USER", "tester")
    code = A.phone_code(ph)
    c = json.loads(base64.b64decode(code[len("AIUSAGE1:"):]))
    assert c["claude"]["refresh"] == "rr" and c["chatgpt"]["accountId"] == "acc"
    assert any("delete-generic-password" in x for x in calls) and not ph.exists()
