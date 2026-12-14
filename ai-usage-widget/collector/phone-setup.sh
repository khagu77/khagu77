#!/bin/bash
# 아이폰이 Claude · ChatGPT 사용량을 직접 확인하도록 위젯 전용 로그인을 만들어 아이폰으로 넘김
#  - 맥의 Claude Code · Codex 로그인과는 따로 (같은 로그인을 같이 쓰면 서로 로그인을 풀어 버림)
#  - 로그인 정보는 맥 클립보드로만 넘기고, 넘긴 뒤 맥에는 남기지 않음
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$HOME/.ai-usage-widget"
PH="$APP/phone"
say() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }
ok() { printf '\033[32m  ✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[33m  ⚠ %s\033[0m\n' "$*"; }
eval "$(sed -n '/^find_bin()/,/^}/p' "$HERE/install.sh")"  # 맥 기본 bash 3.2 는 source <(...) 가 안 됨

PY="$(command -v python3)"
CLAUDE_BIN="$(find_bin claude)"
CODEX_BIN="$(find_bin codex)"
mkdir -p "$PH/claude" "$PH/codex"; chmod -R 700 "$APP"
printf 'cli_auth_credentials_store = "file"\n' > "$PH/codex/config.toml"

say "1/2 Claude — 위젯 전용 로그인 (브라우저가 열리면 로그인)"
if [[ -n "$CLAUDE_BIN" ]]; then
  CLAUDE_CONFIG_DIR="$PH/claude" env -u CLAUDE_CODE_OAUTH_TOKEN "$CLAUDE_BIN" auth login
else
  warn "claude 명령이 없어 Claude 는 건너뜀 (맥 값 사용)"
fi

say "2/2 ChatGPT — 위젯 전용 로그인 (브라우저가 열리면 ChatGPT 계정으로 로그인)"
if [[ -n "$CODEX_BIN" ]]; then
  CODEX_HOME="$PH/codex" "$CODEX_BIN" login
else
  warn "codex 명령이 없어 ChatGPT 는 건너뜀 (맥 값 사용)"
fi

say "아이폰으로 넘길 설정 코드 만들기"
RES="$("$PY" "$HERE/ai_usage.py" --phone-code "$PH")"
ok "설정 코드를 맥 클립보드에 복사했습니다 (${RES#OK }) — 화면에는 표시하지 않음"
echo
echo "이제 아이폰에서 (1~2분 안에):"
echo "  Scriptable → 위젯 스크립트 열기 → 오른쪽 아래 ▶ 실행"
echo "  → 클립보드의 코드를 알아서 읽어 '저장 완료' 가 뜨면 끝 (클립보드는 바로 비움)"
echo "  붙여넣기가 안 되면 이 명령을 다시 실행하세요: bash phone-setup.sh"
