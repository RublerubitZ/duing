-- 학기 부원 명단 점검 기록(스펙 2026-12-30-semester-roster-check-design §6).
-- (동아리, 학기)당 1행, 삽입 전용. DONE = 점검을 끝냄, SKIPPED = 회장이 이번 학기에는 숨김.
-- acted_by·acted_at 은 화면에 쓰지 않고 문의 대응용으로 남긴다.
-- 시각은 TIMESTAMPTZ + 엔티티 Instant, 학년도·학기는 INT(V134 와 같은 이유).
-- 새 테이블만 만드는 Expand-only 라 BE 롤백 시 이전 이미지는 이 테이블을 무시한다.
CREATE TABLE IF NOT EXISTS club_roster_check (
    id            BIGSERIAL   PRIMARY KEY,
    club_id       BIGINT      NOT NULL REFERENCES club (id),
    semester_year INT         NOT NULL,
    semester_term INT         NOT NULL,
    result        VARCHAR(20) NOT NULL,
    acted_by      BIGINT      NOT NULL REFERENCES users (id),
    acted_at      TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT uk_club_roster_check_semester UNIQUE (club_id, semester_year, semester_term),
    CONSTRAINT chk_club_roster_check_term CHECK (semester_term IN (1, 2)),
    CONSTRAINT chk_club_roster_check_result CHECK (result IN ('DONE', 'SKIPPED'))
);

-- 앱은 세션 풀러의 단일 롤로 접근하므로 정책 없이 ENABLE 만으로 외부 직접 접근을 차단한다(전 테이블 공통).
ALTER TABLE club_roster_check ENABLE ROW LEVEL SECURITY;
