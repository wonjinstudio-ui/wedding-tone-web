// Node API(03_web/server)와 주고받는 함수와 타입. 같은 주소(/api, next.config rewrites)라 쿠키 로그인이 그대로 동작.

export class ApiError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}

async function req<T>(method: string, path: string, body?: unknown, init: RequestInit = {}): Promise<T> {
  const r = await fetch(path, {
    method,
    credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...init,
  });
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : null;
  if (!r.ok) {
    const { error, ...rest } = (data || {}) as { error?: string };
    throw new ApiError(r.status, error || (r.status === 401 ? "로그인이 필요해요" : "잠시 뒤에 다시 시도해 주세요"), rest);
  }
  return data as T;
}

export type User = { id: string; email: string | null; name: string | null; free_weddings_left: number; created_at?: string; has_password?: boolean;
  sub_until?: string | null };   // 월 무제한 끝나는 시각(기간 중일 때만)
export type JobView = {
  id: string; kind: "prepare" | "learn" | "export" | "delete"; state: "queued" | "running" | "done" | "failed" | "canceled";
  progress: number; message: string | null; result: Record<string, unknown> | null; error: string | null;
  created_at: string; finished_at: string | null;
  elapsed_s?: number | null;   // 진행 중이면 시작한 뒤 지난 초(서버 시계) — 남은 시간 계산(lib/eta.ts)
  look_name?: string | null;   // 내보내기: 만들 때 고른 필터 이름(ZIP 이름에도 들어감)
};
export type Stage = "uploading" | "analyzing" | "analyze_failed" | "editing" | "learning" | "exporting" | "exported" | "link_only" | "deleting";
export type Wedding = {
  id: string; title: string; paid: boolean; paid_via: string | null; created_at: string; delete_at: string;
  uploaded: number | null; planned?: number | null; stage: Stage; job?: JobView;
  share_submitted_at?: string | null; share_picked?: number;   // 신랑·신부 셀렉 완료(목록 줄)
  share_until?: string | null;   // 신랑·신부 링크가 열려 있는 마지막 날(링크 없으면 null)
  share_open?: boolean; share_opened_at?: string | null; share_limit?: number | null;   // 신랑·신부 현황(목록 줄, 2026-12-09, lib/couple.ts)
  progress?: { photos: number; zones: number; references_saved: number; fix_total: number; fix_done: number; learned: boolean; next: string;
    suspects: number; suspects_undecided: number; excluded: number; select_done: boolean };
};
export type Zone = { zone: number; n: number; cct: number | null; ev?: number | null; t0?: string | null; t1?: string | null; ref: number; ref_cct: number | null; settings: Settings | null;
  /** '자동' 버튼이 넣는 값(작가 평소 손, 2026-12-09). 계산 못 했으면 null */
  auto?: Settings | null };
export type Settings = { exposure: number; temp: number | null; tint: number; contrast: number; highlights: number; shadows: number; saturation: number;
  sharpen?: number; vignette?: number } & Partial<Record<CbKey, number>>;
// 색 균형(2026-12-09): 그림자(sh)·중간(mid)·밝은 부분(hi) × r=시안↔레드, g=마젠타↔그린, b=옐로↔블루 (−100~100)
export type CbRange = "sh" | "mid" | "hi";
export type CbKey = `cb_${CbRange}_${"r" | "g" | "b"}`;
export const CB_KEYS = (["sh", "mid", "hi"] as const).flatMap((r) => (["r", "g", "b"] as const).map((c) => `cb_${r}_${c}` as CbKey));
export type FixItem = { id: number; zone: number; ref: number; dx: number; dm: number; dg: number; done: boolean; excluded?: boolean };
export type Photo = { id: number; name: string; time: string; zone: number; is_ref: boolean; fixed: boolean; dx: number | null; excluded: boolean; suspect: boolean;
  dm?: number | null; dg?: number | null;   // 배운(또는 따로 조정한) 색온도(미레드, +따뜻)·틴트
  adjusted?: boolean };                      // 전체 확인에서 '이 사진만 따로 조정'한 사진(2026-12-08)
