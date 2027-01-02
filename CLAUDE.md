# CLAUDE.md — du-ing (monorepo)

대구대학교 동아리 통합 플랫폼 **Du-ing(두잉)** 모노레포 루트.
파트별 상세 규칙은 작업 디렉터리의 `CLAUDE.md` 와 `AGENTS.md` 를 따른다.

```
duing/
├── backend/          Spring Boot 3.5 / Java 21
│   ├── CLAUDE.md     백엔드 작업 규칙 (DDD·Flyway·QueryDSL·테스트 등)
│   └── AGENTS.md     백엔드 아키텍처·구현 패턴 레퍼런스
├── frontend/         Next.js 16 + React 19 / pnpm workspaces
│   ├── CLAUDE.md     프론트 작업 규칙 (App Router·React Query·Zustand 등)
│   └── AGENTS.md     프론트 구조·패턴 레퍼런스
├── REQUIREMENTS.md   MVP 요구사항 정의서 (4도메인 · 15개 API)
├── README.md         서비스 소개 · 사용자/운영진/총동연 가이드
├── DEVELOPMENT.md    빠른 시작 · 기술 스택 · 협업 규칙 · 환경변수
└── .claude/          전역 에이전트 + 스킬 (현재 백엔드 위주)
```

→ 백엔드 작업: [`backend/CLAUDE.md`](./backend/CLAUDE.md) + [`backend/AGENTS.md`](./backend/AGENTS.md)
→ 프론트 작업: [`frontend/CLAUDE.md`](./frontend/CLAUDE.md) + [`frontend/AGENTS.md`](./frontend/AGENTS.md)

---

## 공통(monorepo-wide) 규칙

### 시작 전
- 요청이 모호하면 먼저 질문한다
- 수정할 파일은 반드시 읽고 기존 패턴(폴더 구조, 네이밍, 어노테이션·import 순서)을 파악한 뒤 작업한다
- 솔루션 로직을 스스로 검토한 후 제시한다

### 코드 작성
- 요청된 작업 범위만 수정한다 (불필요한 리팩토링 금지)
- 완전히 실행 가능한 코드만 제공한다 (의사코드 금지)
- 변수명은 역할이 드러나도록 작성한다 — `dto`/`r`/`e`/`data`/`res` 같은 모호한 축약 금지
- **시크릿/환경변수 하드코딩 절대 금지** — `.env*` 또는 CI Secret 으로만 주입

### Git / PR
- 브랜치명: `{type}/{설명}` (예: `feat/club-list-ui`). 이슈가 있으면 `{type}/{이슈번호}-{설명}`
- 커밋 메시지: **Conventional Commits + 한국어** — `{type}({scope}): 작업 내용`
  - 예: `feat(frontend): 동아리 목록 필터 추가`, `fix(backend): 중복 지원 검증 누락 수정`
  - type: `feat` `fix` `refactor` `docs` `test` `chore` `ci` `perf`
  - scope: `frontend` `backend` `web` `deploy` `spec` `ci` 등 — 여러 파트에 걸치면 생략 (`refactor: …`)
  - `[#이슈번호] 작업 내용` 형식은 쓰지 않는다
- **PR 제목도 커밋과 같은 형식으로 쓴다** — `develop` 은 squash 머지라 PR 제목이 그대로 develop 커밋 메시지가 된다
- PR 본문: 🚀 작업 내용 / 🤔 고민했던 내용 / 💬 리뷰 중점사항 — 파일·클래스명 나열 금지, 자연스러운 문장으로
- **1개 단위 = 1 브랜치 = 1 PR** 원칙 (백엔드: API 단위 / 프론트: 페이지 단위)
- 모든 작업 브랜치는 `develop` 에서 분기, `develop` 으로 PR

