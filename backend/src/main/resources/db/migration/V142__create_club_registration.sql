-- 동아리 등록 신청 자료(스펙 2026-12-14-club-registration-design §6-1).
-- 학생 신청 = 이 행이 있는 동아리. 동아리 1개당 1행(club_id UNIQUE). 이 행은 지우지 않는다 —
-- 취소된 신청은 동아리가 soft delete 되고 이 행은 cancelled_at 으로 남아 보관기간 파기 잡이 처리한다.
-- encrypted_details = 명단·임원·지도교수 JSON 의 AES-256-GCM 암호문(ClubRegistrationCipher). 평문 칸은 없다.
-- 시각은 system regime TIMESTAMP(운영 JVM UTC) — club.status_changed_at 과 같은 기준.
-- 새 테이블만 만드는 Expand-only 라 BE 롤백 시 이전 이미지는 이 테이블을 무시한다.
CREATE TABLE IF NOT EXISTS club_registration (
    id                        BIGSERIAL PRIMARY KEY,
    club_id                   BIGINT    NOT NULL REFERENCES club (id),
    requester_user_id         BIGINT    NOT NULL REFERENCES users (id),
    central_club              BOOLEAN   NOT NULL,
    member_count              INT       NOT NULL,
    min_members_required      INT       NOT NULL,
    encrypted_details         TEXT,
    advisor_consent_confirmed BOOLEAN   NOT NULL DEFAULT FALSE,
    bylaws_text               TEXT,
    bylaws_covers_membership  BOOLEAN   NOT NULL DEFAULT FALSE,
    bylaws_covers_officers    BOOLEAN   NOT NULL DEFAULT FALSE,
    bylaws_covers_finance     BOOLEAN   NOT NULL DEFAULT FALSE,
    consented_at              TIMESTAMP NOT NULL,
    reviewed_at               TIMESTAMP,
    cancelled_at              TIMESTAMP,
    pii_purged_at             TIMESTAMP,
    created_at                TIMESTAMP NOT NULL,
    updated_at                TIMESTAMP NOT NULL,
    CONSTRAINT uk_club_registration_club UNIQUE (club_id),
    CONSTRAINT chk_club_registration_member_count CHECK (member_count BETWEEN 1 AND 999),
    CONSTRAINT chk_club_registration_min_members_required CHECK (min_members_required >= 1),
    CONSTRAINT chk_club_registration_bylaws_length CHECK (bylaws_text IS NULL OR char_length(bylaws_text) <= 20000)
);

-- 내 신청('최근 신청')·열린 신청 찾기는 신청자 기준 최근순이다.
CREATE INDEX IF NOT EXISTS idx_club_registration_requester_created
    ON club_registration (requester_user_id, created_at DESC);

-- 앱은 세션 풀러의 단일 롤로 접근하므로 정책 없이 ENABLE 만으로 외부 직접 접근을 차단한다(전 테이블 공통).
ALTER TABLE club_registration ENABLE ROW LEVEL SECURITY;
