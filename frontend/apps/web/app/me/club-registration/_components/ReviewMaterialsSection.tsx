'use client';

import { CLUB_REGISTRATION_REQUIREMENTS } from '@duing/schemas';
import { Field } from '@/app/_components/Field';
import { cn } from '@/app/_lib/cn';
import { Check } from '@/components/duing/Icon';
import { CheckboxRow } from './CheckboxRow';
import { MemberRosterEditor } from './MemberRosterEditor';
import { RegistrationSection } from './RegistrationSection';
import { REGISTRATION_INPUT_CLASS } from './fieldStyles';
import { registrationFieldId } from '../_lib/registrationForm';
import type { ClubRegistrationFormValues } from '@duing/schemas';
import type { RegistrationSectionProps } from './RegistrationSection';
import type { ApplicantField, RegistrationIssues } from '../_lib/registrationForm';

type Props = RegistrationSectionProps & {
  /** 보이기 여부와 무관한 전체 검사 결과 — 요건 목록의 충족 표시에 쓴다. */
  issues: RegistrationIssues;
  lockedApplicantFields: ReadonlySet<ApplicantField>;
  /** 제출을 시도한 뒤에만 참 — 명단의 '오류만 보기'를 보인다. */
  errorFilterAvailable: boolean;
};

type OptionalPartProps = RegistrationSectionProps & { required: boolean };

type BylawsCheckField = 'bylawsCoversMembership' | 'bylawsCoversOfficers' | 'bylawsCoversFinance';

type Requirement = { id: string; label: string; /** null = 선택 항목 */ met: boolean | null };

const BYLAWS_CHECKLIST: ReadonlyArray<{ field: BylawsCheckField; label: string }> = [
  { field: 'bylawsCoversMembership', label: '회원의 자격 및 의무' },
  { field: 'bylawsCoversOfficers', label: '임원의 구성 및 역할' },
  { field: 'bylawsCoversFinance', label: '동아리 재정 및 회계 관리' },
];

const {
  CENTRAL_MIN_MEMBERS,
  COLLEGE_MAX_MEMBER_COUNT,
  ADVISOR_NAME_MAX,
  ADVISOR_DEPARTMENT_MAX,
  BYLAWS_MAX,
} = CLUB_REGISTRATION_REQUIREMENTS;
const MEMBER_COUNT_DIGITS = String(COLLEGE_MAX_MEMBER_COUNT).length;

function bylawsCheckPatch(field: BylawsCheckField, checked: boolean): Partial<ClubRegistrationFormValues> {
  if (field === 'bylawsCoversMembership') return { bylawsCoversMembership: checked };
  if (field === 'bylawsCoversOfficers') return { bylawsCoversOfficers: checked };
  return { bylawsCoversFinance: checked };
}

function hasIssueUnder(issues: RegistrationIssues, fieldKeys: ReadonlyArray<string>): boolean {
  return Object.keys(issues).some((issueKey) =>
    fieldKeys.some((fieldKey) => issueKey === fieldKey || issueKey.startsWith(`${fieldKey}.`)),
  );
}

function requirementsOf(values: ClubRegistrationFormValues, issues: RegistrationIssues): Requirement[] {
  if (values.centralClub === true) {
    // 인원은 찼는데 덜 채웠거나 틀린 칸이 있는 경우 — '25명 이상'이 미충족인 까닭이 인원으로 읽히지 않게 덧붙인다.
    const onlyRowsNeedCheck = issues.members === undefined && hasIssueUnder(issues, ['members']);
    return [
      {
        id: 'members',
        label: `회원 ${CENTRAL_MIN_MEMBERS}명 이상 (지금 ${values.members.length}명${onlyRowsNeedCheck ? ', 확인할 행 있음' : ''})`,
        met: !hasIssueUnder(issues, ['members']),
      },
      { id: 'officers', label: '회장 · 부회장 · 총무', met: !hasIssueUnder(issues, ['viceLeaderRowKey', 'treasurerRowKey']) },
      {
        id: 'advisor',
        label: '지도교수 승낙',
        met: !hasIssueUnder(issues, ['advisorName', 'advisorDepartment', 'advisorConsentConfirmed']),
      },
      {
        id: 'bylaws',
        label: '회칙 필수 3항목',
        met: !hasIssueUnder(issues, ['bylawsText', ...BYLAWS_CHECKLIST.map((item) => item.field)]),
      },
    ];
  }
  return [
    { id: 'memberCount', label: '회원 수', met: !hasIssueUnder(issues, ['memberCount']) },
    { id: 'advisor', label: '지도교수', met: null },
    { id: 'bylaws', label: '회칙', met: null },
  ];
}