### CI
- `.github/workflows/ci-gate.yml` — **모든 PR 에서 실행**. 변경 영역을 판정해 아래 세 워크플로를 필요한 만큼만 호출하고, 그 결과를 모아 `Gate` 체크 하나로 낸다.
- `.github/workflows/backend-ci.yml` — `backend/**` 변경 시 (PR 은 게이트가 호출, develop·main push 는 직접 실행)
- `.github/workflows/frontend-ci.yml` — `frontend/**` 변경 시 (동일)
- `.github/workflows/deploy-config-ci.yml` — `deploy/**`·`backend/src/main/resources/application-prod.yml`·백업 워크플로(`backup.yml`·`restore-rehearsal.yml`)·배포 워크플로(`deploy-backend.yml`) 변경 시 (동일)
- PR 템플릿: [`.github/PULL_REQUEST_TEMPLATE.md`](./.github/PULL_REQUEST_TEMPLATE.md)

`develop` 브랜치 보호의 필수 체크는 **`Gate` 하나뿐**이다. 개별 CI 를 직접 필수로 지정하면, 해당 경로를
건드리지 않은 PR 에서는 체크가 생성되지 않아 GitHub 이 이를 pending 으로 간주하고 머지가 영구히 막힌다.
게이트는 "변경이 있는데 성공이 아닌" 경우와 "변경이 없는데 건너뛰지 않은" 경우를 모두 실패로 처리하므로,
영역으로 판정된 변경이 검사 없이 통과하는 경로는 없다(어느 영역에도 들지 않는 파일만 바꾼 PR 은 돌릴 검사가 없어 통과한다).
게이트 자신이 바뀌거나 변경 경로가 3000건 이상이면(PR 파일 목록 API 가 3000개에서 잘린다) 전 영역 CI 를 모두 돌린다.

