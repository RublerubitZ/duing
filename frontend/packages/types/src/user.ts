// Global role (시스템 전역). Club-scoped role 은 ClubMemberRole 참조.
export type UserRole = 'STUDENT' | 'ADMIN';

export type Grade = 'FRESHMAN' | 'SOPHOMORE' | 'JUNIOR' | 'SENIOR' | 'ON_LEAVE' | 'GRADUATED';

export const GRADE_DISPLAY_NAME: Record<Grade, string> = {
  FRESHMAN: '1학년',
  SOPHOMORE: '2학년',
  JUNIOR: '3학년',
  SENIOR: '4학년',
  ON_LEAVE: '휴학생',
  GRADUATED: '졸업생',
};

export const GRADE_OPTIONS: ReadonlyArray<Grade> = [
  'FRESHMAN',
  'SOPHOMORE',
  'JUNIOR',
  'SENIOR',
  'ON_LEAVE',
  'GRADUATED',
];

export type College =
  | 'PUBLIC_LEADERS'
  | 'GLOBAL_BUSINESS'
  | 'SOCIAL_SCIENCE'
  | 'HEALTH_BIO'
  | 'IT_ENGINEERING'
  | 'DESIGN_ART'
  | 'EDUCATION'
  | 'REHABILITATION'
  | 'NURSING'
  | 'GLOCAL_LIFE'
  | 'INTERNATIONAL'
  | 'SPORTS_LEISURE'
  | 'CULTURE_CONTENTS'
  | 'FREE_MAJOR';

export const COLLEGE_DISPLAY_NAME: Record<College, string> = {
  PUBLIC_LEADERS: '공공인재대학',
  GLOBAL_BUSINESS: '글로벌경영대학',
  SOCIAL_SCIENCE: '사회과학대학',
  HEALTH_BIO: '보건바이오대학',
  IT_ENGINEERING: 'IT·공과대학',
  DESIGN_ART: '디자인예술대학',
  EDUCATION: '사범대학',
  REHABILITATION: '재활과학대학',
  NURSING: '간호대학',
  GLOCAL_LIFE: '글로컬라이프대학',
  INTERNATIONAL: '국제대학',
  SPORTS_LEISURE: '체육레저학부',
  CULTURE_CONTENTS: '문화콘텐츠학부',
  FREE_MAJOR: '자유전공학부',
};

export function isCollege(value: unknown): value is College {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(COLLEGE_DISPLAY_NAME, value);
}

export const COLLEGE_OPTIONS: ReadonlyArray<College> = [
  'PUBLIC_LEADERS',
  'GLOBAL_BUSINESS',
  'SOCIAL_SCIENCE',
  'HEALTH_BIO',
  'IT_ENGINEERING',
  'DESIGN_ART',
  'EDUCATION',
  'REHABILITATION',
  'NURSING',
  'GLOCAL_LIFE',
  'INTERNATIONAL',
  'SPORTS_LEISURE',
  'CULTURE_CONTENTS',
  'FREE_MAJOR',
];

export type User = {
  id: number;
  studentId: string;
  name: string;
  phone: string;
  grade: Grade;
  role: UserRole;
  // BE 미배포 전환기에 실제로 부재할 수 있어 옵셔널.
  college?: College;
  major?: string;
};

export type UpdateProfilePayload = {
  name: string;
  grade: Grade;
  // BE null=기존 값 유지 시맨틱 — 변경하지 않을 필드는 생략한다.
  college?: College;
  major?: string;
};

export type ChangePasswordPayload = {
  currentPassword: string;
  newPassword: string;
};

export type SignupPayload = {
  studentId: string;
  name: string;
  password: string;
  grade: Grade;
  college: College;
  major: string;
  verificationToken: string;
  termsOfServiceAgreed: boolean;
  privacyPolicyAgreed: boolean;
};

export type LoginPayload = {
  studentId: string;
  password: string;
  /** 웹 전용 — 쿠키 지속성(Persistent/Session). 생략 시 false. 모바일(Bearer) 서버는 무시한다. */
  rememberMe?: boolean;
};

export type LoginResult = {
  accessToken: string;
  tokenType: 'Bearer';
  /** PR-1 부터 서버가 반환 — 웹(쿠키 모드)은 사용하지 않고 RN(PR-4)이 Secure Storage 에 보관한다. */
  refreshToken?: string;
  user: User;
};

export type WebLoginResult = {
  user: User;
};

export type KakaoLoginPayload = {
  /** 카카오가 돌아올 주소에 실어 준 인가 코드(일회용). */
  code: string;
  rememberMe?: boolean;
};

/**
 * 카카오 로그인 결과. 연결된 회원이면 linked=true 와 user 가 오고(쿠키로 세션이 열린다),
 * 아니면 linked=false 와 10분짜리 연결 증표가 온다. kakaoNickname 은 닉네임 동의를 받지 못하면 null 이다.
 */
export type KakaoLoginResult = {
  linked: boolean;
  user: User | null;
  linkTicket: string | null;
  kakaoNickname: string | null;
};

export type KakaoLinkTicket = {
  linkTicket: string;
  kakaoNickname: string | null;
};

export type LinkKakaoPayload = {
  linkTicket: string;
  currentPassword: string;
};

export type KakaoLinkStatus = {
  linked: boolean;
  /** 연결한 시각(ISO-8601 UTC). 연결이 없으면 null. */
  linkedAt: string | null;
};

export type StartPhoneVerificationPayload = {
  phone: string;
};

export type PhoneVerificationSession = {
  verificationToken: string;
  code: string;
  moNumber: string;
  qrCode: string | null;
  expiresAt: string;
  expiresInSeconds: number;
};

export type PhoneVerificationStatusValue = 'PENDING' | 'VERIFIED' | 'EXPIRED';

export type PhoneVerificationStatus = {
  status: PhoneVerificationStatusValue;
  expiresInSeconds: number;
  maskedPhone: string | null;
};

export type ChangePhonePayload = {
  verificationToken: string;
  currentPassword: string;
};

export type RequestPasswordResetPayload = {
  studentId: string;
};

export type PasswordResetSession = PhoneVerificationSession & {
  maskedPhone: string;
};

export type CompletePasswordResetPayload = {
  verificationToken: string;
  newPassword: string;
};

export type SessionPlatform = 'WEB' | 'IOS' | 'ANDROID' | 'UNKNOWN';

export type MySession = {
  sessionId: number;
  platform: SessionPlatform;
  deviceLabel: string | null;
  lastUsedAt: string;
  current: boolean;
};