function RequirementList({ requirements }: { requirements: Requirement[] }) {
  return (
    // 시안: 크림 바탕 상자, PC 는 2열(2×2)·모바일은 한 줄씩.
    <ul aria-label="심사 요건" className="grid gap-x-6 gap-y-2 rounded-md bg-cream px-4 py-3 md:grid-cols-2">
      {requirements.map((requirement) => (
        <li key={requirement.id} className="flex items-center gap-2.5 text-sm text-charcoal">
          <span
            aria-hidden="true"
            className={cn(
              'grid size-5 shrink-0 place-items-center rounded-full',
              requirement.met === true ? 'bg-ink text-paper' : 'border-[1.5px] border-field',
            )}
          >
            {requirement.met === true && <Check size={12} strokeWidth={3} />}
          </span>
          <span>{requirement.label}</span>
          {requirement.met === null ? (
            <span className="text-xs text-charcoal-3">선택</span>
          ) : (
            <span className="sr-only">{requirement.met ? ', 충족' : ', 아직'}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function AdvisorPart({ values, errorOf, onChange, onTouch, required }: OptionalPartProps) {
  const nameId = registrationFieldId('advisorName');
  const departmentId = registrationFieldId('advisorDepartment');
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-[15px] font-semibold text-ink-deep">
        지도교수{!required && <span className="ml-1 text-sm font-normal text-charcoal-3">(선택)</span>}
      </legend>
      <div className="grid gap-3 md:grid-cols-2">
        {/* 라벨은 시안대로 짧게 — 묶음 이름(legend '지도교수')이 앞에서 읽힌다. */}
        <Field id={nameId} label="성함" required={required} error={errorOf('advisorName')}>
          <input
            id={nameId}
            type="text"
            value={values.advisorName}
            maxLength={ADVISOR_NAME_MAX}
            autoComplete="off"
            onChange={(event) => onChange({ advisorName: event.target.value })}
            onBlur={() => onTouch('advisorName')}
            className={REGISTRATION_INPUT_CLASS}
          />
        </Field>
        <Field id={departmentId} label="소속" required={required} error={errorOf('advisorDepartment')}>
          <input
            id={departmentId}
            type="text"
            value={values.advisorDepartment}
            maxLength={ADVISOR_DEPARTMENT_MAX}
            autoComplete="off"
            placeholder="예: 컴퓨터공학과"
            onChange={(event) => onChange({ advisorDepartment: event.target.value })}
            onBlur={() => onTouch('advisorDepartment')}
            className={REGISTRATION_INPUT_CLASS}
          />
        </Field>
      </div>
      <CheckboxRow
        fieldKey="advisorConsentConfirmed"
        label="지도교수님께 지도를 맡아 주시겠다는 승낙을 받았어요"
        checked={values.advisorConsentConfirmed}
        error={errorOf('advisorConsentConfirmed')}
        onCheckedChange={(advisorConsentConfirmed) => onChange({ advisorConsentConfirmed })}
        onBlur={() => onTouch('advisorConsentConfirmed')}
      />
    </fieldset>
  );
}

// 회칙 입력은 이 한 곳 — PDF 회칙(스펙 §11)을 더할 때 '텍스트 또는 파일' 로 바꿀 자리다.
function BylawsPart({ values, errorOf, onChange, onTouch, required }: OptionalPartProps) {
  const textId = registrationFieldId('bylawsText');
  // 단과대는 회칙을 적었을 때만 3항목 체크를 보인다(막지 않고 저장만 한다).
  const showChecklist = required || values.bylawsText.trim() !== '';
  return (
    <fieldset className="flex flex-col gap-3">
      {/* 시안: 입력칸 라벨이 곧 '회칙' — 묶음 이름과 겹쳐 보이지 않게 legend 는 눈에만 숨긴다. */}
      <legend className="sr-only">회칙</legend>
      <Field
        id={textId}
        label={
          <>
            회칙{!required && <span className="ml-1 text-sm font-normal text-charcoal-3">(선택)</span>}
          </>
        }
        labelClassName="mb-1.5 block text-[15px] font-semibold text-ink-deep"
        required={required}
        error={errorOf('bylawsText')}
        hint={
          <p className="mt-1 flex justify-between gap-3 text-xs text-charcoal-3">
            <span>한글·워드 파일의 내용을 붙여 넣되, 사람 이름·연락처와 서명란은 빼 주세요.</span>
            <span aria-hidden="true" className="shrink-0 tabular-nums">
              {values.bylawsText.length.toLocaleString('ko-KR')} / {BYLAWS_MAX.toLocaleString('ko-KR')}
            </span>
          </p>
        }
      >
        <textarea
          id={textId}
          rows={8}
          value={values.bylawsText}
          maxLength={BYLAWS_MAX}
          onChange={(event) => onChange({ bylawsText: event.target.value })}
          onBlur={() => onTouch('bylawsText')}
          className={REGISTRATION_INPUT_CLASS}
        />
      </Field>
      {showChecklist && (
        <div className="flex flex-col">
          <p className="text-[13px] font-semibold text-charcoal-2">회칙에 아래 내용이 들어 있나요?</p>
          {BYLAWS_CHECKLIST.map(({ field, label }) => (
            <CheckboxRow
              key={field}
              fieldKey={field}
              label={label}
              checked={values[field]}
              error={errorOf(field)}
              onCheckedChange={(checked) => onChange(bylawsCheckPatch(field, checked))}
              onBlur={() => onTouch(field)}
            />
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function ReviewMaterialsSection({ issues, lockedApplicantFields, errorFilterAvailable, ...fieldProps }: Props) {
  const { values, errorOf, onChange, onTouch } = fieldProps;
  const memberCountId = registrationFieldId('memberCount');
  return (
    <RegistrationSection
      sectionId="review"
      description={
        <p className="break-keep text-[13px] text-charcoal-3">
          심사하는 총동아리연합회(총동연)와 두잉 운영팀이 봐요.
          {values.centralClub !== false && ' 총동연은 회원 명단을 학교에 제출할 수 있어요.'} 승인되면 회장 이름·전화번호만
          동아리 페이지에 공개되고, 나머지는 학생들에게 공개되지 않아요.{' '}
          {values.centralClub === false ? '지도교수 정보는' : '명단과 지도교수 정보는'} 심사가 끝나고 45일 뒤 지우고, 회칙은
          동아리 기록으로 계속 보관해요.
        </p>
      }
    >
      {values.centralClub === null ? (
        <p className="text-sm text-charcoal-3">① 기본 정보에서 소속을 먼저 골라 주세요.</p>
      ) : (
        <>
          <RequirementList requirements={requirementsOf(values, issues)} />
          {values.centralClub ? (
            <MemberRosterEditor
              {...fieldProps}
              lockedApplicantFields={lockedApplicantFields}
              errorFilterAvailable={errorFilterAvailable}
            />
          ) : (
            <Field
              id={memberCountId}
              label="회원 수"
              required
              error={errorOf('memberCount')}
              hint={<p className="mt-1 text-xs text-charcoal-3">신청자 본인을 포함한 지금 회원 수예요. 명단은 받지 않아요.</p>}
            >
              <input
                id={memberCountId}
                type="text"
                inputMode="numeric"
                value={values.memberCount}
                onChange={(event) =>
                  onChange({ memberCount: event.target.value.replace(/\D/g, '').slice(0, MEMBER_COUNT_DIGITS) })
                }
                onBlur={() => onTouch('memberCount')}
                className={cn(REGISTRATION_INPUT_CLASS, 'max-w-40')}
              />
            </Field>
          )}
          <AdvisorPart {...fieldProps} required={values.centralClub === true} />
          <BylawsPart {...fieldProps} required={values.centralClub === true} />
        </>
      )}
    </RegistrationSection>
  );
}
