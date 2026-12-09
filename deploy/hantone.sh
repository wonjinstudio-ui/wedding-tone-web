#!/usr/bin/env bash
# 운영자 명령(2026-12-09 베타). install.sh가 /usr/local/bin/hantone 으로 설치함. root로:
#   hantone invite "인스타 @작가"   초대 주소 만들기(한 사람만 가입)
#   hantone invites                 만든 초대와 가입 여부
#   hantone reset 작가@이메일        비밀번호 다시 만들기 주소(24시간, 한 번)
#   hantone feedback [개수]          최근 의견
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "root로 실행해 주세요(sudo)."; exit 1; }
set -a; source /etc/wsnap/wsnap.env; set +a
cd /srv/wsnap/app/web/server
exec sudo -u wsnap -H --preserve-env=APP_DB,JOBS_DB,DATA_DIR,WEB_ORIGIN,INVITE_ONLY /usr/bin/node scripts/admin.mjs "$@"
