import { formatTimeKst, kstDateString } from '@duing/hooks/datetime';

import { bookingDateLabel } from '@/app/_lib/bookingDisplay';

type AvailabilityNotice = {
  clubName: string | null;
  roundTitle: string;
  deadline: string;
};

/** 가능 시간을 물은 뒤 단체방에 붙일 글 — 지원자 이름은 넣지 않는다. */
export function availabilityNoticeText({ clubName, roundTitle, deadline }: AvailabilityNotice): string {
  return [
    `${clubName ? `[${clubName}] ` : ''}${roundTitle}에서 되는 시간을 골라 주세요.`,
    `마감 ${bookingDateLabel(kstDateString(deadline))} ${formatTimeKst(deadline)}`,
    '두잉에 로그인해 마이페이지 > 지원현황에서 고를 수 있습니다.',
  ].join('\n');
}
