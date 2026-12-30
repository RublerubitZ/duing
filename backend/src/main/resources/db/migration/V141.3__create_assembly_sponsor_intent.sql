-- 졸업생의 후원 의사 표시(2026-12-28). 매칭이 아니라 '후원할 글을 기다린다'는 인원만 센다 — 이름·연락처를 받지 않는다.
-- 번호가 141.3 인 이유는 V141.1 과 같다. 새 테이블이라 이전 이미지로 롤백해도 영향이 없다.
CREATE TABLE assembly_sponsor_intent (
    id         BIGSERIAL   PRIMARY KEY,
    token_hash VARCHAR(64) NOT NULL CONSTRAINT uk_assembly_sponsor_intent_token UNIQUE,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_assembly_sponsor_intent_created ON assembly_sponsor_intent (created_at);
ALTER TABLE assembly_sponsor_intent ENABLE ROW LEVEL SECURITY;
