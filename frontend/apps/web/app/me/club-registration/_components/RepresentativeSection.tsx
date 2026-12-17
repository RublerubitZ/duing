'use client';

import Link from 'next/link';

import { formatPhone } from '@/app/_components/PhoneInput';
import { CheckboxRow } from './CheckboxRow';
import { RegistrationSection } from './RegistrationSection';
import { isReligionRegistration } from '@duing/schemas';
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
        : '신청자 이름·학번은 회원 탈퇴 후 45일',
      emphasized: true,
    },
    {
      term: '공개',
      detail:
        '승인되면 동아리 페이지에 회장(신청자) 이름과 전화번호가 누구에게나 공개돼요. 전화번호 공개 범위는 동아리 정보 수정에서 바꿀 수 있어요.',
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
      <p className="mt-2">
        신청서는 대구대학교 총동아리연합회(총동연)가 두잉에서 보고 심사해요.
        {centralClub && ' 총동연은 회원 명단을 학교에 제출할 수 있어요.'}
      </p>
    </div>
  );
}

/** 명단에 적은 분들은 두잉이 직접 알릴 수 없어, 신청자가 그대로 보낼 수 있는 글을 준다. */
function MemberNotice({ religion }: { religion: boolean }) {
  return (
    <div className="break-keep rounded-md border border-line px-4 py-3 text-sm text-charcoal">
      <h3 className="font-semibold text-ink-deep">명단에 적은 분들에게 이렇게 알려 주세요</h3>
      <p className="mt-2">
        동아리 등록 신청서에 회원의 이름·학번·학과·전화번호(지도교수는 이름·소속)를 적어 두잉에 냅니다. 두잉 운영팀과
        대구대학교 총동아리연합회가 등록 심사에 쓰고, 총동아리연합회가 학교에 제출할 수 있습니다. 두잉에서는 심사가 끝나고
        45일 뒤 지웁니다. 원하지 않으면 제출 전에 알려 주세요. 제출 뒤에는 duing.official@gmail.com 으로 확인이나 삭제를
        요청할 수 있습니다.
      </p>
      {religion && (
        <p className="mt-2 font-bold text-ink-deep">
          종교 분과 명단은 종교를 알 수 있는 민감정보라 한 분씩 따로 동의를 받아야 해요. 목적과 보유 기간은 위와 같아요.
          동의하지 않는 분은 명단에서 빼고, 받은 동의(서명이나 메시지)는 보관해 주세요.
        </p>
      )}
    </div>
  );
}

export function RepresentativeSection({ values, errorOf, onChange, onTouch, applicant }: Props) {
  const centralClub = values.centralClub !== false;
  const religion = isReligionRegistration(values);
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
      <PrivacyNotice centralClub={centralClub} />
      {centralClub && <MemberNotice religion={religion} />}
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
              <span className="text-charcoal-3">(필수)</span>{' '}
              {centralClub
                ? '명단에 적은 회원·임원·지도교수에게 위 내용을 미리 알렸고, 원하지 않는 분은 뺐어요'
                : '지도교수 등 다른 사람의 정보를 적었다면 그분에게 제출 사실과 목적을 미리 알렸어요'}
            </>
          }
          checked={values.noticeConsent}
          error={errorOf('noticeConsent')}
          onCheckedChange={(noticeConsent) => onChange({ noticeConsent })}
          onBlur={() => onTouch('noticeConsent')}
        />
        {religion && (
          <CheckboxRow
            fieldKey="sensitiveConsent"
            label={
              <>
                <span className="text-charcoal-3">(필수)</span> 민감정보(종교) 처리에 나도 동의하고, 명단에 적은 모든
                분에게도 따로 동의를 받았어요
              </>
            }
            checked={values.sensitiveConsent}
            error={errorOf('sensitiveConsent')}
            onCheckedChange={(sensitiveConsent) => onChange({ sensitiveConsent })}
            onBlur={() => onTouch('sensitiveConsent')}
          />
        )}
      </div>
    </RegistrationSection>
  );
}
