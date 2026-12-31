'use client';

import { memo, useState } from 'react';
import Link from 'next/link';
import {
  useAdminClubDetailQuery,
  useAdminClubMembersQuery,
  useAdminClubRegistrationQuery,
  useAdminUpdateClubMutation,
} from '@duing/hooks';
import { ApiError } from '@duing/api';
import type { AdminClubMember } from '@duing/types';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { Pagination } from '@/components/Pagination';
import { sanitizeNoticeHtml } from '@/app/notices/_lib/sanitizeHtml';
import { PROSE_CLASS } from '@/app/notices/_components/NoticeContent';
import { STORED_RICH_HTML_LEADING } from '@/app/manage/clubs/[clubId]/info/_lib/seedEditorHtml';
import { collegeDisplayName } from '@/app/_lib/college';
import { clubMemberRoleLabel } from '@/app/_lib/clubMemberRoleLabel';
import { tagLabel } from '@/app/_lib/tags';
import { useDebouncedValue } from '@/app/_lib/useDebouncedValue';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { ClubInfoForm } from '@/app/manage/clubs/[clubId]/info/_components/ClubInfoForm';
import { cn } from '../../../../_lib/cn';
import { ClubLogo } from '../../../../_components/ClubLogo';
import { STATUS_BADGE_CLASS, STATUS_LABEL } from '../../_lib/clubStatus';
import { AdminAssignLeaderCard } from '../_components/AdminAssignLeaderCard';
import { AdminClubOperationCard } from '../_components/AdminClubOperationCard';
import { AdminClubRegistrationSection } from '../_components/AdminClubRegistrationSection';
import { ArrowLeft } from '@/components/duing/Icon';

type Props = {
  clubId: number;
};

const MEMBER_PAGE_SIZE = 20;

// 모바일(768px 미만)은 이름표와 값을 한 줄에 둔다.
const INFO_ROW_CLASS = 'max-md:grid max-md:grid-cols-[72px_minmax(0,1fr)] max-md:items-baseline max-md:py-1';
// 이력 화면으로 가는 링크 — 모바일은 누르기 쉬운 알약.
const HISTORY_LINK_CLASS =
  'text-[13px] text-ink hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center max-md:rounded-full max-md:bg-paper max-md:px-4';

// 콘솔이 Tiptap HTML(<p…)로 저장하기 시작하므로 총동연 열람 뷰도 학생 렌더와 동일하게 렌더한다.
// 저장된 리치 HTML(화이트리스트 태그로 시작)이면 sanitize 후 리치로, 레거시 plain 은 기존 pre-wrap 로.
// dangerouslySetInnerHTML 서브트리는 memo 로 분리 — 부모 재렌더마다 __html 이 새로 생성돼 주입 DOM 이
// 교체되는 것을 막는다(공지·클럽 상세 렌더 전례).
const ClubDescription = memo(function ClubDescription({ description }: { description: string }) {
  if (STORED_RICH_HTML_LEADING.test(description)) {
    return (
      <>
        <div
          className={PROSE_CLASS}
          // eslint-disable-next-line react/no-danger -- sanitizeNoticeHtml 로 정화한 HTML 만 주입
          dangerouslySetInnerHTML={{ __html: sanitizeNoticeHtml(description, { images: false }) }}
        />
        {/* 공개 상세에는 이미지가 나온다 — 숨긴 채로 승인하지 않게 알린다. */}
        {/<img\b/i.test(description) && (
          <p className="mt-1 text-xs text-danger">
            소개에 이미지가 있어 여기에는 표시하지 않았습니다. 공개 화면에는 보입니다.
          </p>
        )}
      </>
    );
  }
  return <div className="whitespace-pre-wrap text-charcoal text-[13px]">{description}</div>;
});

const CATEGORY_LABEL: Record<string, string> = {
  ACADEMIC: '학술',
  CREATION: '창작',
  ART: '예술',
  SPORTS: '운동',
  VOLUNTEER: '봉사',
  RELIGION: '종교',
  HOBBY: '취미',
  OTHER: '기타',
};

function MemberRow({ member }: { member: AdminClubMember }) {
  const affiliation = [collegeDisplayName(member.college), member.major]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-white px-3 py-2 text-sm">
      <div className="min-w-0">
        <span className="font-medium text-ink-deep">{member.name}</span>
        <span className="ml-2 text-xs text-charcoal-3">{member.studentId}</span>
        {affiliation && <p className="mt-0.5 truncate text-xs text-charcoal-3">{affiliation}</p>}
      </div>
      <span className="shrink-0 text-xs text-charcoal-3">{clubMemberRoleLabel(member.role)}</span>
    </div>
  );
}

