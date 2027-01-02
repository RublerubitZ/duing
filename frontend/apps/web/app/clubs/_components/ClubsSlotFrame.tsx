'use client';

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { useSelectedLayoutSegment, useSelectedLayoutSegments } from 'next/navigation';

import { isNavigationPending, subscribeNavigationPending } from '@/app/_lib/backDismiss';
import { parsePositiveIdParam } from '@/app/_lib/idParam';

import { ClubsRouteAnnouncer } from './ClubsRouteAnnouncer';

// modal 미러 라우트 그룹(@modal/(passthrough)/…)의 세그먼트 — 하드 로드 상세·회원 화면의 modal 경로에 들어 있다. 폴더 이름과
// 같아야 한다(미러 구조는 test/clubs/clubs-modal-routes.test.tsx 가 지킨다).
const PASSTHROUGH_SEGMENT = '(passthrough)';

// 숨겨 유지하는 목록 — 모바일은 크림 배경 뒤에 그려 둔 채 덮고 md 이상은 display:none, 안쪽 view-transition-name 은 끈다(아래 문서 주석).
// after: 는 목록 위를 덮는 불투명 크림 막이다 — 세게 튕길 때 목록이 비치던 자리에 크림이 보인다(검색 바 z-40 위).
const HIDDEN_LIST_CLASS =
  'max-md:fixed max-md:inset-0 max-md:-z-10 max-md:overflow-clip md:hidden [&_*]:![view-transition-name:none] ' +
  'max-md:after:absolute max-md:after:inset-0 max-md:after:z-50 max-md:after:bg-cream';

// 예약은 Next 가 주소를 바꾸는 insertion effect 안에서 풀린다 — 그 자리에서 바로 통지를 받아 다시 그리면 dev 콘솔에 React 오류가 찍힌다.
const subscribeNavigationPendingDeferred = (listener: () => void) =>
  subscribeNavigationPending(() => queueMicrotask(listener));

type Props = {
  children: ReactNode;
  modal: ReactNode;
};