export type Box = [number, number, number, number];
export type Suspect = { id: number; name: string; reason: string; burst: number[]; best: number | null; face: Box | null; best_face: Box | null; same_person?: boolean; decision: "drop" | "keep" | null };
export type Decision = "drop" | "keep" | null;
/** 버려질 장면(2026-12-09): 엔진이 뺀 사진. decision drop = 버림(다운로드 제외), keep = 작가가 살림 */
export type Discard = { id: number; name: string | null; reason: "blur" | "dark"; zone: number | null; decision: "drop" | "keep" };
export type LookItem = { key: string; name: string; desc: string; builtin: boolean; adjust?: Record<string, number> };
/** 필터: 이름 그대로, 또는 조정한 필터 {base, strength(0~1.5), adjust(화면 값)} — 엔진 looks.resolve */
/** 작가 설정(계정에 저장): 고른 필터 · 필터별 조정값 */
export type LookAdj = { strength: number; adjust: Record<string, number> };
/** 피부 톤(필터와 따로, 겹쳐 씀): 엔진 looks.SKIN_TONES. s는 강도 0~1.5 */
export type SkinTone = { key: "milky" | "lively" | "warm"; s: number };
/** 지난 결혼식 기준 컷의 스타일 값(서버가 기준 컷 저장 때 기록, 2026-11-25 C2) */
export type RefStyle = { wedding: string; title: string; values: Record<"contrast" | "saturation" | "sharpen" | "vignette", number> & Partial<Record<CbKey, number>> };
/** 작가 정보(2026-12-09): 계정에 하나, show가 켜져 있으면 모든 신랑·신부 페이지에 보임 */
export type Studio = { name: string; phone: string; email: string; show: boolean };
export type AccountPrefs = { look: string | null; lookAdj: Record<string, LookAdj>; skin?: SkinTone | null; refStyle?: RefStyle; studio?: Studio | null };
/** 신랑·신부 링크(2026-12-08) */
export type Share = { url: string; pin: string; created_at: string };
/** 촬영 정보(로컬 저장소에서만 옴, 없는 값은 빠짐) */
export type Exif = { iso?: number; focal?: number; fnumber?: number; shutter?: string };
export type Pick = { name: string; picked: boolean; note: string; updated_at?: string };
/** 셀렉(2026-12-08 개편): limit 고를 장수(null이면 제한 없음), submitted_at '다 골랐어요' 누른 시각, picked 지금 갤러리에 있는 하트 수 */
export type SelectState = { limit: number | null; submitted_at: string | null; picked: number };
/** until 링크 닫히는 날, zip_until 전체 받기(ZIP) 끝나는 날(null이면 이미 지움), can_extend 30일 더 늘릴 수 있음 */
export type LinkPeriod = { until: string | null; zip_until: string | null; can_extend: boolean };
/** 작가 현황(2026-12-09): 링크를 처음·마지막으로 연 시각, 마지막으로 하트·메모를 바꾼 시각 */
export type CoupleSeen = { opened_at: string | null; seen_at: string | null; last_pick_at: string | null };
export type ShareInfo = { share: Share | null; ready: boolean; photos: number; delete_at: string; picks: Pick[] } & SelectState & LinkPeriod & CoupleSeen;
export type Gallery = { title: string; photographer: string | null; studio?: { name: string | null; phone: string | null; email: string | null } | null; delete_at: string; until: string; zip_until: string | null; photos: Pick[] } & SelectState;
/** 가입 전 체험(2026-12-08) */
export type TrialPhoto = { id: number; name: string; zone: number; is_ref: boolean };
export type TrialStatus = { trial: { delete_at: string; max_photos: number }; uploaded: number; stage: "uploading" | "analyzing" | "ready" | "failed";
  job?: JobView; zones?: number; photos?: TrialPhoto[]; warnings?: string[]; nowb?: boolean };
/** 내 작업 기록(2026-12-08): 실제 일어난 일만 */
export type HistoryRow = { id: string; title: string; created_at: string; deleted: boolean; paid_via: string | null; photos: number | null;
  zones: number | null; fixes: number | null; exported_photos: number | null; exports: number; couple_picks: number };
export type History = { weddings: HistoryRow[]; ref_style: RefStyle | null; totals: { weddings: number; exported: number; photos_exported: number } };
export type LookSpec = string | { base: string | null; strength: number; adjust: Record<string, number>; skin?: SkinTone } | null;

