-- 학생총회 안내·택시팟(2026-12-28).
-- 번호가 141.1 인 이유: main 에서 바로 내보내는데 develop 에 아직 배포하지 않은 V142~V145 가 있다. 146 이후 번호를 운영에 먼저 넣으면
-- 다음 릴리스의 V142 가 out-of-order 로 기동을 막는다. 모두 새 테이블이라 이전 이미지로 롤백해도 영향이 없다.
-- 처리 시각은 TIMESTAMPTZ + 엔티티 Instant, 사람이 입력하는 일시(starts_at·depart_at)는 KST 벽시계 TIMESTAMP 다.

-- 총회 안내·정족수·후원 한 행(id = 1). 관리자가 처음 저장할 때 생기고, 없으면 화면은 '공지 예정'이다.
CREATE TABLE assembly_info (
    id                     BIGINT       PRIMARY KEY CONSTRAINT chk_assembly_info_single CHECK (id = 1),
    slogan                 VARCHAR(120),
    message                VARCHAR(500),
    starts_at              TIMESTAMP,
    entry_starts_at        TIMESTAMP,
    place                  VARCHAR(120),
    eligibility            VARCHAR(300),
    agenda                 TEXT,
    entry_guide            TEXT,
    quorum_current         INTEGER      NOT NULL DEFAULT 0 CONSTRAINT chk_assembly_quorum_current CHECK (quorum_current >= 0),
    quorum_target          INTEGER      CONSTRAINT chk_assembly_quorum_target CHECK (quorum_target >= 1),
    quorum_updated_at      TIMESTAMPTZ,
    sponsor_title          VARCHAR(120),
    sponsor_body           TEXT,
    sponsor_current_amount BIGINT       NOT NULL DEFAULT 0 CONSTRAINT chk_assembly_sponsor_amount CHECK (sponsor_current_amount >= 0),
    sponsor_target_amount  BIGINT       CONSTRAINT chk_assembly_sponsor_target CHECK (sponsor_target_amount >= 1),
    sponsor_count          INTEGER      CONSTRAINT chk_assembly_sponsor_count CHECK (sponsor_count >= 0),
    sponsor_updated_at     TIMESTAMPTZ
);

CREATE TABLE assembly_quorum_history (
    id             BIGSERIAL   PRIMARY KEY,
    quorum_current INTEGER     NOT NULL,
    quorum_target  INTEGER,
    changed_by     BIGINT      NOT NULL,
    changed_at     TIMESTAMPTZ NOT NULL
);

-- 선결제 = 매장에 미리 결제해 둔 물품.
CREATE TABLE assembly_prepaid (
    id                 BIGSERIAL    PRIMARY KEY,
    store              VARCHAR(80)  NOT NULL,
    item               VARCHAR(120) NOT NULL,
    total_quantity     INTEGER      NOT NULL,
    remaining_quantity INTEGER      NOT NULL,
    usage_guide        VARCHAR(500),
    visible            BOOLEAN      NOT NULL,
    updated_at         TIMESTAMPTZ  NOT NULL,
    CONSTRAINT chk_assembly_prepaid_quantity CHECK (total_quantity >= 1 AND remaining_quantity BETWEEN 0 AND total_quantity)
);

CREATE TABLE assembly_post (
    id         BIGSERIAL    PRIMARY KEY,
    type       VARCHAR(10)  NOT NULL CONSTRAINT chk_assembly_post_type CHECK (type IN ('NOTICE', 'FAQ')),
    title      VARCHAR(120) NOT NULL,
    body       TEXT         NOT NULL,
    visible    BOOLEAN      NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL,
    updated_at TIMESTAMPTZ  NOT NULL
);

-- 비회원 재학생 인증. 토큰·복구 코드는 SHA-256 해시만 둔다. 신청 7일 뒤 행째 지운다(AssemblyPurgeJob).
CREATE TABLE assembly_verification (
    id            BIGSERIAL    PRIMARY KEY,
    name          VARCHAR(30)  NOT NULL,
    student_id    VARCHAR(8)   NOT NULL,
    direction     VARCHAR(10)  NOT NULL CONSTRAINT chk_assembly_verification_direction CHECK (direction IN ('TO_SCHOOL', 'TO_HOME')),
    transport     VARCHAR(10)  NOT NULL CONSTRAINT chk_assembly_verification_transport CHECK (transport IN ('TAXI', 'TRAIN', 'BUS')),
    status        VARCHAR(10)  NOT NULL CONSTRAINT chk_assembly_verification_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    token_hash    VARCHAR(64)  NOT NULL CONSTRAINT uk_assembly_verification_token UNIQUE,
    recovery_hash VARCHAR(64)  NOT NULL,
    reject_reason VARCHAR(100),
    reviewed_by   BIGINT,
    reviewed_at   TIMESTAMPTZ,
    consented_at  TIMESTAMPTZ  NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL
);
-- 한 학번에 승인된 인증은 방향마다 하나 — '방향마다 진행 중 택시팟 하나' 제한이 학번 단위로 성립하게 한다.
CREATE UNIQUE INDEX uk_assembly_verification_approved_student ON assembly_verification (student_id, direction) WHERE status = 'APPROVED';
CREATE INDEX idx_assembly_verification_status ON assembly_verification (status, created_at);
CREATE INDEX idx_assembly_verification_student ON assembly_verification (student_id);

