import type {
  AdminAssemblyDonation,
  AdminAssemblyInfo,
  AdminAssemblyPrepaid,
  AdminAssemblySponsorship,
  AssemblyDonationCategory,
  AssemblyDonationStatus,
  SaveAdminAssemblyDonationPayload,
  SaveAdminAssemblyPrepaidPayload,
  UpdateAdminAssemblyInfoPayload,
  UpdateAdminAssemblySponsorshipPayload,
} from '@duing/types';

export type ParsedForm<TPayload> = { payload: TPayload } | { error: string };

/** 0 이상의 정수만 받는다. 빈칸·소수·음수·글자는 null. */
export function parseCount(text: string): number | null {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

const countText = (count: number | null) => (count === null ? '' : String(count));
const textOrNull = (text: string) => text.trim() || null;

// 일시는 오프셋 없는 KST 벽시계 문자열이라 Date 를 거치지 않는다 — 거치면 기기 시간대로 밀린다.
const toLocalInput = (wallClock: string | null) => wallClock?.slice(0, 16) ?? '';
const toWallClock = (localInput: string) => (localInput ? `${localInput.slice(0, 16)}:00` : null);

export type AgendaLine = { id: number; text: string };

export type AssemblyInfoForm = {
  slogan: string;
  message: string;
  startsAt: string;
  entryStartsAt: string;
  place: string;
  eligibility: string;
  agenda: AgendaLine[];
  entryGuide: string;
};

export function toInfoForm(info: AdminAssemblyInfo): AssemblyInfoForm {
  return {
    slogan: info.slogan ?? '',
    message: info.message ?? '',
    startsAt: toLocalInput(info.startsAt),
    entryStartsAt: toLocalInput(info.entryStartsAt),
    place: info.place ?? '',
    eligibility: info.eligibility ?? '',
    agenda: info.agenda.map((text, index) => ({ id: index, text })),
    entryGuide: info.entryGuide ?? '',
  };
}

export function toInfoPayload(form: AssemblyInfoForm): UpdateAdminAssemblyInfoPayload {
  return {
    slogan: textOrNull(form.slogan),
    message: textOrNull(form.message),
    startsAt: toWallClock(form.startsAt),
    entryStartsAt: toWallClock(form.entryStartsAt),
    place: textOrNull(form.place),
    eligibility: textOrNull(form.eligibility),
    agenda: form.agenda.map((line) => line.text.trim()).filter((text) => text !== ''),
    entryGuide: textOrNull(form.entryGuide),
  };
}

export type SponsorshipForm = {
  title: string;
  body: string;
  currentAmount: string;
  targetAmount: string;
  sponsorCount: string;
};

export function toSponsorshipForm(sponsorship: AdminAssemblySponsorship): SponsorshipForm {
  return {
    title: sponsorship.title ?? '',
    body: sponsorship.body ?? '',
    currentAmount: String(sponsorship.currentAmount),
    targetAmount: countText(sponsorship.targetAmount),
    sponsorCount: countText(sponsorship.sponsorCount),
  };
}

export function parseSponsorshipForm(
  form: SponsorshipForm,
): ParsedForm<UpdateAdminAssemblySponsorshipPayload> {
  const currentAmount = parseCount(form.currentAmount);
  if (currentAmount === null) return { error: '현재 금액은 0 이상의 숫자로 입력해주세요.' };
  const targetAmount = parseCount(form.targetAmount);
  if (form.targetAmount.trim() !== '' && !targetAmount) {
    return { error: '목표 금액은 1 이상의 숫자로 입력해주세요.' };
  }
  const sponsorCount = parseCount(form.sponsorCount);
  if (form.sponsorCount.trim() !== '' && sponsorCount === null) {
    return { error: '후원자 수는 0 이상의 숫자로 입력해주세요.' };
  }
  return {
    payload: {
      title: textOrNull(form.title),
      body: textOrNull(form.body),
      currentAmount,
      targetAmount,
      sponsorCount,
    },
  };
}

export type PrepaidForm = {
  store: string;
  item: string;
  totalQuantity: string;
  remainingQuantity: string;
  usageGuide: string;
  visible: boolean;
};

export function toPrepaidForm(prepaid: AdminAssemblyPrepaid | null): PrepaidForm {
  return {
    store: prepaid?.store ?? '',
    item: prepaid?.item ?? '',
    totalQuantity: countText(prepaid?.totalQuantity ?? null),
    remainingQuantity: countText(prepaid?.remainingQuantity ?? null),
    usageGuide: prepaid?.usageGuide ?? '',
    visible: prepaid?.visible ?? true,
  };
}

export function parsePrepaidForm(form: PrepaidForm): ParsedForm<SaveAdminAssemblyPrepaidPayload> {
  const store = form.store.trim();
  const item = form.item.trim();
  if (!store || !item) return { error: '매장과 품목을 입력해주세요.' };
  const totalQuantity = parseCount(form.totalQuantity);
  if (!totalQuantity) return { error: '전체 수량은 1 이상의 숫자로 입력해주세요.' };
  const remainingQuantity = parseCount(form.remainingQuantity);
  if (remainingQuantity === null) {
    return { error: '남은 수량은 0 이상의 숫자로 입력해주세요.' };
  }
  if (remainingQuantity > totalQuantity) {
    return { error: '남은 수량은 전체 수량보다 클 수 없습니다.' };
  }
  return {
    payload: {
      store,
      item,
      totalQuantity,
      remainingQuantity,
      usageGuide: textOrNull(form.usageGuide),
      visible: form.visible,
    },
  };
}

/** 글 칸 — 저장할 때 빈칸은 null 이 된다. */
export type DonationTextField =
  | 'title'
  | 'donor'
  | 'content'
  | 'period'
  | 'pickupPlace'
  | 'pickupTime'
  | 'pickupMethod'
  | 'caution'
  | 'story'
  | 'sourceUrl'
  | 'inquiryUrl'
  | 'adminMemo';

export type DonationForm = Record<DonationTextField, string> & {
  categories: AssemblyDonationCategory[];
  status: AssemblyDonationStatus;
  visible: boolean;
};

export function toDonationForm(donation: AdminAssemblyDonation | null): DonationForm {
  return {
    title: donation?.title ?? '',
    donor: donation?.donor ?? '',
    categories: donation?.categories ?? [],
    content: donation?.content ?? '',
    period: donation?.period ?? '',
    pickupPlace: donation?.pickupPlace ?? '',
    pickupTime: donation?.pickupTime ?? '',
    pickupMethod: donation?.pickupMethod ?? '',
    caution: donation?.caution ?? '',
    story: donation?.story ?? '',
    status: donation?.status ?? 'NEEDS_CHECK',
    sourceUrl: donation?.sourceUrl ?? '',
    inquiryUrl: donation?.inquiryUrl ?? '',
    adminMemo: donation?.adminMemo ?? '',
    visible: donation?.visible ?? true,
  };
}

const isHttpsUrlOrEmpty = (text: string) => /^$|^https:\/\/\S+$/.test(text.trim());

export function parseDonationForm(form: DonationForm): ParsedForm<SaveAdminAssemblyDonationPayload> {
  const title = form.title.trim();
  const content = form.content.trim();
  if (!title || !content) return { error: '제목과 후원 내용을 입력해주세요.' };
  if (form.categories.length === 0) return { error: '분류를 하나 이상 골라주세요.' };
  if (!isHttpsUrlOrEmpty(form.sourceUrl) || !isHttpsUrlOrEmpty(form.inquiryUrl)) {
    return { error: '링크는 https:// 로 시작하는 주소로 입력해주세요.' };
  }
  return {
    payload: {
      title,
      donor: textOrNull(form.donor),
      categories: form.categories,
      content,
      period: textOrNull(form.period),
      pickupPlace: textOrNull(form.pickupPlace),
      pickupTime: textOrNull(form.pickupTime),
      pickupMethod: textOrNull(form.pickupMethod),
      caution: textOrNull(form.caution),
      story: textOrNull(form.story),
      status: form.status,
      sourceUrl: textOrNull(form.sourceUrl),
      inquiryUrl: textOrNull(form.inquiryUrl),
      adminMemo: textOrNull(form.adminMemo),
      visible: form.visible,
    },
  };
}