export function AdminClubDetailPage({ clubId }: Props) {
  const detailQuery = useAdminClubDetailQuery(clubId);
  const membersQuery = useAdminClubMembersQuery(clubId);
  // 상세·회원과 함께 받는다(섹션이 상세 뒤에 부르면 왕복이 하나 늘어난다). 학생 신청이 아니면 null 이다.
  const registrationQuery = useAdminClubRegistrationQuery(clubId);
  // 섹션의 isGone 과 같은 조건 — 다시 받기가 404 로 실패해도 쿼리에 직전 data 가 남아, data 만 보면 제목 옆 배지가 남는다.
  const isRegistrationGone = registrationQuery.error instanceof ApiError && registrationQuery.error.status === 404;
  const updateMutation = useAdminUpdateClubMutation(clubId);
  const isBelowMd = useIsBelowMd();

  const [editing, setEditing] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberPage, setMemberPage] = useState(0);
  const debouncedMemberSearch = useDebouncedValue(memberSearch.trim(), 250);

  const club = detailQuery.data;
  const members = membersQuery.data ?? [];

  const normalizedQuery = debouncedMemberSearch.toLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const filteredMembers = isSearching
    ? members.filter(
        (member) =>
          member.name.toLowerCase().includes(normalizedQuery) ||
          member.studentId.toLowerCase().includes(normalizedQuery) ||
          member.major.toLowerCase().includes(normalizedQuery),
      )
    : members;
  const totalPages = Math.ceil(filteredMembers.length / MEMBER_PAGE_SIZE);
  const pageMembers = filteredMembers.slice(
    memberPage * MEMBER_PAGE_SIZE,
    memberPage * MEMBER_PAGE_SIZE + MEMBER_PAGE_SIZE,
  );

  const currentLeaderName = members.find((member) => member.role === 'LEADER')?.name ?? null;

  return (
    <main className="max-w-layout mx-auto px-4 sm:px-6 md:px-10 py-10">
      <header className={cn('mb-6 flex flex-wrap items-center gap-3', !club && 'max-md:hidden')}>
        <Link href="/admin/clubs" className="inline-flex items-center gap-1 text-[13px] text-charcoal-2 hover:text-ink max-md:hidden">
          <ArrowLeft size={14} aria-hidden />
          동아리 목록
        </Link>
        {club && (
          <>
            <h1 className="text-[20px] font-bold text-ink md:text-[22px]">{club.name}</h1>
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex rounded-full px-2 py-0.5 text-xs font-semibold',
                  STATUS_BADGE_CLASS[club.status],
                )}
              >
                {STATUS_LABEL[club.status]}
              </span>
              {club.centralClub && (
                <span className="rounded-full bg-ink-deep px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  중앙
                </span>
              )}
              {/* 학생 등록 신청이면 제목 옆에 알린다(시안) — 목록과 같이 심사 중·거절 상태에서만(스펙 §8-3). */}
              {registrationQuery.data && !isRegistrationGone && (club.status === 'PENDING_APPROVAL' || club.status === 'REJECTED') && (
                <span className="whitespace-nowrap rounded-full bg-sky/10 px-1.5 py-0.5 text-[11px] font-semibold text-sky-deep">
                  학생 신청
                </span>
              )}
            </div>
            <div className="ml-auto flex items-center gap-3 max-md:ml-0 max-md:w-full max-md:flex-wrap max-md:gap-2">
              <Link
                href={`/admin/clubs/${clubId}/activity-log`}
                className={HISTORY_LINK_CLASS}
              >
                활동 이력
              </Link>
              <Link
                href={`/admin/clubs/${clubId}/join-codes`}
                className={HISTORY_LINK_CLASS}
              >
                가입 링크
              </Link>
              <Link
                href={`/admin/clubs/${clubId}/member-history`}
                className={HISTORY_LINK_CLASS}
              >
                권한 변경 이력
              </Link>
            </div>
          </>
        )}
      </header>

      {detailQuery.isLoading && <LoadingGate label="동아리 정보 불러오는 중" />}
      {detailQuery.isError && (
        <p className="py-12 text-center text-coral-deep text-[13px]">동아리 정보를 불러오지 못했습니다.</p>
      )}

      {club && (
        <>
          {editing && (
            <ClubInfoForm
              detail={club}
              mode="admin"
              mutation={updateMutation}
              onCancel={() => setEditing(false)}
              onSaved={() => setEditing(false)}
            />
          )}
          {/* 수정하는 동안에도 내리지 않고 숨긴다 — 회장 지정 카드에 고른 회장과 적던 사유가 남는다. */}
          <div hidden={editing} className="space-y-8">
            {/* 학생 등록 신청이면 맨 위에 신청 자료(스펙 §8-3) — 아니면 아무것도 그리지 않는다. */}
            <AdminClubRegistrationSection club={club} registrationQuery={registrationQuery} />

            {/* 기본 정보 */}
            <section className="rounded-lg bg-white p-5 space-y-3 forced-colors:border">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-ink">기본 정보</h2>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  // 모바일은 글자 버튼 — 운영 상태 카드의 버튼이 이 화면의 주 버튼이다.
                  className="btn btn-primary text-[13px] max-md:-my-2 max-md:-mr-3 max-md:min-h-11 max-md:bg-transparent max-md:px-3 max-md:hover:bg-transparent max-md:py-0 max-md:text-ink max-md:underline max-md:underline-offset-4"
                >
                  수정
                </button>
              </div>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm md:grid-cols-3">
                <div className={INFO_ROW_CLASS}>
                  <dt className="text-[11px] font-semibold text-charcoal-3">카테고리</dt>
                  <dd className="text-charcoal">{CATEGORY_LABEL[club.category] ?? club.category}</dd>
                </div>
                {club.division && (
                  <div className={INFO_ROW_CLASS}>
                    <dt className="text-[11px] font-semibold text-charcoal-3">분류</dt>
                    <dd className="text-charcoal">{club.division}</dd>
                  </div>
                )}
                {/* 모바일은 회원 목록이 한참 아래라 회장과 인원을 여기서 먼저 보인다. */}
                {isBelowMd && (
                  <>
                    <div className={INFO_ROW_CLASS}>
                      <dt className="text-[11px] font-semibold text-charcoal-3">회장</dt>
                      <dd className={membersQuery.data && currentLeaderName === null ? 'text-coral-deep' : 'text-charcoal'}>
                        {membersQuery.data ? (currentLeaderName ?? '회장 정보 없음') : '—'}
                      </dd>
                    </div>
                    <div className={INFO_ROW_CLASS}>
                      <dt className="text-[11px] font-semibold text-charcoal-3">회원</dt>
                      <dd className="text-charcoal">{membersQuery.data ? `${membersQuery.data.length}명` : '—'}</dd>
                    </div>
                  </>
                )}
                {club.tags.length > 0 && (
                  <div className="md:col-span-3">
                    <dt className="text-[11px] font-semibold text-charcoal-3">태그</dt>
                    <dd className="flex flex-wrap gap-1 mt-0.5">
                      {club.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-graysoft px-2 py-0.5 text-xs text-charcoal-2"
                        >
                          {tagLabel(tag)}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
                {club.description && (
                  <div className="md:col-span-3">
                    <dt className="text-[11px] font-semibold text-charcoal-3">설명</dt>
                    <dd>
                      <ClubDescription description={club.description} />
                    </dd>
                  </div>
                )}
                {club.logoUrl && (
                  <div>
                    <dt className="text-[11px] font-semibold text-charcoal-3">로고</dt>
                    <dd>
                      <div className="relative mt-0.5 h-10 w-10 overflow-hidden rounded-md bg-graysoft">
                        <ClubLogo logoUrl={club.logoUrl} alt={`${club.name} 로고`} />
                      </div>
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {/* 모바일에만 보인다(카드가 폭을 본다). */}
            <AdminClubOperationCard
              club={club}
              registrationQuery={registrationQuery}
              isClubStale={detailQuery.isFetching || detailQuery.isError}
            />

            {/* 회원 */}
            <section data-pagination-anchor="" className="rounded-lg border border-line bg-graysoft p-5 space-y-4 scroll-mt-16 md:scroll-mt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-ink">
                  회원 {members.length}명
                  {isSearching && filteredMembers.length !== members.length && (
                    <span className="ml-2 text-[13px] font-normal text-charcoal-3">
                      · {filteredMembers.length}명 검색됨
                    </span>
                  )}
                </h2>
                <input
                  type="search"
                  value={memberSearch}
                  onChange={(event) => {
                    setMemberSearch(event.target.value);
                    setMemberPage(0);
                  }}
                  placeholder="이름·학번·전공 검색"
                  aria-label="회원 검색"
                  className="w-full max-w-[240px] rounded-md border border-field bg-white px-3 py-1.5 text-sm focus:border-ink focus:ring-[3px] focus:ring-ink/15 focus:outline-none max-md:min-h-11 max-md:max-w-none"
                />
              </div>

              {membersQuery.isLoading ? (
                <LoadingGate className="min-h-0 py-10" label="회원 목록 불러오는 중" />
              ) : membersQuery.isError ? (
                <p className="text-[13px] text-coral-deep">회원 목록을 불러오지 못했습니다.</p>
              ) : members.length === 0 ? (
                <p className="text-[13px] text-charcoal-3 italic">등록된 회원이 없습니다.</p>
              ) : filteredMembers.length === 0 ? (
                <p className="text-[13px] text-charcoal-3 italic">검색 결과가 없습니다.</p>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1">
                    {pageMembers.map((member) => (
                      <MemberRow key={member.memberId} member={member} />
                    ))}
                  </div>
                  <Pagination
                    page={memberPage}
                    totalPages={totalPages}
                    onChange={setMemberPage}
                    ariaLabel="회원 목록 페이지"
                    totalElements={filteredMembers.length}
                    pageSize={MEMBER_PAGE_SIZE}
                  />
                </div>
              )}
            </section>

            {/* 강제 회장 지정·교체 카드 — 회원을 한 번 받은 뒤에만 (현재 회장 이름을 확정한 뒤 노출). 다시 받다 실패해도 적던 입력이 남게 내리지 않는다. */}
            {membersQuery.data && (
              <AdminAssignLeaderCard clubId={clubId} currentLeaderName={currentLeaderName} />
            )}
          </div>
        </>
      )}
    </main>
  );
}