export const api = {
  me: () => req<{ user: User }>("GET", "/api/me"),
  exif: (id: string, name: string) => req<Exif>("GET", `/api/weddings/${id}/exif/${encodeURIComponent(name)}`),
  prefs: () => req<{ prefs: AccountPrefs }>("GET", "/api/me/prefs"),
  savePrefs: (p: Partial<AccountPrefs>) => req<{ prefs: AccountPrefs }>("PUT", "/api/me/prefs", p),
  signup: (email: string, password: string, agree: boolean, invite?: string) =>
    req<{ user: User }>("POST", "/api/auth/signup", { email, password, agree, ...(invite ? { invite } : {}) }),
  /** 로그인 화면 설정(2026-12-09 베타): 초대 전용인지, 카카오·구글 키가 있는지 */
  authOptions: () => req<{ invite_only: boolean; google: boolean; kakao: boolean }>("GET", "/api/auth/options"),
  /** 운영자가 보낸 비밀번호 다시 만들기 링크의 토큰으로 새 비밀번호 정하기(바꾸면 바로 로그인) */
  resetPassword: (token: string, password: string) => req<{ user: User }>("POST", "/api/auth/reset", { token, password }),
  /** 의견 보내기(2026-12-09 베타) */
  feedback: (text: string, path: string, weddingId?: string) =>
    req<{ ok: boolean }>("POST", "/api/feedback", { text, path, ...(weddingId ? { wedding_id: weddingId } : {}) }),
  /** 계정 탈퇴: 이메일 가입은 비밀번호, 구글·카카오 가입은 confirm '탈퇴' */
  deleteAccount: (body: { password?: string; confirm?: string }) => req<{ ok: boolean; weddings_deleted: number }>("DELETE", "/api/me", body),
  login: (email: string, password: string) => req<{ user: User }>("POST", "/api/auth/login", { email, password }),
  logout: () => req("POST", "/api/auth/logout"),

  weddings: () => req<{ weddings: Wedding[] }>("GET", "/api/weddings"),
  createWedding: (title: string) => req<{ wedding: Wedding }>("POST", "/api/weddings", { title }),
  wedding: (id: string) => req<{ wedding: Wedding; jobs: JobView[]; can_download: boolean; price_krw: number; sub_krw: number; sub_until: string | null }>("GET", `/api/weddings/${id}`),
  deleteWedding: (id: string) => req("DELETE", `/api/weddings/${id}`),
  uploadPlan: (id: string, files: { name: string; size: number }[]) =>
    req<{ targets: { name: string; method: string; url: string }[]; skip?: string[] }>("POST", `/api/weddings/${id}/uploads`, { files }),
  analyze: (id: string) => req<{ job: string }>("POST", `/api/weddings/${id}/analyze`),
  learn: (id: string) => req<{ job: string }>("POST", `/api/weddings/${id}/learn`),
  exportZip: (id: string, look: LookSpec, lookName?: string) => req<{ job: string }>("POST", `/api/weddings/${id}/export`, { look, look_name: lookName }),
  job: (id: string, job: string) => req<{ job: JobView }>("GET", `/api/weddings/${id}/jobs/${job}`),
  cancelJob: (id: string, job: string) => req("POST", `/api/weddings/${id}/jobs/${job}/cancel`),
  /** 개발용 결제. plan: 'wedding'(이 결혼식 1건) | 'month'(월 무제한 30일) */
  devPay: (id: string, plan: "wedding" | "month" = "wedding") => req("POST", `/api/weddings/${id}/pay/dev`, { plan }),
  history: () => req<History>("GET", "/api/me/history"),

  // 신랑·신부 링크: 작가 쪽
  share: (id: string) => req<ShareInfo>("GET", `/api/weddings/${id}/share`),
  createShare: (id: string, limit?: number) => req<{ share: Share; limit: number | null }>("POST", `/api/weddings/${id}/share`, limit != null ? { limit } : undefined),
  setShareLimit: (id: string, limit: number) => req<{ limit: number }>("PATCH", `/api/weddings/${id}/share`, { limit }),
  reopenShare: (id: string) => req("POST", `/api/weddings/${id}/share/reopen`),
  extendShare: (id: string) => req<{ until: string; can_extend: boolean }>("POST", `/api/weddings/${id}/share/extend`),
  deleteShare: (id: string) => req("DELETE", `/api/weddings/${id}/share`),
  // 신랑·신부 링크: 신랑·신부 쪽(로그인 없음, 비밀번호 4자리 쿠키)
  galleryUnlock: (token: string, pin: string) => req("POST", `/api/g/${token}/unlock`, { pin }),
  gallery: (token: string) => req<Gallery>("GET", `/api/g/${token}`),
  galleryPick: (token: string, name: string, v: { picked?: boolean; note?: string }) =>
    req<Pick>("PUT", `/api/g/${token}/picks/${encodeURIComponent(name)}`, v),
  gallerySubmit: (token: string) => req<{ submitted_at: string }>("POST", `/api/g/${token}/submit`),

  // 가입 전 체험
  trialStart: () => req<{ trial: { delete_at: string; max_photos: number } }>("POST", "/api/trial"),
  trial: () => req<TrialStatus>("GET", "/api/trial"),
  trialUploadPlan: (files: { name: string; size: number }[]) =>
    req<{ targets: { name: string; method: string; url: string }[]; skip?: string[] }>("POST", "/api/trial/uploads", { files }),
  trialAnalyze: () => req<{ job: string }>("POST", "/api/trial/analyze"),
  trialDelete: () => req("DELETE", "/api/trial"),

  zones: (id: string) => req<Zone[]>("GET", `/api/weddings/${id}/zones`),
  candidates: (id: string, z: number, n = 12) => req<{ zone: number; current_ref: number; candidates: number[] }>("GET", `/api/weddings/${id}/zones/${z}/candidates?n=${n}`),
  // 화이트 밸런스 스포이트: x,y(0~1)를 흰색으로 만드는 색온도·틴트(저장 안 함)
  /** 화이트 밸런스 스포이트: 기본은 아이보리(드레스) 기준으로 아주 살짝 따뜻하게, pure면 완전한 흰색 */
  pickWhite: (id: string, pid: number, x: number, y: number, pure = false) =>
    req<{ temp: number; tint: number; limited: boolean; clipped: boolean; shaded: boolean; exact: { temp: number; tint: number } }>("POST", `/api/weddings/${id}/photos/${pid}/white`, { x, y, pure }),
  saveReference: (id: string, z: number, settings: Partial<Settings>, refId?: number) =>
    req("PUT", `/api/weddings/${id}/zones/${z}/reference`, { settings, ...(refId !== undefined ? { ref_id: refId } : {}) }),
  /** 저장 안 한 장면의 기준 사진만 바꿈(값은 저장하지 않음) */
  changeReferencePhoto: (id: string, z: number, refId: number) =>
    req("PUT", `/api/weddings/${id}/zones/${z}/reference`, { ref_id: refId, ref_only: true }),
  fixes: (id: string) => req<{ items: FixItem[]; colors: Record<string, string> }>("GET", `/api/weddings/${id}/fixes`),
  saveFix: (id: string, pid: number, v: { dx: number; dm: number; dg: number }) => req("PUT", `/api/weddings/${id}/fixes/${pid}`, v),
  /** 전체 확인 '이 사진만 따로 조정'(직접 맞추기 목록 밖 사진도). reset이면 자동 값으로 */
  adjustPhoto: (id: string, pid: number, v: { dx: number; dm: number; dg: number } | { reset: true }) =>
    req<{ ok: boolean; adjusted?: boolean }>("PUT", `/api/weddings/${id}/fixes/${pid}`, v),
  photos: (id: string, q: { zone?: number; offset?: number; limit?: number } = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
    return req<{ total: number; offset: number; items: Photo[] }>("GET", `/api/weddings/${id}/photos?${p}`);
  },
  looks: () => req<LookItem[]>("GET", "/api/looks"),
  suspects: (id: string) => req<{ items: Suspect[] }>("GET", `/api/weddings/${id}/suspects`),
  discards: (id: string) => req<{ items: Discard[] }>("GET", `/api/weddings/${id}/discards`),
  decide: (id: string, pid: number, decision: Decision) => req("PUT", `/api/weddings/${id}/decisions/${pid}`, { decision }),
  selectDone: (id: string) => req("POST", `/api/weddings/${id}/select-done`, {}),
};

