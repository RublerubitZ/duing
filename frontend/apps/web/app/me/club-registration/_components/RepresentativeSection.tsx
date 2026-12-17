'use client';

import Link from 'next/link';

import { formatPhone } from '@/app/_components/PhoneInput';
import { CheckboxRow } from './CheckboxRow';
import { RegistrationSection } from './RegistrationSection';
import type { User } from '@duing/types';
import type { RegistrationSectionProps } from './RegistrationSection';

type Props = RegistrationSectionProps & { applicant: User };

/**
 * 동의를 받기 전에 알려야 하는 4가지(개인정보 보호법 제15조 제2항 — 목적·항목·보유 기간·거부권과 불이익).
 * 단과대는 명단을 받지 않아 신청자 정보가 계정의 이름·학번으로만 남는다. 기간은 서버 파기 기준
 * (명단 = ClubRegistrationRetentionPolicy 45일, 신청자 = 탈퇴 45일 뒤 비식별)과 같은 값이다.
 */
function PrivacyNotice({ centralClub }: { centralClub: boolean }) {
  const rows = [
    { term: '목적', detail: '동아리 등록 신청 접수·심사와 결과 안내' },
    { term: '항목', detail: centralClub ? '이름, 학번, 학과, 전화번호' : '이름, 학번' },
    {
      term: '보유 기간',
      detail: centralClub
        ? '명단에 적힌 정보는 심사가 끝난 뒤(승인·반려·취소) 45일, 신청자 이름·학번은 회원 탈퇴 후 45일'
        : '회원 탈퇴 후 45일',
      emphasized: true,
    },
    { term: '거부할 권리', detail: '동의하지 않을 수 있어요. 다만 동의하지 않으면 등록 신청을 할 수 없어요.' },
  ];
  return (
    <div className="break-keep rounded-md border border-line px-4 py-3 text-sm text-charcoal">
      <h3 className="font-semibold text-ink-deep">개인정보 수집·이용 안내</h3>
      <dl className="mt-2 flex flex-col gap-1.5">
        {rows.map(({ term, detail, emphasized }) => (
          <div key={term} className="flex gap-3">
            <dt className="w-[76px] shrink-0 text-charcoal-3">{term}</dt>
            <dd className={emphasized ? 'font-bold text-ink-deep' : undefined}>{detail}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2">신청서는 대구대학교 총동아리연합회(총동연)가 두잉에서 보고 심사해요.</p>
    </div>
  );
}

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
      <PrivacyNotice centralClub={values.centralClub !== false} />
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
