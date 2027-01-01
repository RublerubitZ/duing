/** 콘솔 화면 하나 — 모바일 헤더가 쓰는 화면 이름과 뒤로 주소. */
export type ConsoleRoute = {
  /** 폴더 이름 그대로의 라우트 패턴. `[clubId]` 자리에는 어떤 값이든 온다. */
  path: `/${string}`;
  title: string;
  /** 한 단계 위 화면. `[clubId]` 는 현재 주소의 값으로 채운다. */
  back?: `/${string}`;
  /** 큰 제목·이동 탭을 둔다. 적지 않으면 뒤로가 없는 화면(메뉴 화면)에만 둔다. */
  expanded?: boolean;
};

/**
 * 현재 주소의 화면을 표에서 찾는다. 화면이 헤더에 이름을 넘기면 불러오는 중·실패 화면에서 비므로 주소로 정한다.
 * 먼저 맞는 줄이 이긴다 — `new` 는 `[id]` 보다 앞에 적는다(console-routes 테스트가 지킨다).
 */
export const resolveConsoleRoute = (routes: readonly ConsoleRoute[], pathname: string) => {
  const segments = pathname.replace(/\/$/, '').split('/');
  for (const route of routes) {
    const parts = route.path.split('/');
    if (parts.length !== segments.length) continue;
    if (!parts.every((part, index) => part.startsWith('[') || part === segments[index])) continue;
    const back: `/${string}` | undefined =
      route.back &&
      `/${route.back.slice(1).replace(/\[\w+\]/g, (param) => segments[parts.indexOf(param)] ?? param)}`;
    return { path: route.path, title: route.title, back, expanded: route.expanded ?? route.back === undefined };
  }
  return null;
};

/** 이동 탭 글자 — 메뉴 이름에서 끝의 ' 관리'만 뗀다(모집 관리 → 모집). */
export const consoleTabLabel = (menuTitle: string) => menuTitle.replace(/ 관리$/, '');
