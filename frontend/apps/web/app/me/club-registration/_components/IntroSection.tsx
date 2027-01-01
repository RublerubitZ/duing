'use client';

import { CLUB_REGISTRATION_REQUIREMENTS } from '@duing/schemas';
import { Field } from '@/app/_components/Field';
import { ImageUploader } from '@/app/_components/ImageUploader';
import { RegistrationSection } from './RegistrationSection';
import { REGISTRATION_INPUT_CLASS } from './fieldStyles';
import { registrationFieldId } from '../_lib/registrationForm';
import type { RegistrationSectionProps } from './RegistrationSection';

const { TAGLINE_MAX, DESCRIPTION_MAX } = CLUB_REGISTRATION_REQUIREMENTS;

type Props = RegistrationSectionProps & { onLogoUploadingChange: (isUploading: boolean) => void };

export function IntroSection({ values, errorOf, onChange, onTouch, onLogoUploadingChange }: Props) {
  const taglineId = registrationFieldId('tagline');
  const descriptionId = registrationFieldId('description');
  const logoLabelId = `${registrationFieldId('logoUrl')}-label`;
  return (
    <RegistrationSection sectionId="intro">
      <Field
        id={taglineId}
        label="한 줄 소개"
        required
        error={errorOf('tagline')}
        hint={
          <p className="mt-1 flex justify-between gap-3 text-xs text-charcoal-3">
            <span>목록 카드에 한 줄로 보여요</span>
            <span aria-hidden="true" className="shrink-0 tabular-nums">
              {values.tagline.length} / {TAGLINE_MAX}
            </span>
          </p>
        }
      >
        <input
          id={taglineId}
          type="text"
          value={values.tagline}
          maxLength={TAGLINE_MAX}
          placeholder="예: 코드로 함께 성장하는 동아리"
          onChange={(event) => onChange({ tagline: event.target.value })}
          onBlur={() => onTouch('tagline')}
          className={REGISTRATION_INPUT_CLASS}
        />
      </Field>

      <Field
        id={descriptionId}
        label="어떤 활동을 하나요"
        required
        error={errorOf('description')}
        hint={
          <p className="mt-1 flex justify-between gap-3 text-xs text-charcoal-3">
            <span>승인 뒤 동아리 상세 화면의 소개로 그대로 옮겨져요.</span>
            <span aria-hidden="true" className="shrink-0 tabular-nums">
              {values.description.length.toLocaleString('ko-KR')} / {DESCRIPTION_MAX.toLocaleString('ko-KR')}
            </span>
          </p>
        }
      >
        <textarea
          id={descriptionId}
          rows={6}
          value={values.description}
          maxLength={DESCRIPTION_MAX}
          onChange={(event) => onChange({ description: event.target.value })}
          onBlur={() => onTouch('description')}
          className={REGISTRATION_INPUT_CLASS}
        />
      </Field>

      {/* 업로더 안의 버튼들(업로드·교체·제거)이 어느 칸의 것인지 읽히게 그룹 이름을 단다. */}
      <div role="group" aria-labelledby={logoLabelId}>
        <p id={logoLabelId} className="mb-1.5 text-sm font-semibold text-ink">
          로고 <span className="font-normal text-charcoal-3">선택 · 없으면 이름 첫 글자로 보여요</span>
        </p>
        <div className="w-40">
          <ImageUploader
            value={values.logoUrl}
            onChange={(logoUrl) => onChange({ logoUrl })}
            onUploadingChange={onLogoUploadingChange}
            purpose="LOGO"
            aspectRatio="1/1"
            placeholder="이미지 올리기"
            altText="동아리 로고"
          />
        </div>
      </div>
    </RegistrationSection>
  );
}
