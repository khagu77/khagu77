#!/bin/bash
# 30분 자동 실행을 끕니다. 백업(~/.ai-usage-widget/backup)은 지우지 않습니다.
LABEL="local.ai-usage-widget"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
echo "자동 실행을 껐습니다. 토큰 백업은 ~/.ai-usage-widget/backup 에 그대로 있습니다."
