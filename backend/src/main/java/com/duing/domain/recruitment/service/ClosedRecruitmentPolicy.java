package com.duing.domain.recruitment.service;

import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentStatus;
import com.duing.domain.recruitment.exception.RecruitmentException;

/**
 * 마감(CLOSED)된 모집에서 무엇을 허용할지 정하는 단일 지점.
 *
 * <p>마감은 아카이브 전환이라 새 활동을 막는다. 평가 작성·삭제, 면접 라운드 생성·수정·발송·
 * 리마인드, 슬롯 CRUD, 배정·확정, 지원자의 가능 시간 응답, 지원자 철회, 그리고 아래 최종 결과 확정을
 * 뺀 상태 변경이 모두 이 판정을 경유한다(문구가 갈리는 지원자 대면 경로는 {@link #isClosed} 를 직접 쓴다).
 *
 * <p>라운드 운영을 막지 않으면 마감 후에도 일정을 바꾸고 라운드를 확정해 <b>학생에게 면접 알림이
 * 계속 나간다</b> — 정작 그 결과를 반영하려는 순간에야 막히는 모순이 생긴다.
 *
 * <p>남은 면접 라운드의 취소는 정리라서 이 판정을 거치지 않는다({@code InterviewRoundAccessor}).
 *
 * <p>이 판정을 거치는 것 가운데 단 하나의 예외가 <b>남은 지원서의 최종 결과 확정</b>이다. 마감 시점에 결정되지 않은 지원을
 * 아무도 처리할 수 없으면 지원자는 결과를 영영 받지 못하고 운영진도 손댈 수 없는 교착이 된다.
 * 마감을 유발하는 경로 중 운영진의 수동 마감을 뺀 나머지(신규 모집 등록 시 자동 마감·총동연 강제 마감·동아리 운영 중단·
 * 기간 종료 자동 마감 등)는 자동이거나 제3자라 "마감 전에 심사를 끝낸다"는 전제를 운영진이 항상 지킬 수 있는 것도 아니다.
 * 그중 기간 종료 자동 마감만 결과 없는 지원이 0건일 때 닫으므로 이 교착을 만들지 않는다. 탈퇴한 지원자의 지원서는 그 판정에서
 * 빼므로 결과 없이 남을 수 있지만, 결과를 받을 계정이 없고 운영진 목록에도 없어 교착이 아니다(#1635).
 *
 * <p>판정은 저장된 status 기준이다. 마감일이 지났어도 마감 전이면 심사 진행 중이므로 전 기능이 그대로 열려 있다.
 * 기간 종료 모집 자동 마감({@link RecruitmentAutoCloseService})은 종료일 다음 날부터 7일이 지나고 결과 없는 지원과
 * 결과를 기다리는 면접 대상이 남은 진행 중 면접 라운드가 모두 없을 때만 닫으므로, 그 전까지는(유예 7일 안이거나 남은 심사·면접이 있으면) 열린 상태가 유지된다.
 */
public final class ClosedRecruitmentPolicy {

    private ClosedRecruitmentPolicy() {
    }

    public static boolean isClosed(Recruitment recruitment) {
        return recruitment.getStatus() == RecruitmentStatus.CLOSED;
    }

    /**
     * 마감된 모집에서는 허용되지 않는 쓰기 — 새 활동 전반에 건다.
     * 지원자 대면 경로는 같은 판정을 쓰되 문구가 다른 예외를 던지므로 {@link #isClosed} 를 직접 쓴다.
     */
    public static void requireOpen(Recruitment recruitment) {
        if (isClosed(recruitment)) {
            throw new RecruitmentException.ClosedRecruitmentReadOnlyException();
        }
    }

    /**
     * 마감된 모집에서 허용되는 유일한 상태 변경 — 최종 결과(합격·불합격) 확정.
     *
     * <p>보류로 미루거나 면접 대상으로 올리는 것은 마감 후 진행할 수 없는 심사 단계라 계속 막는다.
     * 이미 결과가 나온 지원을 다시 바꾸는 것은 상태 머신이 별도로 거부한다.
     */
    public static void requireFinalizingOnly(Recruitment recruitment, ApplicationStatus targetStatus) {
        if (isClosed(recruitment) && !targetStatus.isTerminal()) {
            throw new RecruitmentException.ClosedRecruitmentReadOnlyException();
        }
    }
}
