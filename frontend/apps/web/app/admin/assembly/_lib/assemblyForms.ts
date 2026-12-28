import type {
  AdminAssemblyDonation,
  AdminAssemblyInfo,
  AdminAssemblyPrepaid,
  AdminAssemblyQuorumHistory,
  AdminAssemblySponsorship,
  AssemblyDonationCategory,
  AssemblyDonationStatus,
  SaveAdminAssemblyDonationPayload,
  SaveAdminAssemblyPrepaidPayload,
  UpdateAdminAssemblyInfoPayload,
  UpdateAdminAssemblySponsorshipPayload,
} from '@duing/types';

import {
  formatAgendaItem,
  isDecidedStatus,
  parseAgendaItem,
  sumVotes,
  type AgendaVoteStatus,
} from '@/app/assembly/_lib/agendaVote';

export type ParsedForm<TPayload> = { payload: TPayload } | { error: string };

/** 0 이상의 정수만 받는다. 빈칸·소수·음수·글자는 null. */
export function parseCount(text: string): number | null {
  const trimmed = text.trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : null;
}

/** 서버가 주는 변경 이력 건수. */
const QUORUM_HISTORY_LIMIT = 50;

const countText = (count: number | null) => (count === null ? '' : String(count));
const textOrNull = (text: string) => text.trim() || null;

// 일시는 오프셋 없는 KST 벽시계 문자열이라 Date 를 거치지 않는다 — 거치면 기기 시간대로 밀린다.
const toLocalInput = (wallClock: string | null) => wallClock?.slice(0, 16) ?? '';
const toWallClock = (localInput: string) => (localInput ? `${localInput.slice(0, 16)}:00` : null);

/** voteStatus 가 '' 이면 상정 전 — 표수는 저장하지 않는다. */
export type AgendaLine = {
  id: number;
  text: string;
  voteStatus: AgendaVoteStatus | '';
  approve: string;
  against: string;
  abstain: string;
  invalid: string;
  /** 총 투표수 — 비워 두면 표의 합으로 계산한다. */
  total: string;
  /** 의결 시각 `HH:MM` — 비워 두면 총회 기록에 나오지 않는다. */
  decidedAt: string;
};

export function newAgendaLine(id: number, agendaItem = ''): AgendaLine {
  const { title, vote } = parseAgendaItem(agendaItem);
  return {
    id,
    text: title,
    voteStatus: vote?.status ?? '',
    approve: String(vote?.approve ?? 0),
    against: String(vote?.against ?? 0),
    abstain: String(vote?.abstain ?? 0),
    invalid: String(vote?.invalid ?? 0),
    total: countText(vote?.total ?? null),
    decidedAt: vote?.decidedAt ?? '',
  };
}

function toAgendaItem(line: AgendaLine, agendaNumber: number): ParsedForm<string> {
  const title = line.text.trim();
  if (line.voteStatus === '' || title === '') return { payload: title };
  if (!isDecidedStatus(line.voteStatus)) {
    const agendaItem = formatAgendaItem(title, {
      status: line.voteStatus,
      approve: 0,
      against: 0,
      abstain: 0,
      invalid: 0,
      total: null,
      decidedAt: null,
    });
    return { payload: agendaItem };
  }
  const approve = parseCount(line.approve);
  const against = parseCount(line.against);
  const abstain = parseCount(line.abstain);
  const invalid = parseCount(line.invalid);
  if (approve === null || against === null || abstain === null || invalid === null) {
    return { error: `안건 ${agendaNumber}의 표수는 0 이상의 숫자로 입력해주세요.` };
  }
  const total = parseCount(line.total);
  if (line.total.trim() !== '' && total === null) {
    return { error: `안건 ${agendaNumber}의 총 투표수는 0 이상의 숫자로 입력해주세요.` };
  }
  if (total !== null && total < sumVotes({ approve, against, abstain, invalid })) {
    return { error: `안건 ${agendaNumber}의 총 투표수가 표의 합보다 적어요. 표수를 확인해주세요.` };
  }
  const agendaItem = formatAgendaItem(title, {
    status: line.voteStatus,
    approve,
    against,
    abstain,
    invalid,
    total,
    decidedAt: line.decidedAt || null,
  });
  return { payload: agendaItem };
}

/**
 * 지금 이어지는 충족 상태가 시작된 기록 — 잘못 적었다 고친 값이나 옛 목표 기준 기록은 건너뛴다.
 * 이력은 최신 50건뿐이라, 끝까지 모두 충족이면 시작을 알 수 없어 null 이다.
 */
export function findQuorumReached(
  history: readonly AdminAssemblyQuorumHistory[],
): AdminAssemblyQuorumHistory | null {
  const firstShortIndex = history.findIndex(
    ({ current, target }) => target === null || current < target,
  );
  if (firstShortIndex === -1) {
    return history.length < QUORUM_HISTORY_LIMIT ? (history.at(-1) ?? null) : null;
  }
  return history[firstShortIndex - 1] ?? null;
}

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
    agenda: info.agenda.map((agendaItem, index) => newAgendaLine(index, agendaItem)),
    entryGuide: info.entryGuide ?? '',
  };
}

export function parseInfoForm(form: AssemblyInfoForm): ParsedForm<UpdateAdminAssemblyInfoPayload> {
  const agenda: string[] = [];
  for (const [index, line] of form.agenda.entries()) {
    const parsed = toAgendaItem(line, index + 1);
    if ('error' in parsed) return parsed;
    if (parsed.payload !== '') agenda.push(parsed.payload);
  }
  return {
    payload: {
      slogan: textOrNull(form.slogan),
      message: textOrNull(form.message),
      startsAt: toWallClock(form.startsAt),
      entryStartsAt: toWallClock(form.entryStartsAt),
      place: textOrNull(form.place),
      eligibility: textOrNull(form.eligibility),
      agenda,
      entryGuide: textOrNull(form.entryGuide),
    },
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

export function parseDonationForm(
  form: DonationForm,
): ParsedForm<SaveAdminAssemblyDonationPayload> {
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