/**
 * 동아리 레이아웃의 슬롯 판별·목록 숨김(스펙 P1 §3.2) — 목록에서 상세를 인터셉트(modal 슬롯)로 열 때 목록(children)을 숨긴 채
 * (모바일은 크림 배경 뒤에 그려 둔 채 덮고 md 이상은 display:none — 아래 '숨기는 방식') 마운트해 둬, 뒤로가기(iOS 스와이프 백)에서
 * 다시 그리지 않는다. 판별 값은 이 레이아웃 기준이다(LayoutRouterContext 가 clubs 세그먼트).
 * - 인터셉트 = modal 경로(useSelectedLayoutSegments('modal'))에 미러 그룹 '(passthrough)' 가 없고 마지막 세그먼트가 양의 정수 id 일
 *   때뿐이다((...)clubs/[clubId] 는 동아리 id 로 끝난다). 그 밖에는 children 세그먼트로 가른다(null = 목록, 아니면 전체 페이지). fail-open 이다
 *   — Next 내부 세그먼트('(__SLOT__)'·'__DEFAULT__' 등)는 보지 않아, 모르는 값이 생겨도 목록·하드 로드 상세는 그대로 그려진다(인터셉트를
 *   놓치면 목록이 숨지 않은 채 상세 셸이 그 아래 함께 그려진다 — 빈 화면은 아니다). 남는 의존은 라우트 그룹이 이 값에 남는 동작(Next 문서)이라 Next 를 올리면 clubs-native-back E2E 두 파일 전체를 회원 계정으로 돌린다(루트 CLAUDE.md).
 *   단수형 useSelectedLayoutSegment('modal') 은 경로의 마지막 세그먼트라 하드 로드 상세와 인터셉트가 같은 id 다.
 * - 숨겨 유지하는 것은 목록뿐이다. children 이 목록이 아니면(회원 화면·하드 로드 상세) 인터셉트 동안 렌더하지 않는다 — 숨겨 두면
 *   그 화면 effect 가 계속 돈다(거부된 회원 화면의 접근 가드가 replace 를 끝없이 되풀이한다). 뒤로 오면 다시 마운트된다(현행과 같다).
 * - 목록을 숨긴 채 새로 마운트하지 않는다 — 직전 커밋에 마운트돼 있지 않았으면(회원 화면 → 뒤로 체인, 다른 화면에서 뒤로 들어온
 *   인터셉트 엔트리) 인터셉트 동안 렌더하지 않고 목록이 보일 때 새로 마운트한다. 그래서 목록은 늘 목록 주소의 쿼리로 마운트된다.
 * - children 래퍼는 상태와 상관없이 같은 자리에 둔다(래퍼가 바뀌면 목록이 다시 마운트된다).
 * - 숨기는 방식 — 모바일(md 미만)은 display:none 대신 화면에 고정(fixed·inset 0·overflow clip)한 채 레이아웃 크림 배경 뒤(음수 z-index)에
 *   그려 둔다. display:none 이면 뒤로 오는 순간 sticky 검색 바의 합성층이 새로 만들어지는데, 마침 Safari 가 스와이프 스냅숏을 걷는
 *   프레임이라 그 층이 덜 그려진 채(흐림만) 보였다. 고정이라 문서 높이에 들어가지 않고, 안쪽 view-transition-name 은 모두 끄며,
 *   inert 로 스크린리더·탭 이동·찾기·포인터에서 뺀다. 이름 끄기는 방어용이다 — 지금 모바일 목록 로고에는 이름이 없고 데스크탑 카드는
 *   이 폭에서 display:none 이다. 이름이 생기면 크림 뒤에 있어도 전환 스냅숏에 잡혀 화면 위로 따로 그려지고, 상세에도 같은 이름이
 *   그려지면 겹쳐 전환이 건너뛰어진다. 목록이 가려지는 것은 음수 z-index 가 루트 쌓임 맥락에서 ClubsLayout(.duing)의 불투명 배경
 *   아래에 그려지기 때문이라, 이 래퍼와 루트 사이에 쌓임 맥락을 만들면 안 된다
 *   (clubs-native-back.webkit E2E 가 확인). 다만 상세 맨 아래에서 세게 튕길 때 고정된 목록이 화면에 잠깐 비쳤다(시뮬레이터 녹화) —
 *   그래서 래퍼 안에 목록을 덮는 불투명 크림 막(after:)을 둔다. 목록은 그 아래에서 계속 그려진다.
 *   md 이상은 스냅숏 깜박임 보고가 없어 그대로 display:none 이다.
 * - 상세에서 이동이 시작되면(이동 예약 — backDismiss) 그려 둔 목록을 display:none 으로 걷는다. iOS Safari 는 스와이프 백 뒤 돌아온 화면의
 *   렌더 트리가 그 엔트리를 떠날 때 스냅숏의 절반을 넘어야 스냅숏을 걷고, 못 넘으면 3초 동안 멈춘 그림이 남는다(WebKit
 *   ViewGestureController). 목록 밖(지원서·로그인·회원 화면)으로 나갔다 뒤로 오면 목록 없이 상세만 그려져(위 '새로 마운트하지 않는다')
 *   떠날 때 크기(목록+상세)의 0.16~0.44배였다(2026-12-27 운영 측정). 걷어 두면 스냅숏 크기가 상세만큼이라 돌아온 화면과 같다.
 *   예약이 풀리면(커밋·뒤로가기·failsafe) 다시 그려 둔다 — 목록 노드는 그대로다.
 *   스냅숏 크기는 주소가 바뀔 때 Safari 가 들고 있던 값이고 그 값은 레이아웃이 끝날 때 갱신된다(WebKit 소스 판독) — 프리페치가 끝난
 *   링크는 걷은 뒤 한 프레임도 없이 커밋될 수 있어, 걷는 커밋에서 레이아웃을 한 번 강제한다.
 *   걷지 못한 채 떠나 돌아온 상세가 그래도 작으면 swipeBackSnapshot 이 모자란 만큼 빈 요소를 채워 문턱을 넘긴다.
 *   남는 길 — 예약 없이 떠나는 이동('앞으로 가기', 같은 탭에서 문서째 넘어가는 외부 링크), 8초(예약 failsafe)를 넘겨 커밋되는 이동,
 *   예약이 일찍 풀리는 경우(오버레이를 닫으며 나가는 이동의 popstate). 예약 중에 스와이프 백하면 목록이 걷힌 채라 위 '숨기는 방식'의
 *   처방(검색 바 층 유지)이 그 한 번은 빠진다.
 * - 상세(modal)는 children 래퍼 뒤에 문서 흐름으로 그린다(고정 오버레이 아님 — iOS 문서 스크롤·툴바 접힘 유지).
 * 루트 data-clubs-slot(list·page·intercepted)과 숨은 목록 래퍼의 data-clubs-hidden-list 는 테스트·QA 가 인터셉트와 전체 페이지를
 * 가르는 표식이다. 마지막 자식은 라우트 공지 영역(ClubsRouteAnnouncer)이다.
 */