-- 학생증·영수증 사진, 학교로 온 길이면 총회 현장 사진까지(신청마다 한 장씩). 기존 파일 저장소는 공개 URL 을 전제로 해 쓰지 않고, 승인·거절하는 트랜잭션에서 함께 지운다.
CREATE TABLE assembly_verification_photo (
    id              BIGSERIAL   PRIMARY KEY,
    verification_id BIGINT      NOT NULL REFERENCES assembly_verification (id) ON DELETE CASCADE,
    kind            VARCHAR(20) NOT NULL CONSTRAINT chk_assembly_photo_kind CHECK (kind IN ('STUDENT_CARD', 'RECEIPT', 'VENUE')),
    content_type    VARCHAR(20) NOT NULL,
    content         BYTEA       NOT NULL,
    CONSTRAINT uk_assembly_photo_kind UNIQUE (verification_id, kind)
);

CREATE TABLE assembly_taxi_pot (
    id            BIGSERIAL    PRIMARY KEY,
    origin        VARCHAR(60)  NOT NULL,
    destination   VARCHAR(60)  NOT NULL,
    direction     VARCHAR(10)  NOT NULL CONSTRAINT chk_assembly_taxi_pot_direction CHECK (direction IN ('TO_SCHOOL', 'TO_HOME')),
    transport     VARCHAR(10)  NOT NULL CONSTRAINT chk_assembly_taxi_pot_transport CHECK (transport IN ('TAXI', 'TRAIN', 'BUS')),
    depart_at     TIMESTAMP    NOT NULL,
    open_chat_url VARCHAR(200) NOT NULL,
    note          VARCHAR(200),
    status        VARCHAR(10)  NOT NULL CONSTRAINT chk_assembly_taxi_pot_status CHECK (status IN ('OPEN', 'MATCHED', 'CANCELLED', 'CLOSED')),
    close_reason  VARCHAR(100),
    created_at    TIMESTAMPTZ  NOT NULL
);
CREATE INDEX idx_assembly_taxi_pot_status ON assembly_taxi_pot (status, id);

-- 자리 1 = 글을 올린 재학생(인증 필요), 2 = 후원하는 졸업생(인증 없이 이름·연락처).
-- 부분 유니크가 정원 2명과 인증(학번·방향)마다 진행 중 택시팟 1개를 DB 에서 보장한다.
-- 졸업생은 여러 글을 후원할 수 있고, 같은 브라우저의 후원은 같은 토큰을 쓴다.
CREATE TABLE assembly_taxi_participant (
    id                 BIGSERIAL   PRIMARY KEY,
    pot_id             BIGINT      NOT NULL REFERENCES assembly_taxi_pot (id) ON DELETE CASCADE,
    seat               SMALLINT    NOT NULL,
    verification_id    BIGINT      REFERENCES assembly_verification (id) ON DELETE CASCADE,
    sponsor_name       VARCHAR(30),
    sponsor_contact    VARCHAR(11),
    sponsor_token_hash VARCHAR(64),
    active             BOOLEAN     NOT NULL,
    joined_at          TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_assembly_taxi_seat CHECK (
        (seat = 1 AND verification_id IS NOT NULL AND sponsor_name IS NULL AND sponsor_contact IS NULL AND sponsor_token_hash IS NULL)
        OR (seat = 2 AND verification_id IS NULL AND sponsor_name IS NOT NULL AND sponsor_contact IS NOT NULL
            AND sponsor_token_hash IS NOT NULL))
);
CREATE UNIQUE INDEX uk_assembly_taxi_active_seat ON assembly_taxi_participant (pot_id, seat) WHERE active;
CREATE UNIQUE INDEX uk_assembly_taxi_active_member ON assembly_taxi_participant (verification_id) WHERE active;
CREATE INDEX idx_assembly_taxi_participant_sponsor ON assembly_taxi_participant (sponsor_token_hash);
CREATE INDEX idx_assembly_taxi_participant_pot ON assembly_taxi_participant (pot_id);
CREATE INDEX idx_assembly_taxi_participant_verification ON assembly_taxi_participant (verification_id);

ALTER TABLE assembly_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_quorum_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_prepaid ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_post ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_verification_photo ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_taxi_pot ENABLE ROW LEVEL SECURITY;
ALTER TABLE assembly_taxi_participant ENABLE ROW LEVEL SECURITY;
