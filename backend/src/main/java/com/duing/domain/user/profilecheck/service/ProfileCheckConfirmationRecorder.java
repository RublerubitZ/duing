package com.duing.domain.user.profilecheck.service;

import com.duing.domain.user.profilecheck.entity.ProfileCheckConfirmation;
import com.duing.domain.user.profilecheck.entity.ProfileCheckSetting;
import com.duing.domain.user.profilecheck.entity.Semester;
import com.duing.domain.user.profilecheck.repository.ProfileCheckConfirmationRepository;
import com.duing.domain.user.profilecheck.repository.ProfileCheckSettingRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 학기별 정보 확인 기록을 남기는 유일한 곳 — 팝업 확인·프로필 저장·가입이 부른다.
 *
 * <p>호출자의 트랜잭션에서 돈다. 세 경로 모두 그 사용자 행 잠금 안이거나 새 사용자라 조회 후 삽입으로 충분하고,
 * 최종 방어는 UNIQUE(학기, 사용자)다. 학기나 '오늘'은 호출자가 넘긴다 — 여기서 시계를 다시 읽으면 자정 경계에서
 * 호출자가 쓴 날짜와 기록하는 학기가 갈린다.
 */
@Component
@RequiredArgsConstructor
public class ProfileCheckConfirmationRecorder {

    private final ProfileCheckConfirmationRepository confirmationRepository;
    private final ProfileCheckSettingRepository settingRepository;
    private final Clock clock;

    public void record(Long userId, Semester semester) {
        if (confirmationRepository.existsByUserIdAndSemesterYearAndSemesterTerm(
                userId, semester.year(), semester.term())) {
            return;
        }
        confirmationRepository.save(ProfileCheckConfirmation.of(userId, semester, Instant.now(clock)));
    }

    /**
     * 가입·프로필 저장의 기록. 학기 시작 앞 2주에는 새 학기 팝업이 켜져 있을 때만 새 학기로 남긴다 — 꺼진 동안의 저장까지
     * 새 학기 확인으로 세면, 전공만 고친 회원이 나중에 켠 팝업에서 다음 학년을 제안받지 못한다.
     */
    public void recordOnSave(Long userId, LocalDate today) {
        Semester calendarSemester = Semester.of(today);
        Semester checkSemester = Semester.forCheck(today);
        boolean recordsCheckSemester = checkSemester.equals(calendarSemester) || isPopupActiveIn(checkSemester);
        record(userId, recordsCheckSemester ? checkSemester : calendarSemester);
    }

    private boolean isPopupActiveIn(Semester checkSemester) {
        return settingRepository.findById(ProfileCheckSetting.SINGLETON_ID)
                .map(setting -> setting.isActiveIn(checkSemester))
                .orElse(false);
    }
}