/** 미리보기 그림 주소(GET). mode: learn | ref | zone0 | before */
export function renderUrl(id: string, pid: number, o: { mode?: string; edge?: number; look?: string | null; dx?: number; dm?: number; dg?: number; v?: string | number } = {}) {
  const p = new URLSearchParams({ mode: o.mode || "learn", edge: String(o.edge || 1600) });
  if (o.look) p.set("look", o.look);
  for (const k of ["dx", "dm", "dg"] as const) if (o[k]) p.set(k, String(o[k]));
  if (o.v !== undefined) p.set("v", String(o.v));                 // 값이 바뀌면 브라우저 캐시를 피하려고
  return `/api/weddings/${id}/photos/${pid}/render?${p}`;
}

export const trialRenderUrl = (pid: number, mode: "before" | "after", edge = 1200) => `/api/trial/photos/${pid}/render?mode=${mode}&edge=${edge}`;
export const galleryPhotoUrl = (token: string, name: string, size: "thumb" | "full" = "thumb", download = false) =>
  `/api/g/${token}/photo/${encodeURIComponent(name)}?size=${size}${download ? "&download=1" : ""}`;

/** 슬라이더 값으로 미리보기(POST) → 그림 Blob */
export async function renderWith(id: string, pid: number, body: { settings?: Partial<Settings>; look?: LookSpec; mode?: string; edge?: number; delta?: [number, number, number] }, signal?: AbortSignal) {
  const r = await fetch(`/api/weddings/${id}/photos/${pid}/render`, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
  if (!r.ok) throw new ApiError(r.status, "미리보기를 만들지 못했어요");
  return r.blob();
}

// ---------- 기능 켜고 끄기 ----------
// 흔들림·초점 의심 보기: 2026-11-24 숨김(페르소나 2차: 17장 중 진짜 3장, 눈물 닦는 신부가 또 잡힘).
// 엔진은 분석 때 계속 재서 결혼식 DB(cull·lite_sharp 표)에 기록만 남김. 판정을 고친 뒤 true로 바꾸면 전체 확인에 버튼이 다시 나옴.
export const FEATURES = { blurSuspects: false } as const;

// ---------- 고정 문구 (DESIGN.md 11절 — 이 문장만 쓰기) ----------
export const COPY = {
  trial: "첫 결혼식 1건은 다운로드까지 무료예요 (최대 2,500장).",
  payWhen: "결제는 다운로드할 때만 해요.",
  retention: "올린 사진과 결과는 14일 뒤 자동으로 지워져요.",
  retentionLink: "신랑·신부 링크를 열어 두면 링크 사진과 하트·메모만 링크가 닫힐 때까지 남아요.",
  noTraining: "올린 사진은 다른 작가나 AI 학습에 쓰지 않아요.",
  output: "긴 변 2400px JPG · 원본 파일 이름과 촬영 날짜 그대로.",
  leave: "창을 닫아도 계속돼요. 다시 들어오면 이어서 볼 수 있어요.",   // 알림은 허용한 작가에게만 가므로 약속하지 않음(2026-11-23)
  edge: "과거 보정본 수천 장 없이, 이 결혼식 안에서 바로 배워요.",
  // 2026-12-08 (28번 배울 점)
  noPay: "결과가 마음에 안 들면 결제하지 않아도 돼요.",
  try: "가입 없이 사진 10장까지 · 결과는 화면에서만 보여요 · 1시간 뒤 자동으로 지워져요.",
  trySignedIn: "사진 10장까지 · 결과는 화면에서만 보여요 · 1시간 뒤 자동으로 지워져요.",
  share: "신랑·신부는 링크와 비밀번호 4자리로 로그인 없이 사진을 보고 받을 수 있어요. 고른 사진과 메모는 이 화면에 모여요.",
  // 2026-12-08 메인 페이지(소개): 가격 구역 위·바닥글, 얼굴 쓰임 안내
  trialFree: "지금은 시험 운영 중이라 무료예요.",
  faces: "얼굴은 위치와 밝기를 맞추는 데만 쓰고, 누구인지 알아보지 않아요.",
} as const;

// ---------- 가격 (DESIGN.md 11절, 2026-12-08 결정 — 정식 출시 뒤) ----------
// 월 무제한은 결제한 날부터 30일, 자동으로 다시 결제되지 않음. 첫 결혼식 1건 무료는 COPY.trial.
export const PRICE = { wedding: 14900, month: 39000 } as const;

export const fmt = {
  n: (v: number) => v.toLocaleString("ko-KR"),
  krw: (v: number) => `${v.toLocaleString("ko-KR")}원`,
  signed: (v: number, digits = 0) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(digits),
  daysLeft: (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400e3)),
  date: (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { month: "long", day: "numeric" }),
};
