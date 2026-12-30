package com.duing.domain.clubmember.exception;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class ClubMemberException extends ApplicationException {

    protected ClubMemberException(String message, HttpStatus status) {
        super(message, status);
    }

    protected ClubMemberException(String message, HttpStatus status, String code) {
        super(message, status, code);
    }

    public static class NotClubMemberException extends ClubMemberException {
        private static final String MESSAGE = "해당 동아리의 회원이 아닙니다.";

        public NotClubMemberException() {
            super(MESSAGE, HttpStatus.FORBIDDEN);
        }
    }

    public static class NotClubManagerException extends ClubMemberException {
        private static final String MESSAGE = "해당 동아리의 회장 또는 운영진만 수행할 수 있습니다.";

        public NotClubManagerException() {
            super(MESSAGE, HttpStatus.FORBIDDEN);
        }
    }

    public static class DuplicateMembershipException extends ClubMemberException {
        private static final String MESSAGE = "이미 동아리 회원입니다.";

        public DuplicateMembershipException() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    public static final class NotAMember extends ClubMemberException {
        private static final String MESSAGE = "해당 동아리의 멤버가 아닙니다.";

        public NotAMember() {
            super(MESSAGE, HttpStatus.FORBIDDEN);
        }
    }

    public static final class NotFound extends ClubMemberException {
        public NotFound() {
            super("동아리 멤버를 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
        }
    }

    public static final class CannotChangeOwnRole extends ClubMemberException {
        public CannotChangeOwnRole() {
            super("본인의 역할은 변경할 수 없습니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class CannotRemoveSelf extends ClubMemberException {
        public CannotRemoveSelf() {
            super("본인을 강퇴할 수 없습니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class CannotModifyLeader extends ClubMemberException {
        public CannotModifyLeader() {
            super("회장의 역할은 변경하거나 강퇴할 수 없습니다. 회장 인계를 이용하세요.",
                    HttpStatus.CONFLICT);
        }
    }

    public static final class LeaderCannotLeave extends ClubMemberException {
        public LeaderCannotLeave() {
            super("회장은 회장 인계 후에 탈퇴할 수 있습니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class TransferTargetInvalid extends ClubMemberException {
        public TransferTargetInvalid() {
            super("회장 인계 대상은 같은 동아리의 OFFICER 또는 MEMBER 여야 합니다.",
                    HttpStatus.BAD_REQUEST);
        }
    }

    public static final class InvalidRoleAssignment extends ClubMemberException {
        public InvalidRoleAssignment() {
            super("역할 변경은 OFFICER 또는 MEMBER 로만 가능합니다. 회장은 회장 인계를 이용하세요.",
                    HttpStatus.BAD_REQUEST);
        }
    }

    public static final class InvalidGeneration extends ClubMemberException {
        public InvalidGeneration() {
            super("기수는 1 이상의 정수여야 합니다.", HttpStatus.BAD_REQUEST);
        }
    }

    public static final class ConcurrentTransferDetected extends ClubMemberException {
        public ConcurrentTransferDetected() {
            super("동시 회장 인계가 감지되었습니다. 이미 회장이 변경된 상태입니다.",
                    HttpStatus.CONFLICT);
        }
    }

    public static class InvalidSuccessionTransition extends ClubMemberException {
        public InvalidSuccessionTransition(String reason) {
            super("승계 요청 상태 전이가 올바르지 않습니다: " + reason, HttpStatus.BAD_REQUEST);
        }
    }

    public static class SuccessionRequiresOfficer extends ClubMemberException {
        public SuccessionRequiresOfficer() {
            super("승계 요청은 해당 동아리의 OFFICER 만 제출할 수 있습니다.", HttpStatus.BAD_REQUEST);
        }
    }

    public static class DuplicatePendingSuccession extends ClubMemberException {
        public DuplicatePendingSuccession() {
            super("이미 처리 대기 중인 승계 요청이 있습니다.", HttpStatus.CONFLICT);
        }
    }

    public static class SuccessionRequestNotFound extends ClubMemberException {
        public SuccessionRequestNotFound() {
            super("승계 요청을 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
        }
    }

    public static class SuccessionRequesterNoLongerOfficer extends ClubMemberException {
        public SuccessionRequesterNoLongerOfficer() {
            super("요청자가 더 이상 OFFICER 가 아닙니다. 새 승계 요청이 필요합니다.",
                  HttpStatus.BAD_REQUEST);
        }
    }

    public static class SuccessionLeaderAbsent extends ClubMemberException {
        public SuccessionLeaderAbsent() {
            super("LEADER 가 없는 동아리는 승계가 아닌 ADMIN 강제 지정 경로를 사용하세요.",
                  HttpStatus.BAD_REQUEST);
        }
    }

    public static class AdminAssignTargetNotMember extends ClubMemberException {
        public AdminAssignTargetNotMember() {
            super("강제 지정 대상은 해당 동아리의 ClubMember 여야 합니다.", HttpStatus.NOT_FOUND);
        }
    }

    public static class AdminAssignLeaderAlreadyExists extends ClubMemberException {
        public AdminAssignLeaderAlreadyExists() {
            super("이미 해당 회원이 회장입니다.", HttpStatus.BAD_REQUEST);
        }
    }

    public static class ConcurrentSuccessionUpdateException extends ClubMemberException {
        public ConcurrentSuccessionUpdateException() {
            super("다른 운영진이 먼저 요청을 처리했습니다. 새로고침 후 다시 시도해주세요.",
                  HttpStatus.CONFLICT);
        }
    }

    /** 명단 점검 기간이 아니거나 요청 학기가 지금 점검하는 학기가 아닐 때. 프론트는 코드로 분기해 끝난 것으로 본다. */
    public static class RosterCheckClosedException extends ClubMemberException {
        private static final String MESSAGE = "지금은 명단을 점검하는 기간이 아닙니다.";

        public RosterCheckClosedException() {
            super(MESSAGE, HttpStatus.CONFLICT, "ROSTER_CHECK_CLOSED");
        }
    }

    /** 비 ACTIVE 동아리의 멤버 내부 영역 접근 차단 (스펙 Part B · D3/D4). 메시지는 마이페이지 안내 문구와 통일. */
    public static final class NotActiveClub extends ClubMemberException {
        public NotActiveClub(ClubStatus clubStatus) {
            super(messageFor(clubStatus), HttpStatus.FORBIDDEN);
        }

        private static String messageFor(ClubStatus clubStatus) {
            return switch (clubStatus) {
                case PENDING_APPROVAL -> "승인 대기 중인 동아리입니다.";
                case REJECTED -> "거절된 동아리입니다.";
                case INACTIVE -> "운영 종료된 동아리입니다.";
                case ACTIVE -> throw new IllegalStateException("ACTIVE 상태는 NotActiveClub 을 던지지 않는다.");
            };
        }
    }
}


