'use client';

import Link from 'next/link';

import { formatPhone } from '@/app/_components/PhoneInput';
import { DUING_CONTACT_EMAIL } from '@/app/_constants/duingContact';
import { CheckboxRow } from './CheckboxRow';
import { RegistrationSection } from './RegistrationSection';
import { isReligionRegistration } from '@duing/schemas';
import type { User } from '@duing/types';
import type { RegistrationSectionProps } from './RegistrationSection';

type Props = RegistrationSectionProps & { applicant: User };

type NoticeRow = { term: string; detail: string; emphasized?: boolean };

function NoticeBox({ title, rows }: { title: string; rows: NoticeRow[] }) {
  return (
    <div className="break-keep rounded-md border border-line px-4 py-3 text-sm text-charcoal">
      <h3 className="font-semibold text-ink-deep">{title}</h3>
      <dl className="mt-2 flex flex-col gap-1.5">
        {rows.map(({ term, detail, emphasized }) => (
          <div key={term} className="flex gap-3">
            <dt className="w-[76px] shrink-0 text-charcoal-3">{term}</dt>
            <dd className={emphasized ? 'font-bold text-ink-deep' : undefined}>{detail}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const REFUSAL_ROW: NoticeRow = {
  term: '거부할 권리',
  detail: '동의하지 않을 수 있어요. 다만 동의하지 않으면 등록 신청을 할 수 없어요.',
};

/**
 * 동의를 받기 전에 알려야 하는 것들(개인정보 보호법 제15조 제2항·제17조 제2항).
 * 단과대는 명단을 받지 않아 신청자 정보가 계정의 이름·학번으로만 남는다. 기간은 서버 파기 기준
 * (명단 = ClubRegistrationRetentionPolicy 45일, 신청자 = 탈퇴 45일 뒤 비식별)과 같은 값이다.
 */
function collectionRows(centralClub: boolean): NoticeRow[] {
  return [
    {
      term: '목적',
      detail: centralClub
        ? '동아리 등록 신청 접수·심사와 결과 안내, 등록 확인을 위한 회원 명단의 학교 제출'
        : '동아리 등록 신청 접수·심사와 결과 안내',
    },
    { term: '항목', detail: centralClub ? '이름, 학번, 학과, 전화번호, 임원 직책' : '이름, 학번' },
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
        '승인되면 동아리 페이지에 회장(신청자) 이름과 계정에 등록된 전화번호가 누구에게나 공개돼요. 전화번호 공개 범위는 동아리 정보에서 바꿀 수 있어요.',
      emphasized: true,
    },
    REFUSAL_ROW,
  ];
}

function provisionRows(centralClub: boolean): NoticeRow[] {
  return [
    {
      term: '받는 곳',
      detail: centralClub ? '대구대학교 총동아리연합회(총동연), 대구대학교' : '대구대학교 총동아리연합회(총동연)',
      emphasized: true,
    },
    {
      term: '목적',
      detail: centralClub ? '총동연은 등록 심사와 결과 안내, 학교는 동아리 등록 확인' : '등록 심사와 결과 안내',
      emphasized: true,
    },
    { term: '항목', detail: centralClub ? '이름, 학번, 학과, 전화번호, 임원 직책' : '이름, 학번' },
    {
      term: '보유 기간',
      detail: centralClub
        ? '총동연은 명단을 심사가 끝난 뒤 45일까지, 신청자 이름·학번을 회원 탈퇴 때까지 봐요. 학교는 대학 문서 보존 기준을 따라요.'
        : '회원 탈퇴 때까지',
      emphasized: true,
    },
    REFUSAL_ROW,
  ];
}

/** 정보를 적은 분들에게는 두잉이 직접 알릴 수 없어, 신청자가 그대로 보낼 수 있는 글을 준다. */
function MemberNotice({ centralClub, religion }: { centralClub: boolean; religion: boolean }) {
  return (
    <div className="break-keep rounded-md border border-line px-4 py-3 text-sm text-charcoal">
      <h3 className="font-semibold text-ink-deep">
        {centralClub ? '명단에 적은 분들에게 이렇게 알려 주세요' : '지도교수를 적었다면 이렇게 알려 주세요'}
      </h3>
      <p className="mt-2 [overflow-wrap:anywhere]">
        {centralClub
          ? '동아리 등록 신청서에 회원의 이름·학번·학과·전화번호(지도교수는 이름·소속)를 적어 두잉에 냅니다. 두잉 운영팀과 대구대학교 총동아리연합회가 등록 심사에 쓰고, 총동아리연합회가 동아리 등록 확인을 위해 회원 명단을 학교에 제출할 수 있습니다(학교 보유 기간은 대학 문서 보존 기준).'
          : '동아리 등록 신청서에 지도교수의 이름·소속을 적어 두잉에 냅니다. 두잉 운영팀과 대구대학교 총동아리연합회가 등록 심사에 씁니다.'}{' '}
        두잉에서는 심사가 끝나고 45일 뒤 지웁니다. 제출 뒤에는 {DUING_CONTACT_EMAIL} 으로 확인이나 삭제를 요청할 수 있습니다.{' '}
        {religion
          ? '이 명단은 종교를 알 수 있는 민감정보입니다. 위 내용으로 처리하고 총동아리연합회와 학교에 제공하는 데 동의하시면 “동의합니다”라고 답해 주세요. 동의하지 않을 수 있고, 그 경우 명단에서 뺍니다.'
          : '원하지 않으면 제출 전에 알려 주세요.'}
      </p>
      {religion && (
        <p className="mt-2 font-bold text-ink-deep">
          종교 동아리는 한 분씩 동의를 받아야 해요. 답이 없거나 동의하지 않는 분은 명단에서 빼고, 받은 답은 보관해 주세요.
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
      <div className="flex flex-col gap-1">
        <NoticeBox title="개인정보 수집·이용 안내" rows={collectionRows(centralClub)} />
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
      </div>
      <div className="flex flex-col gap-1">
        <NoticeBox title="개인정보 제3자 제공 안내" rows={provisionRows(centralClub)} />
        <CheckboxRow
          fieldKey="provisionConsent"
          label={
            <>
              <span className="text-charcoal-3">(필수)</span>{' '}
              {centralClub ? '내 개인정보를 총동아리연합회와 학교에 제공하는 데 동의해요' : '내 개인정보를 총동아리연합회에 제공하는 데 동의해요'}
            </>
          }
          checked={values.provisionConsent}
          error={errorOf('provisionConsent')}
          onCheckedChange={(provisionConsent) => onChange({ provisionConsent })}
          onBlur={() => onTouch('provisionConsent')}
        />
      </div>
      <div className="flex flex-col gap-1">
        <MemberNotice centralClub={centralClub} religion={religion} />
        <CheckboxRow
          fieldKey="noticeConsent"
          label={
            <>
              <span className="text-charcoal-3">(필수)</span>{' '}
              {centralClub
                ? '명단에 적은 회원·임원·지도교수에게 위 내용을 미리 알렸고, 원하지 않는 분은 뺐어요'
                : '지도교수 등 다른 사람의 정보를 적었다면 그분에게 위 내용을 미리 알렸어요'}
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
                <span className="text-charcoal-3">(필수)</span> 민감정보(종교) 처리와 제공에 나도 동의하고, 명단에 적은 모든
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
