-- 종교 동아리 신청의 민감정보(종교) 별도 동의 기록(개인정보 보호법 제23조).
-- 남기는 것은 신청자 본인의 동의와 '명단의 모든 분에게 따로 동의를 받았다'는 신청자의 확인이다 — 명단 각자의 동의 답변은 신청자가 보관한다.
-- 다른 동의는 모든 신청에 필수라 consented_at 으로 충분하지만 이 동의만 조건부다. 총동연이 나중에 분과·카테고리를 바꾸면
-- 별도 동의를 받은 신청이었는지 알 수 없어 제출 때 남긴다(시각은 consented_at 과 같다). 명단이 파기된 뒤에도 이 값은 남는다.
-- DEFAULT FALSE 라 이 칸을 모르는 이미지의 INSERT 도 막히지 않는다.
ALTER TABLE club_registration
    ADD COLUMN IF NOT EXISTS sensitive_consent BOOLEAN NOT NULL DEFAULT FALSE;
