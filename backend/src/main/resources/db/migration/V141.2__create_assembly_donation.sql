-- 학생총회 후원 목록(2026-12-28). 운영자가 에브리타임 게시글을 보고 직접 옮겨 적는다.
-- 번호가 141.2 인 이유는 V141.1 과 같다(develop 의 V142~V145 보다 앞서 운영에 나간다). 새 테이블과 비어 있어도 되는 열이라 이전 이미지로 롤백해도 영향이 없다.
CREATE TABLE assembly_donation (
    id            BIGSERIAL    PRIMARY KEY,
    title         VARCHAR(120) NOT NULL,
    donor         VARCHAR(120),
    categories    VARCHAR(60)  NOT NULL CONSTRAINT chk_assembly_donation_categories
        CHECK (categories ~ '^(DRINK|SNACK|WARM|GOODS|MONEY|ETC)(,(DRINK|SNACK|WARM|GOODS|MONEY|ETC))*$'),
    content       TEXT         NOT NULL,
    period        VARCHAR(200),
    pickup_place  VARCHAR(200),
    pickup_time   VARCHAR(200),
    pickup_method VARCHAR(500),
    caution       TEXT,
    story         TEXT,
    status        VARCHAR(12)  NOT NULL CONSTRAINT chk_assembly_donation_status
        CHECK (status IN ('NEEDS_CHECK', 'PLANNED', 'ONGOING', 'SOLD_OUT', 'ENDED')),
    source_url    VARCHAR(500),
    inquiry_url   VARCHAR(500),
    admin_memo    VARCHAR(1000),
    visible       BOOLEAN      NOT NULL,
    updated_at    TIMESTAMPTZ  NOT NULL
);
ALTER TABLE assembly_donation ENABLE ROW LEVEL SECURITY;

-- 초기 데이터. 저장소가 공개라 원문에 실명이 있는 두 건도 학과·학번까지만 넣는다 — 이름은 관리자 화면에서 더한다.
-- 정문 간식 나눔은 같은 졸업생의 안내글 두 개라 한 건으로 잇는다.
INSERT INTO assembly_donation (title, donor, categories, content, period, pickup_place, pickup_time, pickup_method, caution, story, status, inquiry_url, admin_memo, visible, updated_at) VALUES
    ('메가MGC커피 캐모마일 120잔', '대구대학교 사회복지학과 16학번 졸업생', 'DRINK', '캐모마일 120잔 선결제', NULL, '메가MGC커피 대구대학점
경북 경산시 진량읍 대구대로 244 1층', '카페 준비 완료 시간부터 소진 시까지', '학생증 제시 후 학생총회 참석자임을 안내', '동일 가격대의 다른 차 종류도 선택 가능', NULL, 'NEEDS_CHECK', NULL, NULL, TRUE, now()),
    ('몬스터커피 아메리카노 100잔', '대구대학교 졸업생 (성명 미공개)', 'DRINK', '아메리카노 100잔 선결제', NULL, '몬스터 대구대점', '2026년 12월 28일 오후 3시부터', '학생증 제시 후 1잔 수령', NULL, NULL, 'NEEDS_CHECK', NULL, NULL, TRUE, now()),
    ('정문 간식 및 방한용품 나눔', '대구대학교 졸업생 (성명 미공개)', 'SNACK,WARM', '과자 약 75인분
귤 4박스 (1인당 1~2개)
핫팩 30개
미니 접이식 방석 5개', NULL, '대구대학교 정문', '2026년 12월 28일 오후 4시 30분~5시 사이', '학생증 확인 후 수령', '일부 간식 꾸러미의 구성은 서로 다를 수 있음
쓰레기는 직접 정리
방석은 총회 중간에 퇴장하는 경우 다른 학생에게 양도 권장', '최초 안내: 2026년 12월 28일 오후 5시경 정문에서 간식 약 75인분 배부 예정
추가 안내: 귤·핫팩·방석을 더하고 배부 시간을 오후 4시 30분~5시 사이로 안내', 'PLANNED', NULL, NULL, TRUE, now()),
    ('졸업생 준비위원회 모금', '대구대학교 학생총회 지원 졸업생 준비위원회 (대표 식품공학과 15학번)', 'MONEY', '사용 목적: 학생총회 참석 재학생 교통편 지원, 다과 및 음료 제공
모금 대상: 대구대학교 졸업생 및 동문
모금 방식: 케이뱅크 모임통장 (졸업생 인증 후 안내)
관리 방식: 준비위원 공동 입출금 내역 열람', '2026년 12월 24일~12월 28일 오후 6시', NULL, NULL, NULL, '졸업생 한정 모금
외부 SNS 및 일반 커뮤니티로 계좌 무단 공유 금지
950만 원 도달 시 조기 마감
기부금 영수증 발급 불가
대가성 물품 미제공
행사 종료 후 결산 및 지출 내역 공개 예정
잔액은 재학생 복지·간식 사업비로 이월 예정', NULL, 'NEEDS_CHECK', 'https://open.kakao.com/o/sfiZMR2i', NULL, TRUE, now()),
    ('졸업생 키링 1,250개', '대구대학교 컴퓨터정보공학과 및 IT융합공학과 18학번 졸업생', 'GOODS', '키링 2종, 총 약 1,250개
개별 포장 완료', NULL, '학교 현장', NULL, '무료 배부 예정', NULL, '“그해 겨울, 자유광장에서”', 'NEEDS_CHECK', NULL, '후원자 요청: 업체명 및 실명 비공개', TRUE, now()),
    ('핫팩 및 은박담요', '대구대학교 졸업생 (성명 미공개)', 'WARM', '불곰 하사 파스형 쏘핫 붙이는 핫팩 50g 200개
앙플러스 비상용 캠핑·등산 생존 은박 담요 실버 100개', NULL, '총학생회실', NULL, '물품 전달', NULL, '추운 날씨에 학생총회에 참여하는 후배들을 위한 방한 지원', 'NEEDS_CHECK', NULL, NULL, TRUE, now());

-- 재학생이 적는 교통비(원). 먼저 배포한 V141.1 로 올라온 글에는 없어 NULL 을 받는다.
ALTER TABLE assembly_taxi_pot ADD COLUMN fare INTEGER CONSTRAINT chk_assembly_taxi_pot_fare CHECK (fare BETWEEN 1 AND 1000000);

-- 총회 안내(2026-12-28 공지). 그사이 관리자가 입력한 값이 있으면 그 값을 남긴다.
INSERT INTO assembly_info (id, message, starts_at, place, eligibility, agenda, quorum_target) VALUES
    (1, '재학생 1,463명 이상이 참석해야 총회가 개최됩니다. (12월 23일 기준 재학생 14,627명의 1/10)',
     '2026-12-28 18:00:00', '대구대학교 자유광장', '학부 재학생',
     '대법원장 탄핵소추안 가결에 대한 규탄 결의에 관한 건
시국선언문 작성 및 발표 권한의 운영위원회 위임에 관한 건', 1463)
ON CONFLICT (id) DO UPDATE SET
    message       = COALESCE(assembly_info.message, EXCLUDED.message),
    starts_at     = COALESCE(assembly_info.starts_at, EXCLUDED.starts_at),
    place         = COALESCE(assembly_info.place, EXCLUDED.place),
    eligibility   = COALESCE(assembly_info.eligibility, EXCLUDED.eligibility),
    agenda        = COALESCE(assembly_info.agenda, EXCLUDED.agenda),
    quorum_target = COALESCE(assembly_info.quorum_target, EXCLUDED.quorum_target);
