'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import Link from 'next/link';
import { ApiError } from '@duing/api';
import { useCreateClubMutation } from '@duing/hooks';
import type { AdminUserSearchResult, ClubCategory, College, CreateClubPayload } from '@duing/types';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { LeaderSearchCombobox } from '../../_components/LeaderSearchCombobox';
import { ImageUploader } from '../../../../_components/ImageUploader';
import { toRoute } from '../../../../_lib/route';
import { COLLEGE_OPTIONS } from '../../../../_lib/college';
import { DIVISIONS } from '../../../../clubs/_lib/clubs';

const CATEGORIES: ReadonlyArray<ClubCategory> = [
  'ACADEMIC',
  'CREATION',
  'ART',
  'SPORTS',
  'VOLUNTEER',
  'RELIGION',
  'HOBBY',
  'OTHER',
];

const CATEGORY_LABEL: Record<ClubCategory, string> = {
  ACADEMIC: '학술',
  CREATION: '창작',
  ART: '예술',
  SPORTS: '운동',
  VOLUNTEER: '봉사',
  RELIGION: '종교',
  HOBBY: '취미',
  OTHER: '기타',
};

// 운영진 정보 폼의 소개글 상한과 같은 값 — 더 길게 만들면 운영진이 소개글을 줄이기 전까지 어떤 항목도 저장하지 못한다.
const DESCRIPTION_MAX = 1500;

