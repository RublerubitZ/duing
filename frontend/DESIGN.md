# Du-ing — Style Reference
> 크림 종이 위 딥그린 잉크로 꾸민 캠퍼스 스크랩북

**Theme:** light (라이트 고정 — `color-scheme: light`, 다크모드 없음)

Du-ing 의 비주얼 랭귀지는 따뜻한 크림 캔버스(#F6F3EC) 위에서 딥 포레스트 그린 잉크(#1F4A36)가 모든 구조적 무게를 담당하는 에디토리얼 스크랩북이다. 헤딩과 프라이머리 버튼은 잉크가, 장식은 세이지(#9DB6A0)가 맡는다 — Sparkle 스티커, 형광펜 밑줄, 라이브 도트가 전부 세이지다. 깊이는 두꺼운 테두리가 아니라 크림 위에 놓인 흰 면과 잉크색 틴트 소프트 섀도, 그리고 인라인 rotate 로 기울인 카드 콜라주가 만든다. 크림 위 흰 카드는 테두리 없이 면으로만 가르고, 1px 웜그레이 헤어라인(#E5E2DA)은 흰 면 위에 또 놓인 상자·표와 목록의 행·고정 바 chrome 처럼 면만으로 경계가 서지 않는 자리에 쓴다 — 섹션과 섹션 사이는 여백이 가른다. 타이포는 Pretendard 한 서체로 통일하고 위계를 weight 로 만든다 — 78px 초대형 헤드라인이 ExtraBold 로 포스터처럼 외치고, Bold 가 섹션 제목을, SemiBold 가 카드 제목과 라벨을, Regular 가 본문을 맡는다. 와이드 트래킹을 준 영문 대문자 마이크로 라벨(`01 / 04`)이 사전(辭典) 같은 격식을 더한다. 무드는 절제된 playful — 이모지는 그래픽 레이어에만, 느낌표는 페이지당 1회, 장난기는 `두잉/ing` 워드플레이로만 표현한다.

> 토큰 원본: `apps/web/tailwind.config.ts` + `apps/web/app/globals.css`
> 모든 토큰은 **`.duing` 스코프 안에서만 적용**된다 — 페이지 루트에 `className="duing min-h-screen bg-cream"` 래퍼 필수.

## Tokens — Colors

이름이 같은 Tailwind 토큰과 `.duing` 스코프 CSS 변수(`var(--ink)` 등)는 값이 같다. 변수는 인라인 스타일·SVG 속성처럼 클래스를 쓸 수 없는 자리에서만 쓰고, 표의 Token 칸에 변수명이 적힌 색만 변수가 있다(`test/lint/css-variable-defined.test.ts` 가 정의 없는 `var(--…)` 사용을 막는다). 파스텔 pill 페어는 `:root` 에 `--pill-{warm,coral,berry,sky}-{bg,ink}` 변수로도 있다 — `.duing` 밖(`/apply`·`/join`)에서 풀리는 두잉 토큰 색 변수는 이것뿐이라, 그 화면에서는 Tailwind 클래스나 `theme()` 을 쓴다. 칩에는 변수 대신 `.pill-*` 클래스를 쓴다.

| Name | Value | Token | Role |
|------|-------|-------|------|
| Ink | `#1F4A36` | `ink` / `--ink` | 프라이머리 — 버튼 배경, 강조 텍스트, 활성 네비 언더라인. 모든 섀도의 베이스 색이기도 하다 |
| Ink Deep | `#143025` | `ink-deep` / `--ink-deep` | 헤딩 텍스트(h1~h4 자동), `btn-primary` hover, 다크 띠 배경 — 페이지에서 가장 어두운 잉크 |
| Ink Soft | `#2E6149` | `ink-soft` / `--ink-soft` | ink 의 밝은 변형 — 저빈도 보조 |
| Sage | `#9DB6A0` | `sage` / `--sage` | **장식 전용** — Sparkle, 형광펜 밑줄(`border-sage`), 라이브 도트. 텍스트 컬러로 승격 금지 |
| Sage Deep | `#4D6850` | `sage-deep` / `--sage-deep` | 밝은 바탕 위 세이지 톤 글자 — `bg-sage/10` 배지 글자·아이콘(AA 4.5:1 이상) |
| Sage Soft | `#C9D8CC` | `sage-soft` / `--sage-soft` | 연한 보더, 히어로 블러 원 그라디언트 |
| Sage Mist | `#E8EEE8` | `sage-mist` / `--sage-mist` | `.pill` 기본 배경, CTA 패널 서피스 |
| Sage Tint | `#F1F5F1` | `sage-tint` / `--sage-tint` | hover·선택 상태 배경 (드롭다운 항목 등 인터랙션 피드백) |
| Cream | `#F6F3EC` | `cream` / `--cream` | 페이지 캔버스 — 모든 것이 올라가는 따뜻한 종이 |
| Cream 2 | `#EFEBE0` | `cream-2` / `--cream-2` | 한 톤 어두운 크림 — 푸터 배경 |
| Paper | `#FFFFFF` | `paper` / `--paper` | 카드·서피스 흰색, 반전 텍스트 |
| Paper Warm | `#FBFAF6` | `paper-warm` | 총동연 콘솔 사이드바 표면 |
| Charcoal | `#2F3433` | `charcoal` / `--charcoal` | 본문 기본 텍스트 (`.duing` 기본값) |
| Charcoal 2 | `#4A504F` | `charcoal-2` / `--charcoal-2` | 보조 텍스트 |
| Charcoal 3 | `#5C645F` | `charcoal-3` / `--charcoal-3` | 메타·캡션·빈 상태 텍스트 — 텍스트 위계의 바닥 |
| Line | `#E5E2DA` | `line` / `--gray-line` | 구분선·표·흰 면 위 중첩 상자 보더의 기본 — 1px 웜그레이 헤어라인. 점선 변형도 이 색. 크림 위 흰 카드에는 쓰지 않는다(면으로만 가름). 입력칸 테두리는 `field` |
| Field | `#828884` | `field` / `--field` | 입력칸·선택칸·글상자의 테두리 — 주변과 3:1 이상(흰 바탕 3.62, 크림 3.26, 크림2 3.04). 테두리 없이 흰 면으로만 분리하는 홈 검색 캡슐은 시안대로 예외. 흰 면 위 중첩 상자·표·구분선에는 쓰지 않는다(그쪽은 `line`) |
| Gray Soft | `#F0EDE5` | `graysoft` / `--gray-soft` | `btn-ghost` hover, 빈 상태 배경 워시 |
| Warm | `#E8B968` | `warm` / `--warm` | 옐로 액센트 — pill 페어 전용 (`#fbefd7` / `#8e6620`) |
| Coral | `#D97757` | `coral` / `--coral` | 코랄 액센트 — pill 페어(`#fce2d9` / `#9a3f23`). 흰 글자를 얹는 위험 버튼·긴급 배지는 coral 이 아니라 `danger` |
| Berry | `#B65672` | `berry` / `--berry` | 베리 액센트 — pill 페어 (`#f6dce3` / `#7e2a45`) |
| Sky | `#6A95B8` | `sky` / `--sky` | 블루 액센트 — pill 페어 (`#dde8f1` / `#2f557a`). 숫자 스케일(`sky-100` 등)은 Tailwind 기본 하늘색이라 쓰지 않는다 |
| Warm Deep | `#865D14` | `warm-deep` | `bg-warm/10` 배지·안내 글자 — 대기·주의 |
| Coral Deep | `#A54525` | `coral-deep` / `--coral-deep` | `bg-coral/10` 배지·경고 글자 — 미납·충돌·오류. 흰 글자를 얹는 솔리드는 `danger` |
| Sky Deep | `#406786` | `sky-deep` / `--sky-deep` | `bg-sky/10` 배지 글자, 차트 보조 계열 — 정보 |
| Danger | `#B04A28` | `danger` / `--danger` | 파괴적 액션(정지·삭제·강제 로그아웃)과 긴급 상태 배지 — 흰 글자를 얹는 솔리드(5.45:1). hover 는 `#9A3F23` |
| Neutral Mid | `#8A8F98` | `--neutral-mid` | 결과 없이 끝난 지원의 스테퍼 마디 — 진행 초록과 밝기로 구분되는 중간 회색(흰 바탕 3.25:1). 변수만 있고 Tailwind 토큰은 없다 |
| Console | `#34463E` → `#2A382F` | `console` / `console-deep` | 운영진 콘솔 사이드바·모바일 상단바·동아리 전환 메뉴의 진한 초록 표면(위 → 아래 그라디언트) |

**파스텔 팔레트(`pastel-*`)** — 시설 주간 그리드의 확정 예약 블록(범례 포함)과 알림 종류 배지에 쓴다. 아래 액센트 `.pill-*` 페어와는 다른 토큰이다. Tailwind 토큰만 있고 CSS 변수는 없다.

| 이름 | 배경 | `-border` | `-accent`(왼쪽 띠·블록 이름, 알림 배지 배경 `/10`) | `-deep`(알림 배지 글자) |
|------|------|-----------|-----------|---------------|
| `pastel-mint` | `#D9EAE0` | `#B0D2C0` | `#3E8F6E` | `#2F6D54` |
| `pastel-lemon` | `#ECE6C0` | `#D6C98C` | `#8A7524` | — |
| `pastel-coral` | `#F4DBD1` | `#E6B4A2` | `#C15B39` | — |
| `pastel-lavender` | `#E3DCF0` | `#C4B6E0` | `#7059A6` | `#69549C` |
| `pastel-beige` | `#E9DEC9` | `#D2BF9E` | `#927A50` | `#715E3E` |
| `pastel-rose` | `#F3D8E2` | `#E1AEC1` | `#B15277` | — |

액센트 4색(warm·coral·berry·sky)은 포인트 전용 — 파스텔 배경 + 딥톤 텍스트 pill 페어로만 쓰고 큰 면적에 깔지 않는다. 카테고리/도메인 틴트 배경은 `linear-gradient(135deg, ${color}22 0%, ${color}11 100%)` (hex 알파 13%/7%) 공식.

## Tokens — Typography

### 타입 스케일 — Figma `컴포넌트 > Font Guide` 가 SoT
서체는 **Pretendard 하나**이고 위계는 전부 weight 로 만든다. 아래 표가 디자인 시스템의 Font Guide
원본이며, 새 화면을 만들 때는 크기를 눈대중으로 고르지 말고 **역할부터 고른 뒤** 그 행을 쓴다.

| Style | Size | Weight | 용도 |
| --- | --- | --- | --- |
| Display / XL | 72px | **ExtraBold 800** | 메인 히어로 문구 |
| Display / L | 64px | **ExtraBold 800** | 작은 히어로 문구 |
| Heading / H1 | 48px | **Bold 700** | 페이지 제목 |
| Heading / H2 | 36px | **Bold 700** | 큰 섹션 제목 |
| Heading / H3 | 28px | **Bold 700** | 섹션 제목 |
| Heading / H4 | 24px | **SemiBold 600** | 카드·콘텐츠 제목 |
| Label / Navigation | 20px | **SemiBold 600** | 상단바 메뉴 |
| Label / Large | 18px | **SemiBold 600** | 큰 버튼, 탭 |
| Label / Medium | 16px | **SemiBold 600** | 일반 버튼, 카드 라벨 |
| Body / Large | 18px | **Regular 400** | 큰 본문 |
| Body / Medium | 16px | **Regular 400** | 기본 본문 |
| Body / Small | 14px | **Regular 400** | 보조 설명 |
| Caption / Regular | 12px | **Regular 400** | 날짜, 작은 정보 |

**Medium 500 은 쓰지 않는다.** Font Guide 에 없는 단계라, 섞이는 순간 Regular 와 SemiBold 사이가
흐려져 위계가 무너진다. 굵게 하고 싶으면 한 단계를 올리는 게 아니라 역할을 다시 고른다.

- **자동 적용:** `.duing` 스코프에서 h1~h3 는 `text-ink-deep font-bold tracking-tightest`,
  h4 는 같은 규칙에 `font-semibold`. line-height 1.1.
- **Display:** 히어로 문구는 h1 기본(Bold)보다 한 단계 위인 ExtraBold 라 `.type-display` 로 지정한다.
  행간은 1.1 이 아니라 **1.28** — 시안의 히어로가 이 값이고, 1.0 으로 붙이면 세 줄이 뭉쳐 보인다.
- **Letter spacing:** `tracking-tightest`(-0.03em). Pretendard 는 큰 사이즈에서 -0.02em 보다 한 단계
  더 조여야 시안과 같은 밀도로 읽힌다.
- **숫자 정렬:** 모노 서체를 두지 않는다. 시각·날짜·개수처럼 자릿수가 흔들리면 안 되는 자리는
  `tabular-nums`(font-variant-numeric)로 처리한다 — 서체를 바꾸지 않고 자간만 고정한다.
- **픽토그램:** 시안의 카테고리 그림은 토스페이스(Tossface)다. 웹폰트가 아니라 토스팀이 배포하는
  **원본 SVG**(`/public/tossface`, 파일명 = 유니코드 코드포인트)를 그대로 가져다 쓴다.
  컬러 이모지 폰트라 서브셋 하나가 0.5~1.9MB 이고, 홈의 픽토그램 8개는 서브셋 6개에 흩어져 있어
  폰트로 받으면 약 5.9MB 다 — 같은 그림이 SVG 로는 합계 9KB 다. CSP 의 `font-src 'self'` 도
  CDN 폰트를 막는다. 파일은 수정하지 않는다(라이선스가 2차적저작물을 금지). 출처 표시는 푸터에 둔다.

### Pretendard — 기능하는 모든 것: 본문·버튼·카드·네비. 디스플레이가 외칠 수 있도록 조용히 받친다 · `font-body`
- **Substitute:** system-ui, -apple-system
- **Weights:** 400, 600, 700, 800 (Font Guide 스케일 — 500 은 쓰지 않는다)
- **Sizes:** 11(콘솔에서는 칩·배지 한정 — 공개 화면의 탭바 라벨·사전식 주석은 예외), 11.5, 12(text-xs), 12.5, 13, 13.5, 14, 15, 16(text-base), 18(text-lg) — 표준 스케일 대신 **픽셀 임의값이 기본** (`text-[13.5px]` 등)
- **Line height:** 1.5 (`.duing` 기본), 히어로 서브카피 1.6
- **Letter spacing:** -0.005em (`.duing` 기본), `font-feature-settings: 'ss01' 'ss02' 'cv11'`
- **Role:** 본문·UI 전부. 위계는 크기보다 **색 3단**(charcoal-3 → charcoal-2 → ink/ink-deep+bold)으로 만든다.

### 마이크로 라벨 — 예전 모노 자리. 서체를 바꾸지 않고 트래킹과 대문자로 격식을 만든다
모노 서체(JetBrains Mono)는 제거했다. 서체를 하나로 줄이면서, 모노가 담당하던 두 가지 일을 나눴다.

- **격식(사전·도감 톤):** 서체가 아니라 **와이드 트래킹 + 영문 대문자**가 만든다.
  `text-[11~11.5px] font-semibold tracking-[0.14em~0.22em]` 조합이 시그니처 —
  배지(`DU + ING`), 사전식 주석, 인덱스 칩. Label 역할이므로 굵기는 SemiBold 다.
- **자릿수 고정(카운터·시각·날짜):** `tabular-nums` 로 처리한다. 페이저(`1 / 4`), 주간 그리드
  시간 라벨(`09:00`), 금액처럼 행마다 폭이 흔들리면 안 되는 곳이 대상이다.
  모노를 걷어낸 뒤 이 속성이 유일한 정렬 수단이므로, 숫자가 세로로 쌓이는 UI 에서는 빠뜨리지 말 것.
- **콘솔·내비의 그룹 라벨은 마이크로 라벨이 아니다:** 사이드바 그룹 이름(`모집`, `커뮤니티 운영`)과 드롭다운 머리말처럼
  한글로 길을 알려 주는 라벨은 12px(`text-xs font-semibold`)로, 대문자·와이드 트래킹 없이 쓴다.
  한글 10px 대 글자에 자간을 벌리면 읽기 어렵고, 한글에는 대문자 격식이 생기지 않는다.

### Type Scale

| Role | Size | Line Height | Letter Spacing | 실제 클래스 |
|------|------|-------------|----------------|------------|
| micro-label | 10–11.5px | 1.2 | +0.12~0.22em | `text-[11.5px] font-semibold tracking-[0.14em]` (영문 대문자) |
| caption | 11.5–12.5px | 1.4 | — | `text-[11.5px] text-charcoal-3` |
| ui | 13–13.5px | 1.4 | — | `text-[13px]` / `text-[13.5px] font-semibold` |
| body-sm | 15px | 1.5 | — | `text-[15px]` (폼 인풋 기본 — 히어로 검색만 18px) |
| body | 16–18px | 1.5–1.6 | -0.005em | `text-lg leading-[1.6] text-charcoal-2` (히어로 서브) |
| card-title | 17–30px | 1.25 | tightest | `type-card-title` (h3 기본 Bold 를 SemiBold 로 되돌리는 역할 클래스) |
| heading | 20–36px | 1.1 | tightest | `text-[20px] md:text-[36px]` (섹션 h2, 자동 Bold) |
| display | 34–78px | 1.28 | tightest | `type-display text-[34px] … xl:text-[78px]` (히어로 전용, ExtraBold — 행간 1.28 은 `.type-display` 가 갖는다. `.duing h1` 의 1.1 이 유틸리티 `leading-*` 를 이기므로 클래스에 얹어도 무효) |

## Tokens — Spacing & Shapes

**Base unit:** 4px (Tailwind 기본) — 단, 수직 리듬은 기계적 등간격 대신 **수공예적 비대칭** (`mb-[22px]`, `pt-24 pb-10`, `pb-6 pt-20` 처럼 임의값 혼용)

**Density:** comfortable

### Border Radius (기본 스케일 오버라이드 — 이 네 값이 전체 형태 어휘)

| Element | Value | 클래스 |
|---------|-------|--------|
| buttons, 썸네일, 드롭다운 아바타 | 14px | `rounded-md` |
| cards·배너 뷰포트 | 20px | `rounded-lg` |
| CTA 패널 | 28px | `rounded-xl` |
| small (btn-sm) | 8px | `rounded-sm` |
| pills·배지·도트·원형 버튼 | 9999px | `rounded-full` |
| 카테고리 타일·히어로 검색 캡슐 (예외) | 18px | `rounded-[18px]` |

### Shadows (전부 잉크 틴트 — 1~3 은 ink `rgb(31 74 54)`, 4 는 ink-deep `rgb(20 48 37)` — 뉴트럴 그레이 섀도 금지, 임의 `shadow-[...]` 금지)

| Name | Value | Token |
|------|-------|-------|
| shadow-1 | `0 1px 2px rgb(31 74 54 / 0.04), 0 2px 8px rgb(31 74 54 / 0.04)` | `shadow-1` / `--shadow-1` |
| shadow-2 | `0 2px 6px rgb(31 74 54 / 0.05), 0 12px 32px rgb(31 74 54 / 0.08)` | `shadow-2` / `--shadow-2` |
| shadow-3 | `0 6px 20px rgb(31 74 54 / 0.08), 0 24px 60px rgb(31 74 54 / 0.12)` | `shadow-3` / `--shadow-3` |
| shadow-4 | `0 12px 32px rgb(20 48 37 / 0.14), 0 36px 90px rgb(20 48 37 / 0.22)` | `shadow-4` — 카드(3)보다 한 단계 높은 화면 가장자리에서 떨어져 뜬 패널용(운영진 콘솔 사이드바·동아리 전환 메뉴·알림 패널). 가장자리에 붙는 드로어·시트는 `shadow-3`. CSS 변수는 없다 |

### Layout

- **Page max-width:** 1280px (`max-w-layout mx-auto`) + 섹션 좌우 패딩 `px-10` — 네비·히어로·섹션·푸터 전부 동일한 컨테이너 공식
- **Section gap:** 비대칭 (예: `pt-24 pb-10`, `py-16`, `pt-20 pb-6`) — 리듬 조절용으로 섹션마다 다르게
- **Card padding:** 16px (`p-4`), CTA 패널은 `px-14 py-11`
- **Card grid:** `grid gap-5 md:grid-cols-2 lg:grid-cols-4` — md 는 2×2, lg 부터 4열. 관심도 카드는 래퍼 `lg:[container-type:inline-size]` + 카드 루트 `text-[16px] lg:text-[5.614cqw]`(1280 카드 폭 285 기준)로 안쪽 치수를 전부 em 으로 두어 폭에 비례해 통째로 줄어든다(1024 에서 0.78 배). 카드에 최소 높이는 두지 않는다 — 높이는 내용이 정하고 같은 줄은 격자가 맞춘다(md 2×2 는 `auto-rows-fr` 로 두 줄도 같게). 히어로는 비대칭 2컬럼 `md:grid-cols-[1.15fr_1fr] gap-16`

## Components

### Primary Button (`.btn .btn-primary`)
**Role:** 핵심 전환 액션 — 검색, 등록 신청, 배너 CTA.

`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md font-semibold text-sm cursor-pointer transition` + `letter-spacing: -0.01em`. Ink(#1F4A36) 배경, Paper 텍스트, hover 는 `bg-ink-deep` 색상 전환만 — translate/scale/섀도 변화 없음. 주요 CTA 는 텍스트 뒤 `<ArrowRight />` 동반. 변형: `.btn-big`(px-7 py-4 text-base rounded-lg), `.btn-sm`(px-3.5 py-2 text-[13px] rounded-sm), 알약형은 `rounded-full` 오버라이드 (네비 회원가입 CTA는 `.btn` 을 쓰지 않는 자체 알약: 모바일 `h-[26px] w-[70px] text-[14px]`(시안 24·66·13 에서 한 단계 키움), md 부터 `h-[34px] px-5 text-[16px]`, `font-medium bg-ink-deep text-sage-mist` — 시안 컴포넌트 210:2824(×0.815)·426:4094(1:1). 짝인 로그인은 같은 기하의 면 없는 텍스트 링크).

### Secondary / Ghost Button (`.btn-secondary` / `.btn-ghost`)
**Role:** 보조 액션, 텍스트성 컨트롤.

Secondary: `bg-paper text-ink border border-line hover:border-sage` — 보더가 sage 로 물드는 것이 유일한 hover. Ghost: `bg-transparent text-charcoal-2 hover:bg-graysoft hover:text-charcoal`. 원형 아이콘 버튼(캐러셀 prev/next): `btn grid h-9 w-9 place-items-center rounded-full p-0` 에 prev 는 `bg-paper text-ink-deep ring-1 ring-ink/15 shadow-1`, next 는 `bg-ink-deep text-cream shadow-1` — 한 쌍에서 진행 방향을 색으로 구분한다. 끝이 있는 줄(홈 카테고리)에서는 끝에 닿은 쪽을 `aria-disabled` + `opacity-40` 으로 끈다 — `disabled` 로 끄면 키보드 포커스가 사라진다.

### Search Capsule (캡슐 인 패널)
**Role:** 히어로 검색 — 인풋과 버튼을 한 장의 흰 패널에 담는다.

`flex max-w-[490px] items-center gap-3 rounded-[18px] bg-paper py-[7px] pl-5 pr-4` — 시안 PC 프레임(602×78, 모서리 22, 우측 인셋이 위아래보다 넓다)을 콘텐츠 폭 기준 ×0.815 로 옮긴 값. **섀도 없이 흰 면만으로 크림 위에서 분리되고**, 포커스는 `focus-within:ring-2 ring-ink/40` 이 맡는다. 왼쪽 돋보기 없이 플레이스홀더(`찾으시는 동아리를 검색해주세요.`, 18px)만 두고, 버튼은 `h-[50px] rounded-[18px] bg-ink-deep text-cream` 에 `검색 + 돋보기(24px)`. 모바일 바(HomeMobileSearchBar)와 같은 구성이라 두 폭에서 같은 검색으로 읽힌다.

### Pill / Badge (`.pill` 계열)
**Role:** 카테고리 라벨, 상태 배지.

`.pill` = `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-sage-mist text-ink whitespace-nowrap`. 변형: `.pill-solid`(bg-ink text-paper), `.pill-outline`(border-line, text-charcoal-2), 파스텔 페어 `.pill-warm`(#fbefd7/#8e6620) `.pill-coral`(#fce2d9/#9a3f23) `.pill-berry`(#f6dce3/#7e2a45) `.pill-sky`(#dde8f1/#2f557a). 상태 배지에는 라이브 도트 `h-1.5 w-1.5 rounded-full bg-sage` 를 곁들인다. 표기는 `모집중`(붙여쓰기) 통일.

**상태 배지 규약(콘솔 — 운영진·총동연).** 표·카드 안의 상태 배지와 안내 띠는 `.pill-*` 파스텔 페어나 hex 를 직접 적지 않고 토큰 조합으로 쓴다.

| 뜻 | 클래스 |
| --- | --- |
| 중립(종료·해당 없음) | `bg-paper text-charcoal-2 ring-1 ring-inset ring-line` |
| 긍정(납부·완료·면접) | `bg-sage/10 text-sage-deep` |
| 대기·주의 | `bg-warm/10 text-warm-deep` |
| 경고(미납·충돌) | `bg-coral/10 text-coral-deep` (+ 상자 테두리 `border-coral/50`) |
| 정보(행사 등) | `bg-sky/10 text-sky-deep` |
| 긴급 — 흰 글자 솔리드 | `bg-danger text-paper` |

- 배경 농도: 기본은 `/10`. sage·warm 은 `/20` 까지 쓸 수 있고(`warm-deep` 은 `/20` 최악 4.52 라 값을 밝히지 않는다), coral·sky 는 `/10` 까지 — `/20` 은 크림 위에서 4.5:1 에 못 미친다. `coral/15` 는 흰 바탕에서만 쓴다.
- 바탕이 옅어 경고가 묻히는 상자는 테두리로 보강한다 — 경고 `border-coral/50`, 주의 `border-warm/60`. 테두리는 글자를 얹지 않아 `/10` 상한과 무관하다.
- `*-deep` 은 흰·크림·크림2 바탕의 `/10` 합성 위에서 WCAG AA 를 넘도록 고른 값이다. 기본 색(`text-sage`·`text-coral` …)을 글자로 쓰지 않는다.
- 위험·종료 동작(버튼·링크)은 배지가 아니라 `text-danger hover:bg-danger/5`(+ `border-danger/30`).
- 입력칸의 기본 테두리는 `border-field`, 포커스는 `focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15`. 테두리 색만 바꾸는 포커스는 field 와 ink 의 차이가 작아 링을 함께 쓴다. 밝은 바탕에서 `ring-sage` 는 대비가 모자라 쓰지 않는다(진한 콘솔 사이드바 안에서만 쓴다).
- 네이티브 체크박스는 `accent-ink` + `focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink` — `@tailwindcss/forms` 가 없어 `border-*`·`text-*`·`focus:ring-*` 는 아무것도 그리지 않는다.

### Default Card (`.card` 확장형)
**Role:** 동아리·콘텐츠 카드의 표준형.

`group relative flex flex-col gap-3 overflow-hidden rounded-lg bg-paper p-4 transition hover:shadow-2 forced-colors:border` — 크림 위 흰 카드는 테두리 없이 흰 면으로만 가르고, 고대비(forced-colors)에서만 테두리를 그린다. 흰 면(카드·모달·시트) 위에 또 놓이는 상자는 면이 같아 `border border-line` 을 둔다. 입력칸(`border-field`)·테두리형 버튼·상태 테두리(`border-coral/50` 등, 선택·활성 `border-ink`)·점선 상자는 바탕과 무관하게 테두리를 유지한다. 상태가 있을 때만 테두리로 강조하는 카드는 평소 `border border-transparent`(두께는 그대로, 고대비에서는 시스템 색으로 그려진다)로 두고 상태일 때 색만 바꾼다. 세이지 틴트처럼 크림과 대비가 작은 색 면 카드는 `border-line` 을 유지한다. hover 는 섀도만, transform 없음. 썸네일은 `grid h-[156px] place-items-center rounded-md` + 카테고리색 틴트 그라디언트. 카드 푸터는 구분선 없이 `pt-3` 여백으로만 띄운다. 로고 없으면 카테고리색 이니셜 글자(`text-[44px] font-bold`)로 대체.

### Lift Card (카테고리 타일)
**Role:** 더 적극적인 인터랙션이 필요한 탐색 타일 — 페이지당 한 종류만.

`rounded-[18px]` + 카드별 `--accent` CSS 변수 주입. `transition-[transform,box-shadow,border-color] duration-[250ms] ease-[cubic-bezier(.2,.7,.2,1)] hover:-translate-y-1 hover:border-[color:var(--accent)]`. 내부 이미지 `group-hover:scale-105`(600ms), 원형 화살표 버튼 `group-hover:-rotate-45` + 액센트색 채움.

### CTA Panel
**Role:** 섹션 전체가 한 장의 패널인 마무리 CTA.
홈의 운영자 등록 CTA(LeaderCta)는 홈 개편에서 걷어냈고, 지금은 `/introduce` 의 마무리 CTA 가 유일한 사용처다.

보더·섀도 없이 `rounded-xl bg-sage-mist px-7 py-14 md:px-14 md:py-20` — 색 면이 분리를 담당한다. SparkleFull 2개(44px/opacity-60 + 26px/opacity-40)를 절대배치 장식으로.

### Dark Card / Toast
**Role:** 알림 흉내 데코, 반전 강조 블록.

`rounded-md bg-ink p-3 text-white shadow-3` + 아이콘 칩 `grid h-11 w-11 place-items-center rounded-md bg-white/15`. 보조 텍스트는 `opacity-75`.

### Section Heading Block
**Role:** 모든 콘텐츠 섹션의 도입부.

`mb-9 flex items-end justify-between` — 좌측: 큰 h2 단독(아이브로우는 새 화면에 두지 않는다 — 표기 규칙 참조. 남은 화면은 손볼 때 걷어낸다). 우측: 아이콘 전용 `전체 보기` 링크 — 면 없이 캐럿만(`-mr-2.5 grid h-11 w-11 rounded-full text-ink-deep hover:bg-sage-tint` + lucide `ChevronRight` 24px), 접근명은 `aria-label` 로. 44px 박스라 글리프 우측이 카드 열 끝선에 오도록 박스 여백만큼 당긴다.

### Nav Bar (HomeNav)
**Role:** 사이트 전역 상단 바.

`relative z-50 bg-cream/90 backdrop-blur` — 반투명 크림 + 블러. 하단 구분선 없음 — 본문과는 여백으로 나뉜다. 상단바 요소 크기는 어느 폭에서도 본문과 같은 축척(×0.815)을 지킨다 — 2xl 에서 상단바만 1:1 로 키우면 본문 대비 커 보인다(#1099 되돌림). xl 부터 위 여백만 28(`xl:pt-7`, 헤더 총 79 = 시안 115 × 뷰포트 캡 1280/1920)로 시안의 상단 여백 비율을 따른다. 내부 `max-w-layout mx-auto flex items-center gap-8 px-4 sm:px-6 md:px-10 py-3 lg:gap-12 xl:pt-7`(HomeNav·ExploreNav 가 `navLinkStyles.ts` 상수를 공유한다 — 값이 갈리면 페이지를 옮길 때 메뉴가 튄다). 링크 `text-[14px] font-semibold tracking-tightest lg:text-[16px]`, 항목 간격 `gap-6 lg:gap-10 xl:gap-14` — 시안 24px·88px(캔버스 1920·콘텐츠 1472 → 우리 1200 기준 ×0.815 ≈ 20px·72px)에서 요청으로 한 단계 낮춘 값. 비활성 `text-charcoal-3 hover:text-charcoal`, 활성 `text-ink-deep` + 언더라인 바 `absolute -bottom-1 h-[2px] rounded-full bg-ink`. 우측은 비로그인 로그인(면 없는 텍스트) + 회원가입(딥그린 알약, 위 Primary Button 참조), 로그인 시 Phosphor Bell(글리프 모바일 19·PC 24, 보이는 원 40px — 좁은 폭 링크는 가상 요소로 누르는 영역만 44px, `text-ink-deep`) + 흰 알약 "이름님"(`bg-paper font-semibold text-ink-deep`, 모바일 `h-[26px] min-w-[70px] text-[14px]`·PC `h-[34px] px-5 text-[16px]`, 아바타 없음 — 이름은 /users/me). 드롭다운: 공용 `components/ui/dropdown-menu` 위에 `min-w-[160px] max-w-[240px] p-0`(`components/UserMenu.tsx`), 항목 hover `bg-sage-tint`.

### Carousel Controls
**Role:** 배너 캐러셀 위치 표시·이동.

위치 표시는 도트가 아니라 `1 / N` 알약 버튼 하나 — `btn rounded-full bg-black/60 px-3.5 py-1.5 text-[13px] font-semibold tabular-nums text-white`(흰 이미지 위 대비 때문에 ink 틴트가 아니라 black). 좁은 폭은 우측 하단, `sm` 부터 우측 상단이며 **누르면 다음 슬라이드로 간다** — 모바일엔 화살표가 없어 스와이프 외 유일한 비제스처 이동 수단이다. 이전·다음 원형 버튼은 `md` 이상에서만 우측 하단(위 Secondary 의 원형 아이콘 버튼), 자동재생 토글(`btn btn-ghost btn-sm`)은 배너 밖 아래, **`sm` 부터만 노출**(모바일은 시선 분산을 줄이려 감춘다 — 자동재생 자체는 유지되므로 그 폭에서 멈출 수단은 OS '동작 줄이기' 뿐이라는 접근성 부채를 안고 가는 결정). 감추면 그 행이 차지하던 44px(행 32 + `mt-3` 12)가 함께 빠져 **모바일 배너 카드 → 다음 섹션 간격이 72→28px**(다음 섹션의 `mt-7`)이 된다 — 390px 실측, 의도된 결과다. 슬라이드가 1장이면 셋 다 숨긴다. 컨트롤이 슬라이드 CTA 를 가리지 않도록 자리를 비우는 쪽은 슬라이드다(같은 `sm` 경계에서 전환).

### Sparkle (장식 모티프)
**Role:** 브랜드 장식 — 헤딩 옆 스티커, 카드 모서리.

`@/components/duing/Sparkle` 의 `Sparkle`(4선) / `SparkleFull`(8선 별). 기본색 sage(#9DB6A0), stroke 2.2 round cap. 크기·투명도 차등 배치(48px/0.6 + 28px/0.4)로 깊이감. 면적이 아닌 점으로 — 페이지당 2~4개.

### Collage Card Stack
**Role:** 히어로 우측의 스크랩북 콜라주.

`relative h-[540px]` 캔버스에 카드 4장을 전부 absolute 절대배치 + 인라인 `style={{ transform: 'rotate(±3~7deg)' }}` — **각 카드가 다른 각도**. Tailwind `rotate-*` 대신 인라인 스타일이 컨벤션.

### Dictionary Annotation (사전식 주석)
**Role:** 워드플레이를 시각화하는 시그니처 장치.

단어 아래 `text-[11px] font-semibold tracking-[0.16em] text-charcoal-3` 라벨 + 눈금선 `h-px w-3.5 bg-charcoal-3 opacity-50`. 형광펜 밑줄 변형: `<em className="border-b-2 border-sage pb-px font-bold not-italic text-ink-deep">`.

### Suggested Keyword Chip
**Role:** 검색 아래 추천 키워드.

`rounded-full border border-dashed border-line px-3 py-[5px] text-[13px] font-medium text-charcoal-2 hover:border-ink hover:text-ink` — 점선 보더가 "수기 메모" 느낌의 핵심.

## Motion

### 타이밍 사전

| 용도 | Duration / Easing |
|------|-------------------|
| 슬라이드 전환 (`animate-slide-in/out-*` 4종) | `400ms cubic-bezier(0.32, 0, 0.2, 1)` |
| 카드 리프트·버튼 회전 | `250ms cubic-bezier(.2,.7,.2,1)` |
| 이미지 줌 | `600ms cubic-bezier(.2,.7,.2,1)` |
| 팝인 (`animate-pop-in`, 오버슈트) | `.6s cubic-bezier(.2,.9,.3,1.4)` + delay `.8s` |
| 앰비언트 플로트 (`animate-float-a/b`) | `6~6.5s ease-in-out infinite` (b 는 delay `1.2s`) |
| 스크롤 리빌 (`.feature-*` + `.feature-visible`) | `1s cubic-bezier(.2,.7,.2,1)`, 비주얼 delay 180ms |

### 원칙

- 기본은 **색상 전환만**. transform hover 는 Lift Card·원형 버튼 등 의도된 곳에만
- 무한 마퀴 금지 — 티커도 정적 한 줄 + `overflow-hidden` 클리핑으로 연출
- 전환 애니메이션은 `key` 에 상태를 넣어 재마운트로 리트리거. 방향별 클래스는 문자열 조립이 아니라 리터럴 분기로 써서 Tailwind 가 추출하게 한다 — `safelist` 는 없다
- 캐러셀 자동재생 5초, 일시정지 토글은 `sm` 이상에서 제공(모바일은 감춤 — 자동재생은 유지)

## Copywriting

### 어체 3층 규칙

| 층 | 어체 | 예시 |
|----|------|------|
| 헤드라인·서브 | 해요체 또는 명사형 종결 | `관심사로 시작해요`, `지금 가장 활발한 곳`, `모집 중이에요` |
| CTA | 명사형 2~8자 (`~보기`/`~신청`/`~받기`) | `검색`, `전체 보기`, `동아리 등록 신청`, `혜택 받기` |
| 시스템·안내 | 합쇼체 | `승인됩니다`, `~해주세요`, `배너 이미지가 없습니다` |

합쇼체를 마케팅 카피에, 권유형(`~하세요`)을 CTA 에 쓰지 않는다.

### 표기 규칙

- 나열은 가운뎃점 `·`, 부연은 줄표 `—`, 기한은 `~ M.D` — 쉼표 나열·괄호 부연 대신 이 세 기호로 통일
- 숫자는 단위와 결합: `{n}곳`, `{n}개 동아리`, `모집 20명`, `· 10기`
- 아이브로우(`영문 대문자 키워드 · 한국어 설명`)는 새 화면에 쓰지 않는다 — 바로 아래 한글 제목이 같은 말을 해서 정보가 늘지 않는다. 남아 있는 것은 그 화면을 손볼 때 제목 하나로 합친다
- 느낌표는 알림성 마이크로카피 한정 페이지당 최대 1회, 이모지는 카피 문장 안에 넣지 않는다
- 이모지를 UI 아이콘으로 쓰지 않는다(빈 상태·오류·메뉴·표 머리 등) — 새 화면부터 지키고, 남은 것은 그 화면을 손볼 때 걷어낸다 — 아이콘이 필요하면 `lucide-react`, 뜻이 글자로 충분하면 아이콘 없이 쓴다. 카테고리 그림은 토스페이스 원본 SVG 를 쓴다. 썸네일·배너 워터마크 같은 그래픽 레이어(Imagery 절)는 이 규칙의 대상이 아니다
- 헤드라인은 3~8어절, 줄바꿈으로 호흡을 끊는다. playful 함은 `두잉/ing` 워드플레이로만

### Empty State

- **섹션 레벨:** 데이터 없으면 섹션 자체를 렌더하지 않는다 (`return null`) — 빈 안내 박스 노출 금지
- **필드 레벨:** 건조한 명사형/합쇼체 짧은 문구 (`소개 준비중`, `이미지 없음`), `text-charcoal-3` + `bg-graysoft`. 사과·느낌표 금지

## Do's and Don'ts

### Do
- 페이지 루트에 `duing` 클래스를 — 토큰·헤딩 자동 스타일이 스코프 안에서만 작동한다
- 섀도는 잉크 틴트 토큰(`shadow-1~3`, 떠 있는 패널은 `shadow-4`)만 — 뉴트럴 그레이 섀도는 카드를 팔레트에서 분리시킨다
- 카드 20px(`rounded-lg`) / 버튼 14px(`rounded-md`) / 인터랙티브 알약 9999px(`rounded-full`) — 이 형태 어휘 안에서만
- 텍스트 위계는 charcoal 3단 + ink 강조로, hover 는 한 단계 진해지는 색 전환으로 (`hover:text-ink`, `hover:border-sage`)
- sage 는 장식(Sparkle·밑줄·도트·틴트 배경)에만, 액센트 4색은 pill 페어로만
- 섹션 배경 리듬을 유지 — 크림 베이스에 다크그린 띠(`bg-ink-deep`)는 페이지당 1회, 마무리는 세이지 패널
- 기존 컴포넌트 클래스(`.btn` `.pill` `.card`)와 `@/components/duing/*`(Icon, Sparkle)를 재사용

### Don't
- 섹션과 섹션 사이에 가로 구분선을 긋지 않는다 — 헤더↔본문, 히어로↔콘텐츠, 필터↔목록, 카드 안 블록 사이는 전부 여백이 가른다. 가로선은 표의 행, 목록의 행, 모달·시트·고정 바의 chrome, 컴포넌트 외곽선, 활성·강조 표시(탭 언더라인·형광펜 밑줄)에만 쓴다
- **고정 바의 chrome 판정 기준:** 콘텐츠가 그 바 *뒤로 겹쳐 지나가면* 가를 여백 자체가 없으므로 헤어라인을 둔다 — 하단 탭바의 `border-t`, 반투명 상단 sticky 바의 `border-b` 가 여기 해당한다. 같은 컴포넌트라도 `md:static` 처럼 겹침이 사라지는 구간에서는 선을 두지 않는다(`max-md:border-b` 로 분기). 배경이 불투명해 콘텐츠가 비치지 않는 바는 선 없이 배경 대비만으로 충분하다
- `border-2 border-black`, 하드 드롭섀도, 임의 `shadow-[...]` — 네오브루탈 문법 금지. 테두리를 그을 때는 항상 1px `border-line`(입력칸은 `border-field`) — 크림 위 흰 카드에는 긋지 않는다
- sage 를 텍스트 컬러로 쓰지 않는다 — 장식 전용이다
- 버튼에 transform hover·그림자 변화를 주지 않는다 — 버튼 hover 는 색상 전환만
- 무한 마퀴·과도한 스프링 모션 금지 — 모션은 절제가 기본값
- 카피 문장 속 이모지·느낌표 남발 금지, CTA 권유형(`~하세요`) 금지
- 순수 검정(#000000)을 텍스트에 쓰지 않는다 — charcoal(#2F3433)이 본문 잉크다
- 다크모드 대응 코드를 넣지 않는다 — 라이트 고정

## Surfaces

| Level | Name | Value | Purpose |
|-------|------|-------|---------|
| 0 | Cream Canvas | `#F6F3EC` | 페이지 배경 — 모든 섹션의 베이스 |
| 1 | Paper Card | `#FFFFFF` | 카드·패널 — 크림 위에서는 보더 없이 흰 면 + 잉크 섀도(고대비에서만 `forced-colors:border`). 흰 면 위에 또 놓이면 헤어라인 보더 |
| 2 | Sage Mist Panel | `#E8EEE8` | CTA 패널, pill 배경 — 보더·섀도 없이 색 면으로 분리 |
| 3 | Cream 2 | `#EFEBE0` | 푸터 — 본문보다 한 톤 가라앉은 마감 |
| 4 | Ink Deep Band | `#143025` | 풀블리드 다크 띠(티커) — 페이지당 1회의 다크 브레이크, Paper 텍스트 |

## Elevation

- **Default card (hover):** `shadow-2` — `0 2px 6px rgb(31 74 54 / 0.05), 0 12px 32px rgb(31 74 54 / 0.08)`
- **네비 드롭다운·다크 카드:** `shadow-2` ~ `shadow-3` (히어로 검색 캡슐은 시안대로 섀도 없음)
- **Lift Card (hover):** `0 16px 32px rgba(47,58,46,.08), 0 2px 6px rgba(47,58,46,.04)` + `-translate-y-1`
- **버튼:** 섀도 없음 (패널이 대신 가진다)
- **CTA 패널·pill·푸터:** 섀도 없음 — 색 면과 보더로만
- **모달 오버레이 스크림:** `bg-ink/35` (잉크틴트 35% = `rgb(31 74 54 / 0.35)`) — 모든 모달 공통 단일값. 뉴트럴 `bg-black/*`·`bg-slate-900/*` 금지. 모달 패널은 `bg-card`(paper) + `rounded-lg`(20px) + `shadow-3`

## Imagery

일러스트·사진보다 **타이포와 색면이 그래픽의 주인공**이다. 이모지는 카피에 못 들어가는 대신 그래픽 레이어에서 크게 활약한다 — 카드 썸네일의 단일 이모지(`🎸`, 48px, 카테고리색 틴트 그라디언트 위), 배너의 초대형 워터마크(`text-[220px] opacity-[0.18]` + rotate, 우상단 오버플로). 카테고리 타일은 실사 사진이 아니라 토스페이스 픽토그램(원본 SVG, `/public/tossface`)을 쓴다. 사용자 업로드 배너는 `<img>` + `onError` 폴백. 아이콘은 `@/components/duing/Icon` 의 thin-stroke 라인 아이콘과 인라인 SVG(햇살 모양 `spin 6s linear infinite` 회전 등), 캐럿·상태 아이콘처럼 그 셋에 없는 것은 `lucide-react`(같은 2px 라인 계열). 텍스트 자체를 그래픽으로 쓰는 패턴 — 와이드 트래킹 인덱스 칩(`01`), `{ }` 글리프, 이니셜 폴백 — 이 두잉다움의 핵심.

## Layout

1280px(`max-w-layout`) 중앙 컨테이너 + `px-10`, 풀블리드 크림 캔버스. 히어로는 비대칭 2컬럼(`md:grid-cols-[1.15fr_1fr]`) — 좌측 텍스트(78px 헤드라인 → 서브카피 → 검색 캡슐), 우측 브랜드 일러스트 + 겹쳐 뜨는 활동 토스트. 배경에 도트 그리드(`bg-grid opacity-50`) + 우상단 sage 블러 원. 이후 섹션 리듬: 전체 폭 배너 1장(시안 비율 — 모바일 `aspect-[361/124]` ≈ 2.9:1·`rounded-[10px]`, md 부터 `aspect-[1472/342]` ≈ 4.3:1·`rounded-lg`) → **다크그린 풀블리드 띠**(유일한 다크 브레이크) → 크림 + 흰 카드 그리드(관심도) → 가로 스크롤 카드(카테고리) → `bg-cream-2` 푸터. 섹션 수직 패딩은 비대칭으로 수공예적으로. 네비는 `bg-cream/90 backdrop-blur` 반투명 상단 바. 장식(Sparkle·회전·블러 원)은 히어로와 CTA 에 집중시키고 푸터·정보 영역은 조용하게 — 대비가 리듬을 만든다.

## Agent Prompt Guide

**Quick Color Reference**
- text: `#2F3433` (charcoal) — 헤딩은 `#143025` (ink-deep) 자동
- background: `#F6F3EC` (cream)
- surface/card: `#FFFFFF` (paper)
- border: `#E5E2DA` (line)
- accent/장식: `#9DB6A0` (sage)
- primary action: `#1F4A36` (ink filled)

**Example Component Prompts**

1. **섹션 도입부**: `mb-9 flex items-end justify-between`. 좌측에 h2 `지원 현황`(자동으로 ink-deep bold) 단독. 우측에 아이콘 전용 `전체 보기` 링크(lucide `ChevronRight` 24px, 접근명은 `aria-label`).
2. **표준 카드**: `rounded-lg bg-paper p-4 transition hover:shadow-2 forced-colors:border`(크림 위 — 흰 면 위에 놓이면 `border border-line` 추가). 상단 썸네일 `grid h-[156px] place-items-center rounded-md` + `linear-gradient(135deg, #1F4A3622, #1F4A3611)`. 제목 h3 17px, 설명 `text-[12.5px] text-charcoal-3`, 푸터 `pt-3` 양끝 정렬(구분선 없음).
3. **상태 배지**: `.pill` + `h-1.5 w-1.5 rounded-full bg-sage` 도트 + `모집중`. 강조형은 `rounded-full bg-ink px-2.5 py-1 text-[11.5px] font-bold text-paper`.
4. **CTA 패널**: `rounded-xl bg-sage-mist px-14 py-11 md:grid-cols-[1fr_auto]`, 좌측 h2 `text-4xl` + 서브 `지원자 관리 · 공지 발송 · 회비 정산까지.` 스타일 나열, 우측 `btn btn-primary btn-big` + ArrowRight. SparkleFull 48px sage 절대배치 1~2개.
5. **빈 상태**: 데이터 없으면 섹션 `return null`. 필드 레벨은 `bg-graysoft text-charcoal-3 text-[13px]` 에 `소개 준비중` 같은 명사형 한 줄 — 사과·느낌표 없이.

## Similar Brands

- **Anthropic / Claude** — 같은 크림 종이 캔버스 + 코랄(#D97757은 두잉의 coral 토큰과 사실상 동일 계열) + 세리프 없는 따뜻한 에디토리얼. 두잉은 여기에 그린 잉크와 스크랩북 장식을 더한 캠퍼스 버전
- **Notion** — 종이 질감 미니멀, 단색 잉크가 구조 전체를 담당하는 위계, 이모지를 그래픽 요소로 승격시키는 어법
- **Pitch / SayBriefly 계열** — 크림 캔버스에 스티커·콜라주 감성 카드를 흩뿌리는 무드보드 리듬. 두잉은 파스텔 대신 rotate 와 점선으로 손맛을 낸다
- **Substack** — 텍스트 우선 에디토리얼 레이아웃과 절제된 단일 액센트 운용

## Quick Start

토큰은 **이미 구현되어 있다** — 새 코드는 아래를 그대로 사용하고, 새 토큰 추가 시 `tailwind.config.ts` 와 `globals.css` `.duing` 스코프 양쪽에 등록한다.

### CSS Custom Properties (`globals.css` `.duing` 스코프 — inline style 용)

```css
.duing {
  --paper:      #FFFFFF;
  --cream:      #F6F3EC;
  --cream-2:    #EFEBE0;
  --ink:        #1F4A36;
  --ink-deep:   #143025;
  --ink-soft:   #2E6149;
  --sage:       #9DB6A0;
  --sage-soft:  #C9D8CC;
  --sage-mist:  #E8EEE8;
  --sage-tint:  #F1F5F1;
  --charcoal:   #2F3433;
  --charcoal-2: #4A504F;
  --charcoal-3: #5C645F;
  --gray-line:  #E5E2DA;
  --gray-soft:  #F0EDE5;
  --warm:       #E8B968;
  --coral:      #D97757;
  --berry:      #B65672;
  --field:      #828884;
  --sky:        #6A95B8;
  --sky-deep:   #406786;
  --sage-deep:  #4D6850;
  --coral-deep: #A54525;
  --danger:     #B04A28;
  --neutral-mid: #8A8F98;
  --font-body:    Pretendard, system-ui, sans-serif;
  --shadow-1: 0 1px 2px rgba(31,74,54,.04), 0 2px 8px rgba(31,74,54,.04);
  --shadow-2: 0 2px 6px rgba(31,74,54,.05), 0 12px 32px rgba(31,74,54,.08);
  --shadow-3: 0 6px 20px rgba(31,74,54,.08), 0 24px 60px rgba(31,74,54,.12);
}
```

### Tailwind (v3 — `tailwind.config.ts` `theme.extend` 요약)

```ts
colors: {
  ink: { DEFAULT: '#1F4A36', deep: '#143025', soft: '#2E6149' },
  sage: { DEFAULT: '#9DB6A0', deep: '#4D6850', soft: '#C9D8CC', mist: '#E8EEE8', tint: '#F1F5F1' },
  charcoal: { DEFAULT: '#2F3433', 2: '#4A504F', 3: '#5C645F' },
  line: '#E5E2DA', graysoft: '#F0EDE5',
  cream: { DEFAULT: '#F6F3EC', 2: '#EFEBE0' }, paper: { DEFAULT: '#FFFFFF', warm: '#FBFAF6' },
  console: { DEFAULT: '#34463E', deep: '#2A382F' }, danger: { DEFAULT: '#B04A28', hover: '#9A3F23' },
  warm: { DEFAULT: '#E8B968', deep: '#865D14' }, coral: { DEFAULT: '#D97757', deep: '#A54525' }, berry: '#B65672',
  sky: { DEFAULT: '#6A95B8', deep: '#406786' },
},
fontFamily: {
  body: ['Pretendard', 'system-ui', 'sans-serif'],
},
borderRadius: { sm: '8px', md: '14px', lg: '20px', xl: '28px' },
boxShadow: {
  1: '0 1px 2px rgb(31 74 54 / 0.04), 0 2px 8px rgb(31 74 54 / 0.04)',
  2: '0 2px 6px rgb(31 74 54 / 0.05), 0 12px 32px rgb(31 74 54 / 0.08)',
  3: '0 6px 20px rgb(31 74 54 / 0.08), 0 24px 60px rgb(31 74 54 / 0.12)',
  4: '0 12px 32px rgb(20 48 37 / 0.14), 0 36px 90px rgb(20 48 37 / 0.22)',
},
maxWidth: { layout: '1280px' },
letterSpacing: { tightx: '-0.02em', body: '-0.005em', wide04: '0.04em', wide06: '0.06em', wide08: '0.08em', wide16: '0.16em' },
```

컴포넌트 클래스(`.btn` 계열, `.pill` 계열, `.card`, `.bg-grid`, `.brand-mark`)와 애니메이션 키프레임 전체는 `globals.css` `@layer components` 참조.

## shadcn/ui (동작 컴포넌트 한정)

shadcn(Radix) 프리미티브는 **동작·접근성이 중요한 컴포넌트**(모달·드롭다운·셀렉트·콤보박스·탭·체크박스·팝오버 등)에만 사용한다. 시각 정체성은 **항상 두잉 토큰이 우선**이며, shadcn 기본값(stone·new-york·단일 8px radius·뉴트럴 섀도)을 그대로 쓰지 않는다.

- **토큰:** `globals.css` `:root` 의 shadcn 시맨틱 변수(`--background`/`--foreground`/`--primary`/`--secondary`/`--muted`/`--accent`/`--destructive`/`--border`/`--input`/`--ring`)는 전부 두잉 팔레트(cream·charcoal·ink·sage-mist·graysoft·sage-tint·coral·line)에 매핑돼 있다. 충돌 시 두잉 토큰이 SoT.
- **radius / shadow:** shadcn `--radius`는 단일값이라 두잉 4값 어휘(8/14/20/28)를 표현하지 못한다. 기본을 14px(버튼 `rounded-md`)로 두되, 컴포넌트마다 `rounded-md/lg/xl` 와 잉크틴트 `shadow-2/3` 로 **사람이 수동 보정**한다 — 자동화하지 않는다.
- **금지:** 버튼·뱃지·카드는 기존 `.btn` / `.pill` / `.card` 를 쓰고 shadcn 으로 만들지 않는다. 라이트 고정 — 다크모드 코드·`darkMode` 설정을 넣지 않는다.
- **셋업:** `apps/web/components.json`(style new-york, baseColor stone — grays 는 위 토큰 매핑으로 무력화), `cn` = `@/app/_lib/cn`, ui = `@/components/ui`. 지금 있는 것은 `components/ui/` 의 `dialog`·`sheet`·`popover`·`dropdown-menu`·`tabs` 다섯이다.

**후속 컴포넌트 PR 체크리스트** — `shadcn add` 로 생성된 파일은 그대로 머지하지 않는다:
- `dark:` 접두사 클래스(`dark:bg-stone-950` 등)를 전부 제거한다 — 라이트 고정이라 동작은 안 하지만 stone 잔류 경로를 남기지 않는다.
- `calc(var(--radius) - 2px)` 같은 파생 radius(12px·10px 등 두잉 4값 어휘 밖)를 `rounded-sm/md/lg/xl` 토큰으로 치환한다.
- 뉴트럴 섀도(`shadow-md` 등)를 잉크틴트 `shadow-2/3` 로 바꾼다.
- 포탈 컴포넌트(Dialog·Popover·Dropdown)는 `document.body` 직하(= `.duing` 스코프 밖, body 는 흰색)에 렌더된다. 콘텐츠는 자체 `bg-card`/`bg-popover` 토큰을 쓰되, 인라인 `var(--ink)` 등 스코프 토큰이 필요하면 포탈 콘텐츠 래퍼에 `duing` 클래스를 부여한다.
- 버튼·뱃지·카드는 shadcn 으로 만들지 않고 기존 `.btn`/`.pill`/`.card` 를 쓴다.

## Mobile

> 데스크탑 기준 토큰/규칙을 **모바일로 확장**한 규칙(새 디자인 시스템 아님). 현 코드는 데스크탑 퍼스트(`md:`=768px 단일 분기)이므로, 신규/수정 레이아웃은 **기본(unprefixed)=모바일, `md:`=데스크탑** 을 기본값으로 작성한다. 화면별 진단·로드맵은 `DESIGN-MOBILE.md` 참조.

### Breakpoints
- 정식 지원 폭: **320 / 360 / 390 / 430**(모바일) · **768**(태블릿→데스크탑 전환).
- **기본 클래스 = 모바일**, **`md:`(768) = 데스크탑** 이 1차 분기. `sm:`(640)은 큰 폰/소형 태블릿 미세조정 보조용.
- 모바일 우선으로 기본을 작성하고 데스크탑 강화는 `md:`. 기본값은 "기본=세로 스택/단일 컬럼, `md:`=다컬럼".
- 컨테이너 `max-w-layout`(1280)은 유지하되 좌우 패딩을 **`px-4 sm:px-6 md:px-10`** 으로 단계화(현 `px-10` 고정 대체).

### Touch Target
- 최소 인터랙티브 크기 **44×44pt(iOS HIG) / 48dp(Material)**. 모바일 단독 탭 대상은 **`min-h-11 min-w-11`** 보장.
- `.btn`(`px-5 py-3`)≈44px 충족 / `.btn-sm`·`.pill`·행내 `px-2 py-1` 아이콘 버튼은 미달 → 모바일에서 히트 영역 확대(투명 패딩 또는 `before:absolute before:-inset-*`).
- 보이는 모양은 그대로 두고 누르는 범위만 넓힐 때는 **`.tap-44`**(`globals.css` — `md` 미만에서만 `position: relative` 와 투명한 `::before` 로 44px 까지 채운다)를 붙인다. 입력칸, 이미 `before:` 를 쓰는 요소, 안에 버튼·링크나 `absolute` 자식이 든 요소에는 붙이지 않는다. 옆 버튼과 가까우면 `max-md:before:right-0` 처럼 그쪽만 줄이고(`max-md:` 필수, 값은 테두리 안쪽 기준), 옆으로 미는 줄에서는 넓힌 만큼 줄에 위아래 여백을 준다.

### Safe Area
- `app/layout.tsx` viewport: `viewport-fit=cover`, `width=device-width, initial-scale=1`, `themeColor:'#F6F3EC'`(cream), `maximumScale` 미설정(확대 허용).
- `env(safe-area-inset-*)`: 상단 sticky 네비(`pt-[env(safe-area-inset-top)]`), 하단 고정 액션바·바텀시트(`pb-[env(safe-area-inset-bottom)]`).
- 풀하이트는 **`min-h-dvh`**(=`min-height:100dvh`, 현 `min-h-screen`=100vh는 모바일 크롬에서 잘림). 신규 영역은 `dvh` 사용. *Tailwind 가 `min-h-screen` 을 dvh 유틸보다 뒤에 emit 하므로 `min-h-screen min-h-dvh` 공존 fallback 은 무효 → `min-h-dvh` 단독으로 둔다.* 예외: **하단 탭바가 뜨는 탭 캔버스는 `min-h-lvh max-md:min-h-[calc(100lvh+60px)]`** — 콘텐츠가 한 화면이면 dvh 문서의 스크롤 여유가 탭바 스페이서 60px 뿐이라 안드로이드 크롬 주소창·chin 접힘 유지 임계에 못 미쳐, 해당 탭에서만 탭바 높이·safe-area 가 달라 보인다. 모바일은 탭바 높이(60px)를 더해 여유 120px(정상 판정 시설 화면과 같은 밴드)을 보장한다(`app/notices/layout.tsx` 참조).

### Navigation
모바일 네비는 **하이브리드** — 공개 콘텐츠 탐색은 **하단 탭바(앱형)**, 도구형 콘솔(운영/관리)은 **Sheet 드로어**, 개인영역(`/me`)은 **하단 탭바의 MY + 상단 우측 유저메뉴**. 드로어·시트는 shadcn 두잉 셋업(stone 금지 — `bg-card`·`border-line`·`shadow-3`·스크림 `bg-ink/35`, 열림은 `slide-in-*` 400ms).

**① 하단 탭바 — 공개 콘텐츠 (mobile only, `md:hidden`)**
- 탭 5개: **홈(`/`) · 동아리(`/clubs`) · 일정·시설(`/calendar`, `/facilities` 도 이 탭) · 소식(정보 메뉴 기본 경로) · MY(`/me`, `/notifications` 도 이 탭)** — 앞 4탭은 공개 라우트(인증 불요)라 게스트도 동일 동작이고, MY 의 미인증 처리는 `/me` 라우트가 맡는다. 3~5개 범위 준수(소개 등은 탭에 넣지 않음).
- 스타일(시안 491:4527): `fixed inset-x-0 bottom-0` + 흰 면 `bg-paper` + 상단 헤어라인 `border-t-[0.5px] border-[#E1E1E1]` + 위 모서리 `rounded-t-[10px]` + `pb-[env(safe-area-inset-bottom)]`. 그림자·블러·스포트라이트 없음. 탭 높이 60px(시안 93 − 홈 인디케이터 34). 아이콘은 Phosphor Regular/Fill 한 쌍 26px(홈 House·동아리 Binoculars·일정·시설 CalendarBlank·소식 Megaphone·MY User) — 시안 export 패스를 `BottomNavIcons` 에 담아 의존성 없음. 라벨 `text-[11px] leading-[1.5] tracking-tightest`, 비활성 `font-medium text-[#5A5A5A]`(Font Guide 밖의 500 이지만 시안이 Medium 이라 따름 — 가변 폰트라 실제 500), 활성 `font-semibold text-ink-deep`.
- 가시성: 5탭 루트 + 그 하위 콘텐츠에 노출. 동아리·공지 상세(`/clubs/{id}`, `/notices/{id}`)는 자체 상단 액션바를 쓰는 포커스 뷰라 숨기고, 시설 상세는 액션바가 없어 유지한다. **포커스 플로우(`/apply` 지원서·`/me/club-registration` 동아리 등록 신청서)와 인쇄용 회비 영수증에서도 숨김.** `md:` 이상은 기존 상단 HomeNav.
- 콘텐츠는 탭바 높이 + 세이프에어리어만큼 하단 패딩으로 가림 방지. **공개 공지 탭 ≠ 개인 알림 벨**(벨은 상단 우측 유지, 둘을 합치지 않는다).

**② 프로필(`/me`) — 하단 탭 MY + 상단 우측 유저메뉴**
- 하단 탭 **MY** 와 상단 우측 `UserMenu`(흰 알약 "이름님", 아바타 없음) 두 곳으로 진입한다. 비로그인 시 `UserMenu` 자리에 **로그인·회원가입**.

**③ 도구형 콘솔 — Sheet 드로어 (하단 탭바 없음)**

| 영역 | 패턴 |
|------|------|
| 운영진(`/manage/*`) | `ManageShell` 사이드바(펼침 280px / 접힘 84px) → 모바일 상단바 + **Sheet 드로어**(ClubSwitcher + ManageNav 수용) |
| 관리자(`/admin/*`) | `AdminSidebar`(`hidden md:block`, 펼침 248px / 접힘 84px) 유지 + 상단바 햄버거 → **Sheet 드로어** |

**콘솔 모바일 헤더(`md` 미만)** — 두 콘솔은 구조가 같고 색만 다르다(운영진 `console` → `console-deep` 그라디언트 + cream 글자, 총동연 `bg-paper` + ink 글자).
- **두 부분:** 늘 고정되는 **한 줄(56px)** 과 그 아래 **펼친 영역**(큰 제목·이동 탭, 아래 모서리 `rounded-b-lg`). 펼친 영역은 고정하지 않는다 — 내리면 함께 올라가고 한 줄만 남는다. 펼친 영역은 메뉴가 가리키는 화면에만 두고, 상세·작성·수정 화면은 한 줄만 쓴다.
- **한 줄:** 메뉴 → (하위 화면만) 뒤로 → 로고 30px → 이름 → 알림. 로고는 운영진 = 동아리 로고, 총동연 = 두잉 심벌. 메뉴와 알림은 어느 화면에서도 자리를 옮기거나 사라지지 않는다. 알림은 공용 `NotificationBell` 을 쓰고, 진한 바탕의 운영진 콘솔에서는 cream 색으로 둔다. 버튼은 모두 **44×44px** 이상 — 아이콘은 메뉴·뒤로 22px, 알림 19px.
- **이름:** 소속은 운영진 = 동아리 이름(불러오기 전에는 `운영진 콘솔`), 총동연 = `총동연 관리자`. 펼친 영역이 보이는 동안에는 소속만, 가려지거나 펼친 영역이 없으면 두 줄(윗줄 소속 `text-xs`, 아랫줄 화면 이름 `text-[16px] font-semibold`)이다. 화면 이름은 그 화면 h1 과 같은 글자(`가입 요청`·`신고 상세`)이고, h1 이 없거나 동아리·모집 제목 같은 대상 이름이 들어 있으면 화면 종류만 쓴다(`지원자 상세`·`모집 상세`·`통계`·`대시보드`). 모두 한 줄 말줄임.
- **큰 제목:** 화면 이름 `text-[22px]` Bold + 요약 한 줄 `text-[13px]` + 주 버튼 최대 1개. `md` 이상은 화면의 기존 머리글을 유지한다.
- **이동 탭:** 같은 메뉴 묶음의 화면을 메뉴 순서대로 둔다(높이 44px 이상, 넘치면 옆으로 밀고 지금 탭이 보이게 한다). 새 창으로 여는 메뉴는 넣지 않고, 묶음이 없는 화면(대시보드·동아리 정보)에는 탭을 두지 않는다. 건수는 이미 불러온 값이 있는 총동연에만 붙인다.
- **뒤로:** 한 단계 위 화면이 분명한 하위 화면에 둔다 — 메뉴에 있는 화면(가입 요청·지원자 관리·면접·통계)도 포함한다. 목적지는 직전 방문 기록이 아니라 **한 단계 위 화면**이다(주소의 상위 경로가 아니라 그 화면으로 들어오는 화면). 본문에 `목록으로`·`모집 상세로 돌아가기` 같은 링크가 있으면 그 주소를 필터 쿼리까지 그대로 쓰고, 그 링크가 한 단계 위가 아니면 본문 링크부터 고친다. 작성 화면의 이탈 확인도 그대로 거친다. 모바일 본문에는 같은 링크를 겹쳐 두지 않는다(`md` 이상과 불러오기 실패 화면의 링크는 유지).
- **본문 제목(h1):** 모바일 본문에 헤더와 같은 제목·요약·버튼을 겹쳐 두지 않는다 — 글자가 같은 h1 은 `max-md:sr-only` 로 눈에만 감추고 제목 구조는 남긴다. 대상 이름이 든 제목은 감추지 않고 모바일 크기를 `text-[20px]`(Bold 자동)로 통일한다. `md` 이상은 화면의 기존 크기를 유지한다.
- **PC 알림:** 운영진 콘솔은 PC 사이드바 로고 줄에도 알림을 둔다(총동연과 같은 자리).

공개 영역은 하단 탭바가 네비를 대체하므로 **별도 드로어를 두지 않는다**. 무한 마퀴·과한 스프링 금지(Motion 원칙 준수).

### Dialog vs Sheet
모바일 모달성 UI는 아래 **결정 규칙(위에서부터 먼저 맞는 행)** 으로 형태를 정한다 — 임의 판단 금지.

| # | 조건 | 형태 | 비고 |
|---|------|------|------|
| 1 | **파괴/되돌릴 수 없는 단순 확인**(삭제·탈퇴·거절 등, 버튼 1~2개·본문 짧음) | **AlertDialog**(중앙) | `role=alertdialog`·포커스 트랩, Esc/스크림 닫힘 허용하되 **파괴 실행은 명시 버튼만**. 360px `w-[calc(100%-2rem)]` 폭 가드 |
| 2 | **폼·다단 입력·긴 리스트·액션 3개+·스크롤 필요** | **Bottom Sheet** | 입력/엄지 동선, 풀폭 |
| 3 | **단일 값 선택**(셀렉트·콤보·날짜) | **Popover/인라인**(현 `SearchCombobox`) | 모바일 풀폭·터치 높이만 보정, 기존 UX 보존 |
| 4 | 위에 안 맞고 콘텐츠가 화면을 거의 채움(마법사형 다단계 등) | **풀스크린 시트**(`h-[100dvh]`) | — |

**판단 순서:** "①파괴 확인? → ②입력/스크롤/다중액션? → ③단일 선택?" 으로 내려가 처음 맞는 행 채택. 데스크탑은 동일 콘텐츠를 `md` 이상에서 Dialog 로(반응형 분기 `md:` 기준).

**Bottom Sheet 규격:** `fixed inset-x-0 bottom-0` + `rounded-t-xl` + `max-h-[90dvh] overflow-y-auto` + `pb-[env(safe-area-inset-bottom)]`. 상단 sticky 헤더(타이틀+닫기) + 하단 sticky 액션, 그래버(`h-1 w-9 rounded-full bg-line`) 선택. **닫힘 가드:** 비동기 저장/파괴 진행 중 스크림·드래그·Esc 닫힘 차단(기존 Dialog 비동기 패턴 동일). **키보드:** 입력 포커스 시 내부 스크롤로 가림 방지, 하단 액션 sticky 유지.

**현 모달 매핑(예):** AlertDialog 유지(폭 가드만) = 공용 `ConfirmDialog`(파괴 확인 전반 — 강퇴·탈퇴·역할 변경·삭제·모집 마감이 모두 이걸 쓴다)·`AdminClubDeleteDialog` 등 관리자 개별 확인형 · Sheet 전환 후보 = 일괄 처리(`BulkConfirmDialog`/`BulkPromoteDialog`)·지원서 미리보기·면접 슬롯 배정(`MemberAssignModal`).

**확인 모달 실패 정책:** 공용 `ConfirmDialog` 는 실패해도 모달을 닫지 않고 `errorMessage` 로 모달 **안에서** 안내한다. 화면 본문에 그리면 스크림·`aria-hidden` 뒤에 갇힌다. 새 확인 모달을 만들지 말고 공용 `ConfirmDialog` 를 쓴다. (근거: 이슈 #826)

**아직 이 규칙 밖인 것(후속):** 관리자 개별 다이얼로그(`AdminClubDeleteDialog` 등) — 자체 `errorMessage` 는 있으나 `role="alert"` 없음 · 자동배정 확인(`AutoAssignDialog`) — 실패하면 창을 닫고 본문 피드백 · 일괄 처리 — 부분 성공 결과라 **의도적 예외** · 시설 예약 폼 — 닫고 토스트(토스트는 스크림 위라 도달 가능).

**토큰:** 스크림 `bg-ink/35`, 패널 `bg-card`(시트 `rounded-t-xl` / 중앙 `rounded-lg`)·`shadow-3` — **두잉 토큰 고정, stone 금지.** 흰 카드를 담는 시트(날짜별 일정·주간 블록·모바일 모집 미리보기)는 카드 경계가 보이도록 패널을 `bg-cream` 으로 덮는다. **금지:** 중앙 Dialog 안 긴 세로 스크롤(상하 잘림) · 키보드가 액션 가리는 배치 · 파괴 액션을 스크림/Esc 로 실행.

### Table vs Card
- **유지**(컬럼 ≤3) / **가로 스크롤**(`overflow-x-auto` 래핑 — 열람 위주, 조작 적음) / **카드 변환**(조작 빈도 높고 모바일 잦음).
- **관리자 콘솔 목록 = 모바일(`md` 미만)에서 카드 또는 한 줄 목록으로 변환** — 카드: 동아리·신고·1:1 문의·홍보 요청·회장 승계·회원·모집·가입 링크·시설 예약(승인 대기열·제출 준비·제출 대기·제출 이력). 흰 카드 하나 안의 한 줄 목록: 공지·FAQ·이벤트·배너·회비 감사(동아리 목록, 상세의 청구·납부·정책)·시설 예약(오픈일 설정·크롤 예약). 표로 두면 처리 버튼과 진입 링크가 있는 끝 열이 화면 밖으로 나간다. 여기 없는 관리자 표(주간 브리핑·동아리 권한 변경 이력 등)는 **지금 방식 그대로** 둔다(넓은 표는 가로 스크롤). `md` 이상은 모두 기존 표 그대로 둔다.
- **운영진 지원자 테이블 = 카드 변환**(회장 모바일 합/불 처리 잦음).
- 카드 규칙: 1차=이름+학과/학번(관리자 목록은 대상 이름), 2차=상태 배지(지원자는 `.pill`+라이브 도트, 관리자 목록은 콘솔 배지 규약)·일시, 액션=하단/우측. `.card` 어휘 재사용. 테이블 텍스트 최소 `text-[13px]`.

### Form
- **입력 16px 하한(iOS 줌 차단):** `globals.css` 의 모바일 미디어쿼리(`@media (max-width:767px)`)가 `<input>(체크박스·라디오·range 제외)·<textarea>·<select>` 폰트를 **16px 로 강제**(유틸/인라인을 덮는 `!important`). 데스크탑(≥768)은 각 입력의 기존 밀도(`text-[13~15px]`)를 유지한다. → 입력마다 `md:` 분기를 달 필요 없이 전역으로 보장되고 신규 입력도 자동 적용된다.
- 입력·셀렉트·날짜피커 높이 ≥44px(`py-2.5`+). 다단 폼은 기본 단일 컬럼, **`md:grid-cols-2`**.
- 포커스 시 `scrollIntoView`(키보드 가림 방지), 하단 액션은 시트 내부 권장. 에러·필수 표기는 기존 카피(합쇼체)·색(`coral`/`charcoal-3`) 준수 — 새 색·아이콘 도입 금지.

### Performance
모바일 4G/중급기 기준 예산: **LCP < 2.5s · CLS < 0.1 · INP < 200ms.** 현 코드 상태 기준 권고:

- **폰트(셀프호스팅):** `/public/fonts` 의 Pretendard 가변본(woff2, 45~920) 하나가 전 weight 를 덮고 `layout.tsx` 가 이것만 preload 한다. 디스플레이 서체를 없애면서 3웨이트 `.woff` 왕복이 사라졌다 — 서체를 다시 늘리지 말 것. `font-display: swap` 으로 FOUT 은 허용한다.
- **이미지:** 현재 raw `<img>` 가 18파일·약 25곳(사용자 업로드 배너·동아리 로고·카테고리 픽토그램 등)이고 `next/image` 는 2파일(BrandMark·HomeHero)뿐. 모바일 절감을 위해 콘텐츠 이미지는 가능하면 **`next/image`(자동 lazy·포맷·`sizes`)** 로, raw `<img>` 는 **명시적 `width/height`(또는 `aspect-ratio`) + `loading="lazy"`** 로 CLS·전송량을 줄인다. 뷰포트에 맞춘 `sizes` 는 필수다(카테고리 타일이 그 예였는데, 지금은 사진 대신 SVG 픽토그램이라 해당 없음). **LCP 이미지(히어로/배너)** 는 `priority`(현재 3곳 — 로고 BrandMark·히어로 마스코트·일러스트. 첫 화면 핵심 이미지에 확대).
- **JS / 모션:** framer-motion 을 현재 전체 `motion` 으로 import — 사용처가 늘면 **`LazyMotion` + `domAnimation` feature(또는 `m` 컴포넌트)** 로 번들을 줄인다. `'use client'` 남발 금지(서버 컴포넌트 우선 — 프로젝트 규칙)로 모바일 하이드레이션 비용 억제. 스크롤 리빌은 `once:true`(현 `FadeIn`), `transform`/`opacity` 만 애니메이트(레이아웃 thrash·리플로 금지), 무한 애니메이션 금지(Motion 원칙).
- **렌더링/데이터:** 홈은 `force-dynamic` 이 아니라 ISR(`revalidate = 600`)이다. 재생성 실패 정책은 `app/_lib/fail-soft.ts` 가 단일 출처 — 런타임 실패는 rethrow 해 직전 캐시본을 유지한다. 섹션별 **Suspense + 스켈레톤**으로 체감 단축, 빈 데이터는 섹션 `return null`(기존 규칙). 긴 리스트는 페이지네이션, 무한 스크롤 도입 시 가상화 검토.
- **CLS 가드:** 폰트 swap·무치수 이미지·동적 삽입이 시프트 유발 — 이미지 치수/`aspect-ratio` 명시. **하단 탭바/고정 액션바는 `fixed` 라 플로우에 영향 없으나**, 콘텐츠에 그 높이만큼 하단 패딩을 둬 가림을 막는다(시프트 아님).
- **접근성×성능:** `prefers-reduced-motion` 존중(현 `MotionConfig reducedMotion="user"`) — 모션 비용도 함께 절감.

### Testing (실기기 기준)
- **뷰포트 매트릭스:** **320**(iPhone SE·소형 안드로이드) · **360**(갤럭시 표준) · **390**(iPhone 13/14) · **430**(Pro Max) · **768**(태블릿 전환). 머지 전 최소 **320 · 390 · 768** 확인.
- **엔진/실기기:** **iOS Safari(WebKit)** + **Android Chrome(Blink)** 각 1대 이상. DevTools 디바이스 모드는 1차 스크리닝용 — **세이프에어리어·입력 포커스 줌·`100dvh` 잘림·키보드 가림·`backdrop-blur` 는 에뮬레이터가 부정확하므로 실기기 필수.**
- **머지 전 체크리스트:** ①가로 스크롤 0(overflow) ②입력 포커스 시 줌 없음(16px) ③터치타겟 ≥44px ④하단 탭바·액션바가 세이프에어리어/키보드와 충돌 없음 ⑤`100dvh` 잘림 없음 ⑥`prefers-reduced-motion` 에서 콘텐츠 정상 노출 ⑦스크림/시트 닫힘 가드 동작.
- **자동화(보조):** Playwright `channel:'chrome'` 로 320/390/768 스크린샷 + 가로 overflow·콘솔 에러 검증, `emulateMedia({ reducedMotion })` 점검(기존 모션 QA 패턴 재사용). CI 머지 게이트는 lint/typecheck/build/test 와 인증 초기 상태 E2E — 실기기 QA 는 사람이 수행.
- **접근성:** 핵심 플로우(지원자 여정) 1회 스크린리더(VoiceOver/TalkBack) + 포커스 순서 확인. 라이트 고정이므로 명도대비는 두잉 토큰 범위 내 유지.