### Dependabot
- `.github/dependabot.yml` 이 월 1회(09:00 KST) 생태계별 묶음 PR 을 연다 — GitHub Actions·프론트 npm·백엔드 Gradle
  - 배포 액션(`docker/*`·`appleboy/*`)은 `actions-deploy` 로 따로 묶는다
  - 세 생태계 모두 메이저는 제외하고, 새 릴리스는 7일 뒤에 받는다
  - 보안 업데이트 PR(저장소 설정으로 켬)은 이 제약 없이 알림이 생길 때마다 온다. BOM 이 관리하는 전이 의존성은 PR 없이 알림만 온다 — 오버라이드로 대응
  - QueryDSL 보안 PR 이 7.x 를 제안하면 머지하지 않고 닫는다 — 7.x 는 Hibernate 7(Boot 4) 전용이다. 알림은 dismiss 하지 않고 노출 경로를 평가해, 필요하면 Boot 4 전환을 앞당긴다
  - 프론트 `pnpm.overrides` 의 `@sentry/bundler-plugins>glob` 은 `@sentry/nextjs` 10.x 가 glob 13 을 묶어 보안 수정판(14.0.6+)을 못 받아 둔 것이다 — Sentry 11 로 올리면(플러그인이 glob ^14 를 직접 선언) 지운다. 11 은 첫 로드 JS 가 gzip 약 29KB 늘어 보류 중이다
  - 프론트 Radix(`@radix-ui/*`)는 버전 업데이트를 받지 않는다(ignore) — 터치 드롭다운 클릭 관통 회귀(#1331)가 해결되면 ignore 를 지운다. Radix 보안 PR 은 #1331 의 터치 QA(390 폭, 메뉴 4곳)를 거친 뒤 머지한다
  - 프론트 `next-view-transitions` 는 `frontend/patches` 로 패치해 쓰므로 버전 업데이트를 받지 않는다(ignore) — 올릴 때는 새 버전에 `pnpm patch` 를 다시 만들고 `test/lib/view-transitions-popstate-patch.test.tsx` 로 확인한다. 보안 PR 은 패치 미적용으로 설치가 실패하므로 같은 절차로 직접 올린다
  - 프론트 `next` 를 올리는 PR 은 머지 전에 `frontend/apps/web/e2e/clubs-native-back*.spec.ts` 두 파일 전체를 회원 계정 환경변수(`E2E_MEMBER_*`)와 함께 돌린다 — 동아리 목록 유지(P1)의 슬롯 판별은 라우트 그룹 세그먼트 노출에, 인터셉트 상세의 탭 제목 유지(로그아웃 포함)는 Next 의 head `<title>` 커밋 방식(16.4 는 `<title>` 이 빠지는 틈이 생길 수 있다)에 맞춘 제목 연속성 가드(`ClubsRouteAnnouncer`)에 기대고, CI 의 E2E 는 인증 초기 상태 한 벌뿐이라 이 두 파일은 돌지 않는다(세그먼트 표기만 단위 가드 `test/clubs/clubs-modal-segment-path.test.ts` 가 CI 에서 본다)
    - 같은 PR 에서 총동연 주간 브리핑의 주소 정리도 브라우저로 본다 — `/admin/weekly-briefing` 에 `?week=` 없이 들어와 주소가 `?week=…` 로 정리된 뒤, 사이드바 '주간 브리핑'을 다시 눌러도 `?week=` 가 남아야 한다. 데스크톱 폭에서 '주간 브리핑'을 3번 다시 눌러도 `history.length` 가 그대로여야 한다 — `<Link replace>` 가 주소창과 목적지가 달라도 `replaceState` 로 끝나는 동작에 기댄다. 정리 effect 는 같은 주소로 이동해도 Next 가 새로 만드는 `useParams()` 객체에 기대고(Next 동기화를 건너뛰는 `history.replaceState` 라 `useSearchParams` 는 바뀌지 않는다), 단위 테스트는 이 Next 동작을 목으로 흉내 낼 뿐이다. 같은 신호로 새 주를 넘긴 탭의 '보던 주 고정'도 풀린다 — 지난주를 보던 탭의 시계를 다음 월요일로 옮기고 다른 브라우저 탭으로 갔다 돌아온 뒤 인쇄에 보던 주와 새 주 안내가 남는지, 화살표를 누르면 주가 바뀌는지도 본다
    - 같은 PR 에서 아이폰(iOS 시뮬레이터나 실제 기기) Safari 의 스와이프 뒤로가기도 본다 — 운영진 콘솔에서 메뉴 서랍을 열어 다른 화면으로 간 뒤 화면 끝을 밀어 돌아왔을 때, 이전 그림에 3초 멈추지 않아야 한다(정상은 약 0.5초). 빈 요소 채우기(`swipeBackSnapshot`)는 Next 가 뒤로 간 화면을 커밋할 때 DOM 을 바꾸는 것과 같은 태스크에서 `replaceState(__NA)` 를 부르는 동작에 기대고, 이 신호가 바뀌면 오류 없이 예전 멈춤으로 돌아간다. 단위 테스트는 신호를 흉내 낼 뿐이라 CI 가 알아채지 못한다
- **릴리스 게이트(develop 을 main 으로 내보내기 직전의 GO/NO-GO 점검)에서 직전 릴리스 뒤의 spring.io 권고를 직접 대조한다**(#1318) — 프론트 단독 릴리스도 돌린다(기준점이 직전 릴리스라 건너뛰면 그 사이 권고가 빈다)
  - 왜: spring.io 권고는 GitHub 에 대개 패키지 범위 없이(unreviewed) 올라 Dependabot·OSV 로 잡히지 않고, 리뷰돼 알림이 와도 몇 주 늦다(8/20 권고 → 10/7·10/12 알림 #5·#11). Spring 3.5 줄(Boot 3.5·Framework 6.2·Security 6.5·Data JPA/Commons 3.5·Micrometer 1.15·Retry 2.0)은 OSS 지원도 끝나(2026-06-30) 수정판이 Enterprise 전용이다
  - 목록(직전 릴리스 7일 전부터). 첫 줄 = `since <창 기준일>`, 행 = 날짜·심각도·프로젝트·slug·영향 범위(`도입~마지막 영향`)·`fix=<버전>/<oss|enterprise>,…` — fix 열은 영향 범위 열과 같은 순서로 범위마다 공백으로 나뉘고, 수정판이 없는 범위는 `-` 다:

    ```sh
    git fetch -q origin main && curl -fsS --max-time 30 https://spring.io/page-data/security/page-data.json |
      LC_ALL=C jq -r --arg since "$(git log -1 --format=%cs origin/main)" '["since \($since)"] + [
        .result.data.cves.nodes[].fields
        | select(.projectSlug | IN("spring-boot","spring-framework","spring-security","spring-data-jpa","spring-data-commons","spring-retry","micrometer"))
        | select(.slug == "cve-2026-47834" or ((.publishedAt | strptime("%B %d, %Y") | mktime) >= (($since | strptime("%Y-%m-%d") | mktime) - 7*86400)))
        | "\(.publishedAt)\t\(.severity)\t\(.project)\t\(.slug)\t\(.affected | fromjson | .versions | map("\(.introduced // "?")~\(."last-affected")") | join(" "))"
          + "\tfix=\(.affected | fromjson | .versions | map([(.fixes // [])[] | "\(.version)/\(.availability)"] | if . == [] then "-" else join(",") end) | join(" "))"
      ] | .[]'
    ```

  - `cve-2026-47834` 줄은 기준 행이다 — 결과를 다 모은 뒤에 출력하므로 받기 실패·피드 형식 변경·처리 오류가 하나라도 있으면 이 줄도 나오지 않는다. 이 줄이 없거나, 있어도 fix 열에 `3.5.14/enterprise` 가 없으면(수정판 키 이름이 바뀌면 오류 없이 `-` 만 찍히므로 피드 형식 변경으로 본다) 결과를 믿지 않는다 — https://spring.io/security 를 직접 열어 직전 릴리스 7일 전부터의 권고를 대조하기 전에는 게이트를 통과시키지 않는다. 기준 행이 정상이면 첫 줄 since 가 직전 릴리스 날짜와 맞는지 보고, since 줄과 기준 행을 뺀 나머지가 대조 대상이다
  - 7일을 겹쳐 보는 이유: `publishedAt` 은 시각 없는 미국 날짜이고, 게이트 실행과 배포 사이에도 틈이 있다
  - 판정: 우리 버전이 영향 범위인가 → fix 열에서 그 범위 자리에 oss 수정판이 있으면 BOM 오버라이드로 올린다(위 Dependabot 항목의 전이 의존성 대응과 같다) → oss 수정판이 없으면 권고의 전제 조건이 코드에 있는가 → 도달할 수 있으면 이슈를 연다. 권고 원문은 `https://spring.io/security/<slug>`
  - 프로젝트 목록은 운영 의존성의 Spring 계열이다 — 새 Spring 프로젝트를 들이면 목록과 위 버전 줄에 넣는다
  - 네이티브 쿼리 메서드가 `Sort`·`Pageable` 을 받는 조합(CVE-2026-47834)은 `NativeQuerySortGuardTest` 가 막는다
- **같은 게이트에서 OpenFeign QueryDSL 저장소의 권고도 대조한다** — 우리는 원본 `com.querydsl` 이 아니라 OpenFeign 포크(`io.github.openfeign.querydsl`)를 쓴다
  - 왜: 저장소에만 공개되고 GitHub 전역 권고 DB·OSV 에는 안 올라 Dependabot 알림이 오지 않는 권고가 있다(2026-11-26 정렬 HQL 인젝션 — 월간 묶음 #1819 를 리뷰하다 알았다)
  - 목록(전체 기간, 최신 먼저) — 행 = 날짜·심각도·권고 ID·제목·`모듈 영향 범위 fix=수정판`. 모듈 이름은 손으로 적는 값이라 거르지 않고 모두 출력한다:

    ```sh
    gh api 'repos/OpenFeign/querydsl/security-advisories?per_page=100' --jq 'sort_by(.published_at) | reverse | .[]
      | "\(.published_at[:10])\t\(.severity)\t\(.ghsa_id)\(if .withdrawn_at then " (철회)" else "" end)\t\(.summary)\n    "
        + ([.vulnerabilities[]? | "\(.package.name) \(.vulnerable_version_range) fix=\(.patched_versions // "-")"] | join("\n    "))'
    ```

  - `GHSA-3rx4-26mp-6828` 이 기준 행이다 — 그 아래에 `io.github.openfeign.querydsl:querydsl-core >= 6.0, < 6.12.2 fix=6.12.2` 가 없으면 결과를 믿지 않고 https://github.com/OpenFeign/querydsl/security/advisories 를 직접 연다
  - 판정: 운영에 실리는 모듈은 jpa 와 core 다 — 버전은 `cd backend && ./gradlew dependencyInsight --dependency querydsl --configuration runtimeClasspath` 로 본다. apt·codegen 은 빌드 때만 쓰므로(그쪽이 끌어오는 core 6.12 도 같다) 빌드 중에 닿거나 생성된 Q 클래스(운영 jar 에 실린다)에 영향을 주는 권고인지 본다. 다른 모듈(sql 등)만 적힌 권고도 본문에서 jpa·core 를 언급하는지 확인한다
  - 영향 범위면 6.x 수정판으로 올린다. 수정판이 없으면 전제 조건이 코드에 있는지 보고, 도달할 수 있으면 이슈를 연다(7.x 로는 올리지 않는다 — 위 Dependabot 항목)
  - 6.x 는 고친 모듈만 새 버전이 나오기도 해(jpa 6.12.4·core 6.12.2·apt 6.12) jpa 와 apt 의 버전 변수를 나눠 뒀다. apt 는 Dependabot 이 올리지 못하니(분류자 `:jpa` 가 붙은 선언은 읽지 못한다) [Maven Central](https://repo1.maven.org/maven2/io/github/openfeign/querydsl/querydsl-apt/maven-metadata.xml) 에서 새 6.x 를 확인해 직접 올린다
- 백엔드 의존성은 `dependency-submission.yml` 이 develop 의 빌드 파일 변경 때 dependency graph 에 제출한다(운영 runtimeClasspath 만)
- **squash 머지 때 제목을 한국어 Conventional Commits 로 고친다** — 예: `chore(backend): 의존성 월간 업데이트 — jsoup 1.23.3 외 2건 (#N)`. 봇 PR 본문은 그대로 둔다
- **Dependabot PR 은 90일 안에 머지하거나 닫는다** — 무반응이 90일을 넘으면 Dependabot 이 버전·보안 업데이트를 모두 멈춘다
  - 닫은 PR 의 버전은 다시 오지 않는다. 그 뒤 새 버전이 나오면 다음 묶음에 실린다
- Dependabot PR 이 `deploy-backend.yml` 을 바꾸면(`actions-deploy` 묶음, 또는 `actions/checkout` 갱신) PR 에서는 스크립트 린트와 Caddy 태그 일치만 본다(`deploy-config-ci.yml`) — 바뀐 액션은 main 배포 전까지 실행되지 않는다
  - 머지 뒤 첫 main 배포에서 `deploy-backend` 실행을 지켜보고, 실패하면 해당 액션을 되돌리는 PR 을 낸다(운영은 기존 이미지로 남는다)
- PR 에서 도는 워크플로(`ci-gate` 와 그 호출 대상)의 `permissions` 는 read 로 유지한다 — Dependabot PR 도 워크플로에 적힌 권한을 그대로 받는다
- Dependabot 브랜치(`dependabot/**`)는 Vercel 프리뷰를 만들지 않는다(`frontend/apps/web/vercel.json`)
  - 비밀값이 있는 빌드 환경에서 검증 전 패키지가 설치·실행되지 않게 한다. 프론트 빌드 검증은 CI 가 한다
- `dependency-submission.yml` 의 `GITHUB_DEPENDENCY_GRAPH_JOB_CORRELATOR` 값은 바꾸지 않는다 — 스냅샷 식별자라 바꾸면 옛 그래프가 병합돼 남는다(되돌리려면 옛 식별자로 빈 스냅샷을 직접 제출해야 한다)
- 저장소 설정의 Automatic dependency submission 은 켜지 않는다(중복 제출)

### 에이전트 & 스킬 자동 사용
모든 에이전트(`.claude/agents/`)와 스킬(`.claude/skills/`)은 사용자가 명시적으로 요청하지 않아도
작업 맥락에 맞으면 능동적으로 사용한다.

---

## 절대 금지 (전 영역 공통)

- 시크릿 값을 코드/yml/공개 채널에 직접 기재
- 의사코드·미완성 코드 제공
- 영역별 추가 금지 사항은 각 `CLAUDE.md` 참조