export function ClubsSlotFrame({ children, modal }: Props) {
  const modalPath = useSelectedLayoutSegments('modal');
  const modalLeaf = modalPath[modalPath.length - 1];
  const intercepted =
    !modalPath.includes(PASSTHROUGH_SEGMENT) && modalLeaf !== undefined && parsePositiveIdParam(modalLeaf) !== null;
  const childSegment = useSelectedLayoutSegment();
  // 밑 화면(children) 세그먼트 경로 — 공지 영역이 들어오는 커밋에서 직전 제목을 이을지 가른다. 첫 세그먼트만으로는 상세(5)와
  // 회원 화면(5/member/notices)이 같다.
  const underlyingKey = useSelectedLayoutSegments().join('/');
  const childIsList = childSegment === null;
  // 직전 커밋에 목록이 마운트돼 있었는지 — 렌더에서 읽고 커밋 뒤에 갱신한다.
  const listMountedRef = useRef(false);
  const keepsHiddenList = intercepted && childIsList && listMountedRef.current;
  const navigationPending = useSyncExternalStore(subscribeNavigationPendingDeferred, isNavigationPending, () => false);
  // 목록 카드를 눌러 상세로 들어오는 커밋도 예약이 선 채다 — 이미 숨겨 둔 목록만 걷는다(막 숨기는 목록을 걷었다 다시 그리지 않는다).
  const keptHiddenRef = useRef(false);
  const collapsesHiddenList = keepsHiddenList && navigationPending && keptHiddenRef.current;
  const rendersChildren = !intercepted || keepsHiddenList;
  const slotState = intercepted ? 'intercepted' : childIsList ? 'list' : 'page';

  useLayoutEffect(() => {
    // 값은 쓰지 않는다 — 읽는 것만으로 레이아웃이 돌아 걷은 크기가 Safari 에 전해진다.
    // offsetTop 이어야 한다: WebKit 은 offsetHeight·getBoundingClientRect 를 읽는 요소 쪽만 보고 건너뛰어, 고정 래퍼만 바뀐 이 커밋에서는 돌지 않는다(2026-12-28 WebKit 27.2 실측).
    if (collapsesHiddenList) void document.documentElement.offsetTop;
  }, [collapsesHiddenList]);

  useEffect(() => {
    listMountedRef.current = rendersChildren && childIsList;
    keptHiddenRef.current = keepsHiddenList;
  });

  return (
    <div data-clubs-slot={slotState}>
      {rendersChildren && (
        <div
          inert={keepsHiddenList}
          className={keepsHiddenList ? (collapsesHiddenList ? 'hidden' : HIDDEN_LIST_CLASS) : undefined}
          data-clubs-hidden-list={keepsHiddenList ? 'true' : undefined}
        >
          {children}
        </div>
      )}
      {modal}
      {/* 라우트 공지 영역은 마지막 자식 — 같은 커밋에서 상세의 제목 effect 뒤, Next 공지기 앞에 돈다(스펙 P1 §3.6). */}
      <ClubsRouteAnnouncer intercepted={intercepted} underlyingKey={underlyingKey} />
    </div>
  );
}
