'use client';

import Link from 'next/link';

import { formatPhone } from '@/app/_components/PhoneInput';
import { CheckboxRow } from './CheckboxRow';
import { RegistrationSection } from './RegistrationSection';
import type { User } from '@duing/types';
import type { RegistrationSectionProps } from './RegistrationSection';

type Props = RegistrationSectionProps & { applicant: User };

export function RepresentativeSection({ values, errorOf, onChange, onTouch, applicant }: Props) {
  return (
    <RegistrationSection
      sectionId="representative"
      description={
        <p className="text-[13px] text-charcoal-3">
          내 정보에서 가져왔어요. 바뀌었다면{' '}
          {/* 내 정보 수정 화면(이름·전공·전화번호). 적던 내용이 있으면 이탈 경고(useUnsavedChangesGuard)가 먼저 묻는다. */}
          <Link
            href="/me/settings"
            className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-2"
          >
            설정
          </Link>
          에서 고쳐 주세요.
        </p>
      }
    >
      {/* 시안: PC 는 가로 4칸, 좁은 화면은 2칸씩. */}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-md border border-line px-4 py-3 text-sm md:grid-cols-4">
        <div>
          <dt className="text-xs text-charcoal-3">이름</dt>
          <dd className="font-semibold text-ink-deep [overflow-wrap:anywhere]">{applicant.name}</dd>
        </div>
        <div>
          <dt className="text-xs text-charcoal-3">학번</dt>
          <dd className="font-semibold tabular-nums text-ink-deep">{applicant.studentId}</dd>
        </div>
        <div>
          <dt className="text-xs text-charcoal-3">학과</dt>
          <dd className="font-semibold text-ink-deep [overflow-wrap:anywhere]">{applicant.major || '미입력'}</dd>
        </div>
        <div>
          <dt className="text-xs text-charcoal-3">연락처</dt>
          <dd className="font-semibold tabular-nums text-ink-deep">{formatPhone(applicant.phone)}</dd>
        </div>
      </dl>
      <div className="flex flex-col">
        <CheckboxRow
          fieldKey="privacyConsent"
          label={
            <>
              <span className="text-charcoal-3">(필수)</span> 개인정보 수집·이용에 동의해요
            </>
          }
          checked={values.privacyConsent}
          error={errorOf('privacyConsent')}
          onCheckedChange={(privacyConsent) => onChange({ privacyConsent })}
          onBlur={() => onTouch('privacyConsent')}
          trailing={
            <Link
              href="/terms#privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 shrink-0 items-center text-xs text-charcoal-2 underline underline-offset-2 hover:text-charcoal"
            >
              내용 보기
            </Link>
          }
        />
        <CheckboxRow
          fieldKey="noticeConsent"
          label={
            <>
              <span className="text-charcoal-3">(필수)</span> 명단에 적은 회원·임원·지도교수에게 제출 사실과 목적을 알리고
              동의를 받았어요
            </>
          }
          checked={values.noticeConsent}
          error={errorOf('noticeConsent')}
          onCheckedChange={(noticeConsent) => onChange({ noticeConsent })}
          onBlur={() => onTouch('noticeConsent')}
        />
      </div>
    </RegistrationSection>
  );
}