export function AdminClubCreateForm() {
  const router = useGuardedRouter();
  const mutation = useCreateClubMutation();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<ClubCategory>('ACADEMIC');
  const [division, setDivision] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [leader, setLeader] = useState<AdminUserSearchResult | null>(null);
  const [centralClub, setCentralClub] = useState(false);
  const [college, setCollege] = useState<College | ''>('');
  const [department, setDepartment] = useState('');

  const [formError, setFormError] = useState<string | null>(null);

  // 새로고침·다른 메뉴로 나가기 전에 묻는다. 저장에 성공하면 페이지가 이동하므로 기준은 처음 값 하나면 된다.
  const snapshot = JSON.stringify([name, category, division, description, logoUrl, leader?.id, centralClub, college, department]);
  const [initialSnapshot] = useState(snapshot);
  const { leaveDialog } = useUnsavedChangesGuard(snapshot !== initialSnapshot);

  function validate(): string | null {
    const trimmedName = name.trim();
    if (trimmedName.length === 0) return '동아리 이름은 필수 입력값입니다.';
    if (trimmedName.length > 100) return '동아리 이름은 100자 이하여야 합니다.';
    if (division.trim().length > 50) return '분류는 50자 이하여야 합니다.';
    if (description.trim().length > DESCRIPTION_MAX) return '설명은 1,500자 이하여야 합니다.';
    if (logoUrl.trim().length > 500) return '로고 이미지 경로가 너무 깁니다.';
    // 단과대학은 단과대 동아리의 정체성 — BE 도 같은 조건으로 거부한다.
    if (!centralClub && college === '') return '단과대 동아리는 단과대학을 선택해주세요.';
    if (department.trim().length > 50) return '학과는 50자 이하여야 합니다.';
    if (!leader) return '동아리장(회장) 을 검색해 선택해주세요.';
    return null;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const validationError = validate();
    if (validationError) {
      setFormError(validationError);
      return;
    }
    // 위에서 leader null 가드를 통과했으므로 여기서는 non-null 단언 없이 narrowing 된 상태.
    if (!leader) return;

    const payload: CreateClubPayload = {
      name: name.trim(),
      category,
      division: division.trim() || undefined,
      college: college === '' ? null : college,
      description: description.trim() || undefined,
      logoUrl: logoUrl.trim() || undefined,
      leaderId: leader.id,
      centralClub,
      department: centralClub ? undefined : department.trim() || undefined,
    };

    mutation.mutate(payload, {
      onSuccess: () => {
        router.push(toRoute('/admin/clubs'));
      },
      onError: (mutationError) => {
        const message =
          mutationError instanceof ApiError
            ? mutationError.message
            : '등록에 실패했습니다.';
        setFormError(message);
      },
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 rounded-lg bg-white p-6 forced-colors:border">
      <Field label="동아리 이름" required>
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          placeholder="예: 두잉 코딩 동아리"
          className="border-field bg-paper w-full rounded-md border px-3 py-2 text-sm"
        />
      </Field>

      <Field label="카테고리" required>
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value as ClubCategory)}
          className="border-field bg-paper w-full rounded-md border px-3 py-2 text-sm"
        >
          {CATEGORIES.map((option) => (
            <option key={option} value={option}>
              {CATEGORY_LABEL[option]}
            </option>
          ))}
        </select>
      </Field>

      <Field label="중앙동아리 여부">
        <label className="inline-flex items-center gap-2 text-sm text-charcoal">
          <input
            type="checkbox"
            checked={centralClub}
            onChange={(event) => {
              setCentralClub(event.target.checked);
              setDivision('');
              setCollege('');
              setDepartment('');
            }}
            className="h-4 w-4 rounded border-line"
          />
          중앙동아리로 지정 (공개 화면에 중앙동아리 배지 노출)
        </label>
      </Field>

      {centralClub ? (
        <Field label="분과">
          <select
            value={division}
            onChange={(event) => setDivision(event.target.value)}
            className="border-field bg-paper w-full rounded-md border px-3 py-2 text-sm"
          >
            <option value="">분과 선택</option>
            {DIVISIONS.map((option) => (
              <option key={option} value={option}>{option}분과</option>
            ))}
          </select>
        </Field>
      ) : (
        <>
          <Field label="단과대학" required>
            <select
              value={college}
              onChange={(event) => setCollege(event.target.value as College | '')}
              className="border-field bg-paper w-full rounded-md border px-3 py-2 text-sm"
            >
              <option value="">단과대학 선택</option>
              {COLLEGE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>{option.label}</option>
              ))}
            </select>
          </Field>

          {/* 학과는 선택 — 단과대 단위로만 활동하고 특정 학과에 속하지 않는 동아리가 있다. */}
          <Field label="학과">
            <input
              type="text"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              maxLength={50}
              placeholder="예: 회계학과 (선택)"
              className="border-field bg-paper w-full rounded-md border px-3 py-2 text-sm"
            />
          </Field>
        </>
      )}

      <Field label="설명">
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={DESCRIPTION_MAX}
          rows={4}
          placeholder="동아리 소개 (선택)"
          className="border-field bg-paper w-full rounded-md border px-3 py-2 text-sm"
        />
        <span aria-hidden="true" className="text-charcoal-3 mt-1 block text-right text-xs tabular-nums">
          {description.length.toLocaleString('ko-KR')} / {DESCRIPTION_MAX.toLocaleString('ko-KR')}
        </span>
      </Field>

      <Field label="로고 이미지 (선택)">
        <ImageUploader
          value={logoUrl}
          onChange={setLogoUrl}
          purpose="LOGO"
          aspectRatio="1/1"
          placeholder="로고 이미지를 업로드하세요 (선택)"
          altText="로고"
        />
      </Field>

      <Field label="동아리장 (회장)" required>
        <LeaderSearchCombobox selectedLeader={leader} onSelect={setLeader} />
        <p className="text-charcoal-3 mt-1 text-xs">
          학번/이름으로 검색해 선택하세요. 등록 즉시 해당 사용자가 LEADER 로 자동 등록됩니다.
        </p>
      </Field>

      {formError && (
        <p className="rounded-md bg-coral/10 px-3 py-2 text-sm text-coral-deep">{formError}</p>
      )}

      <div className="flex items-center justify-end gap-2 pt-2">
        <Link
          href={toRoute('/admin/clubs')}
          className="text-charcoal-2 rounded-md px-3 py-2 text-sm hover:bg-graysoft"
        >
          취소
        </Link>
        <button
          type="submit"
          disabled={mutation.isPending}
          className="btn btn-primary rounded-md px-4 text-[13px] disabled:opacity-50"
        >
          {mutation.isPending && <ButtonSpinner />}등록
        </button>
      </div>
      {leaveDialog}
    </form>
  );
}

type FieldProps = {
  label: string;
  required?: boolean;
  children: React.ReactNode;
};

function Field({ label, required, children }: FieldProps) {
  return (
    <label className="block">
      <span className="text-charcoal-2 mb-1.5 block text-[13px] font-semibold">
        {label}
        {required && <span className="text-coral-deep ml-1">*</span>}
      </span>
      {children}
    </label>
  );
}
