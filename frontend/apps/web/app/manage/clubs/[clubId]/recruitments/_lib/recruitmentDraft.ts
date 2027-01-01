/** AI 초안 사용 — 요청만 했으면 requested, 적용한 채면(적용 뒤 고친 것 포함) applied. 측정에만 쓴다. */
export type AiDraftUsage = 'none' | 'requested' | 'applied';

/**
 * 신규 모집 작성 폼의 로컬 임시저장 — 작성 중 이탈(새로고침·오탭 닫기)에서 입력을 되살린다.
 * 서버에 저장하지 않으므로 같은 브라우저에서만 유효하고, 사용자·동아리 쌍마다 한 벌만 둔다.
 */
export type RecruitmentDraftValues = Partial<{
  title: string;
  content: string;
  startDate: string;
  endDate: string;
  isAlwaysOpen: boolean;
  capacity: number;
  applicationMode: 'SELF' | 'EXTERNAL';
  externalFormUrl: string;
  useInterview: boolean;
  interviewStartDate: string;
  interviewEndDate: string;
  showApplicantCount: boolean;
  targetRole: 'MEMBER' | 'OFFICER';
  questionItems: unknown[];
  aiDraftUsage: AiDraftUsage;
}>;

export type RecruitmentDraft = { values: RecruitmentDraftValues; savedAt: number };

/** 임시저장의 보관 단위 — 동아리만으로는 기기를 공유한 다른 운영진의 초안까지 열린다. */
export type DraftOwner = { userId: number; clubId: number };

/** 임시저장 키의 공통 프리픽스 — 로그아웃 정리(operatorLocalState)가 이 값으로 훑는다. */
export const RECRUITMENT_DRAFT_KEY_PREFIX = 'duing:recruitment-draft:';

// 사용자 단위로 나누는 이유: 세션 만료로 로그아웃 정리가 돌지 않은 기기에서 같은 동아리의 다른
// 운영진이 로그인하면, 동아리 키만으로는 남이 쓰던 초안이 복원 배너로 뜬다.
// 구 키(`{PREFIX}{clubId}`)는 읽지 않는다 — 아직 릴리스되지 않은 기능이라 이관할 초안이 없고,
// 남은 키는 로그아웃 정리의 프리픽스 스캔이 지운다.
const key = ({ userId, clubId }: DraftOwner) => `${RECRUITMENT_DRAFT_KEY_PREFIX}${userId}:${clubId}`;

// infoMenu.ts 와 같은 try/catch 정책 — localStorage 차단·손상은 기능 저하(임시저장 없음)로만 남긴다.
export function saveRecruitmentDraft(owner: DraftOwner, values: RecruitmentDraftValues): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      key(owner),
      JSON.stringify({ values, savedAt: Date.now() } satisfies RecruitmentDraft),
    );
  } catch {
    // 차단·용량 초과 — 임시저장만 포기하고 작성은 그대로 진행한다.
  }
}

export function loadRecruitmentDraft(owner: DraftOwner): RecruitmentDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key(owner));
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    // 키 존재만 보면 {values:null, savedAt:'x'} 같은 값이 통과해 배너가 "NaN분 전" 을 띄우고
    // "이어서 쓰기" 에서 터진다 — 사용자가 고칠 수 있는 저장소라 타입까지 확인한다.
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('values' in parsed) ||
      typeof parsed.values !== 'object' ||
      parsed.values === null ||
      !('savedAt' in parsed) ||
      typeof parsed.savedAt !== 'number' ||
      !Number.isFinite(parsed.savedAt)
    ) {
      return null;
    }
    return parsed as RecruitmentDraft;
  } catch {
    return null;
  }
}

/** 이 사용자의 임시저장이 동아리를 가리지 않고 하나라도 있는가 — 누구인지 모르면(me 로딩·실패) 있는 것은 모두 센다. */
export function hasRecruitmentDraft(userId: number | undefined): boolean {
  if (typeof window === 'undefined') return false;
  const ownerPrefix =
    userId === undefined ? RECRUITMENT_DRAFT_KEY_PREFIX : `${RECRUITMENT_DRAFT_KEY_PREFIX}${userId}:`;
  try {
    return Object.keys(window.localStorage).some((storedKey) => storedKey.startsWith(ownerPrefix));
  } catch {
    return false;
  }
}

// 임시저장을 지우거나 대기 중인 자동 저장을 무효화할 때마다 오르는 세대(문서·탭마다 하나).
// 그 전에 걸린 자동 저장 타이머가 뒤늦게 돌아 임시저장을 다시 쓰지 않게 한다.
let clearGeneration = 0;

/** 자동 저장 타이머를 걸 때 잡아 두고, 돌 때 다시 읽어 견주는 값. */
export function recruitmentDraftClearGeneration(): number {
  return clearGeneration;
}

/** 이 시점 전에 걸린 자동 저장을 무효로 한다(저장소는 건드리지 않는다). */
export function invalidatePendingRecruitmentDraftSaves(): void {
  clearGeneration += 1;
}

export function clearRecruitmentDraft(owner: DraftOwner): void {
  invalidatePendingRecruitmentDraftSaves();
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key(owner));
  } catch {
    // 위와 동일 — 지우지 못해도 다음 저장이 덮어쓴다.
  }
}
