import Link from 'next/link';
import { ExternalLink } from 'lucide-react';

import { formatPhone } from '@/app/_components/PhoneInput';
import type { User } from '@duing/types';

/** 내 정보 수정 화면(이름·전공·전화번호) — 적던 신청서를 두고 고치도록 새 탭으로 연다. 돌아오면 신청서가 바뀐 이름·학과를 따라간다. */
export function AccountSettingsLink() {
  return (
    <Link
      href="/me/settings"
      target="_blank"
      rel="noopener noreferrer"
      // 새 탭은 문서를 새로 불러와 미리 받은 화면을 쓰지 않는다.
      prefetch={false}
      className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-ink underline underline-offset-2"
    >
      내 정보 고치기<span className="sr-only">(새 탭)</span>
      <ExternalLink size={14} aria-hidden />
    </Link>
  );
}

/**
 * 적기 전에 내 정보를 먼저 확인하게 한다 — 전화번호를 바꾸면 모든 로그인이 끊겨(다른 탭도 새로고침된다) 적던 신청서를
 * 지킬 수 없으므로, ④까지 적은 뒤에 알아차리면 늦다.
 */
export function ApplicantInfoNotice({ applicant }: { applicant: User }) {
  return (
    <div className="flex flex-col break-keep rounded-lg bg-paper px-5 pb-2 pt-4 text-sm text-charcoal-2 forced-colors:border md:px-7">
      <p className="font-semibold text-ink-deep [overflow-wrap:anywhere]">
        내 정보: {applicant.name} · {applicant.studentId} · {applicant.major || '학과 미입력'} · {formatPhone(applicant.phone)}
      </p>
      <p className="mt-1">바뀐 것이 있으면 신청서를 적기 전에 먼저 고쳐 주세요. 전화번호를 바꾸면 다시 로그인해야 해요.</p>
      <AccountSettingsLink />
    </div>
  );
}
