// 운영자 명령(2026-12-09 베타). 서버에서는 `hantone …`(deploy/hantone.sh)으로 부름 — 설정은 /etc/wsnap/wsnap.env
//   node scripts/admin.mjs invite "인스타 @작가"   → 초대 주소(한 번 쓰는 코드)
//   node scripts/admin.mjs invites                 → 만든 코드와 사용 여부
//   node scripts/admin.mjs reset 작가@이메일        → 비밀번호 다시 만들기 주소(24시간, 한 번)
//   node scripts/admin.mjs feedback [개수]          → 최근 의견
import { config } from '../src/config.js';
import { openDbs } from '../src/db.js';
import { createInvite, listInvites, createReset, listFeedback, RESET_HOURS } from '../src/beta.js';

const [cmd, arg] = process.argv.slice(2);
const db = openDbs(config);
const web = config.webOrigin.replace(/\/$/, '');
/** 한국 시각으로 'YYYY-MM-DD HH:MM'(DB는 UTC) */
/** 터미널 제어 문자 지우기(작가가 보낸 글·이메일을 그대로 찍지 않게). 줄바꿈은 둠 */
const safe = (s) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g, '');
const day = (s) => (s ? new Date(s).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16) : '');
let code = 0;
try {
  if (cmd === 'invite') {
    const c = createInvite(db, arg || null);
    console.log(`${web}/login?mode=signup&invite=${c}`);
    console.log(`(코드 ${c}${arg ? ` · ${arg}` : ''} · 한 사람만 가입할 수 있어요${config.inviteOnly ? '' : ' · 지금은 INVITE_ONLY가 꺼져 있어 누구나 가입돼요'})`);
  } else if (cmd === 'invites') {
    const rows = listInvites(db);
    if (!rows.length) console.log('만든 초대 코드가 없어요');
    for (const r of rows) console.log(`${r.code}  ${day(r.created_at)}  ${r.used_at ? `가입함 ${day(r.used_at)} ${safe(r.used_email ?? '(탈퇴)')}` : '안 씀'}  ${safe(r.note)}`);
  } else if (cmd === 'reset') {
    const t = createReset(db, arg);
    if (!t) { console.error('그 이메일로 가입한 계정이 없어요'); code = 1; }
    else console.log(`${web}/login/reset#token=${t}\n(${RESET_HOURS}시간 안에 한 번만 쓸 수 있어요. 이 주소는 반드시 가입한 이메일 ${safe(arg).trim().toLowerCase()}로만 보내 주세요 — 다른 주소에서 온 요청이면 보내지 마세요)`);
  } else if (cmd === 'feedback') {
    const rows = listFeedback(db, Math.max(1, Math.min(500, Number(arg) || 30)));
    if (!rows.length) console.log('받은 의견이 없어요');
    for (const r of rows) console.log(`── ${day(r.created_at)}  ${safe(r.email ?? '(탈퇴)')}  ${safe(r.path)}\n${safe(r.text)}\n`);
  } else {
    console.log('쓰는 법: invite "메모" | invites | reset 이메일 | feedback [개수]');
    code = cmd ? 1 : 0;
  }
} finally { db.close(); }
process.exit(code);
