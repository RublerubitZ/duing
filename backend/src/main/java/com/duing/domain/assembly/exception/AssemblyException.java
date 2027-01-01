package com.duing.domain.assembly.exception;

import com.duing.domain.assembly.entity.AssemblyPhotoKind;
import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

public class AssemblyException extends ApplicationException {

    protected AssemblyException(String message, HttpStatus status) {
        super(message, status);
    }

    protected AssemblyException(String message, HttpStatus status, String code) {
        super(message, status, code);
    }

    public static final class VerificationRequiredException extends AssemblyException {
        public VerificationRequiredException() {
            super("재학생 인증이 승인된 뒤에 이용할 수 있습니다.", HttpStatus.FORBIDDEN, "ASSEMBLY_VERIFICATION_REQUIRED");
        }
    }

    public static final class VerificationAlreadyRequestedException extends AssemblyException {
        public VerificationAlreadyRequestedException() {
            super("이미 신청한 재학생 인증이 있습니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class VerificationNotFoundException extends AssemblyException {
        public VerificationNotFoundException() {
            super("인증 신청을 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
        }
    }

    public static final class RecoveryMismatchException extends AssemblyException {
        public RecoveryMismatchException() {
            super("학번 또는 복구 코드가 맞지 않습니다.", HttpStatus.NOT_FOUND);
        }
    }

    public static final class AlreadyReviewedException extends AssemblyException {
        public AlreadyReviewedException() {
            super("이미 처리된 인증 신청입니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class ConsentRequiredException extends AssemblyException {
        public ConsentRequiredException() {
            super("개인정보 수집·이용에 동의해야 신청할 수 있습니다.", HttpStatus.BAD_REQUEST);
        }
    }

    public static final class ConcurrentApprovalException extends AssemblyException {
        public ConcurrentApprovalException() {
            super("같은 학번·방향의 다른 신청이 방금 승인되었습니다. 다시 시도해주세요.", HttpStatus.CONFLICT);
        }
    }

    public static final class InvalidApplicantException extends AssemblyException {
        public InvalidApplicantException(String message) {
            super(message, HttpStatus.BAD_REQUEST);
        }
    }

    public static final class InvalidPhotoException extends AssemblyException {
        public InvalidPhotoException(AssemblyPhotoKind kind) {
            super(kind.getLabel() + " 사진은 JPG·PNG·WEBP 형식이어야 합니다.", HttpStatus.BAD_REQUEST);
        }
    }

    public static final class VenuePhotoRequiredException extends AssemblyException {
        public VenuePhotoRequiredException() {
            super("학교로 온 길은 총회 현장 사진이 필요합니다.", HttpStatus.BAD_REQUEST);
        }
    }

    public static final class PhotoTooLargeException extends AssemblyException {
        public PhotoTooLargeException(AssemblyPhotoKind kind) {
            super(kind.getLabel() + " 사진은 512KB 이하여야 합니다.", HttpStatus.PAYLOAD_TOO_LARGE);
        }
    }

    public static final class PhotoNotFoundException extends AssemblyException {
        public PhotoNotFoundException() {
            super("사진이 없습니다. 이미 처리된 신청일 수 있습니다.", HttpStatus.NOT_FOUND);
        }
    }

    public static final class VerificationQueueFullException extends AssemblyException {
        public VerificationQueueFullException() {
            super("인증 대기가 많아 지금은 신청을 받을 수 없습니다. 잠시 후 다시 시도해 주세요.", HttpStatus.SERVICE_UNAVAILABLE);
        }
    }

    public static final class RateLimitedException extends AssemblyException {
        public RateLimitedException() {
            super("요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.", HttpStatus.TOO_MANY_REQUESTS);
        }
    }

    public static final class TaxiPotNotFoundException extends AssemblyException {
        public TaxiPotNotFoundException() {
            super("택시팟을 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
        }
    }

    public static final class TaxiPotAlreadyMatchedException extends AssemblyException {
        public TaxiPotAlreadyMatchedException() {
            super("이미 매칭이 끝난 택시팟입니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class TaxiPotClosedException extends AssemblyException {
        public TaxiPotClosedException() {
            super("취소되거나 종료된 택시팟입니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class AlreadyInTaxiPotException extends AssemblyException {
        public AlreadyInTaxiPotException() {
            super("이 방향으로 이미 진행 중인 택시팟이 있습니다.", HttpStatus.CONFLICT);
        }
    }

    public static final class VerificationInUseException extends AssemblyException {
        public VerificationInUseException() {
            super("진행 중인 택시팟이 있어 삭제할 수 없습니다. 매칭 전이면 택시팟을 먼저 취소하고, 매칭됐으면 두잉 운영팀에 문의해 주세요.",
                    HttpStatus.CONFLICT);
        }
    }

    public static final class MatchedTaxiPotCancelException extends AssemblyException {
        public MatchedTaxiPotCancelException() {
            super("매칭된 뒤에는 취소할 수 없습니다. 문제가 있으면 두잉 운영팀에 문의해 주세요.", HttpStatus.CONFLICT);
        }
    }

    public static final class InvalidDepartureException extends AssemblyException {
        public InvalidDepartureException() {
            super("탄 시각은 최근 7일 안의 지난 시각으로 입력해 주세요.", HttpStatus.BAD_REQUEST);
        }
    }

    public static final class QuorumChangedException extends AssemblyException {
        public QuorumChangedException() {
            super("다른 관리자가 먼저 정족수를 바꿨습니다. 지금 값을 확인해 주세요.", HttpStatus.CONFLICT);
        }
    }

    public static final class ContentNotFoundException extends AssemblyException {
        public ContentNotFoundException() {
            super("항목을 찾을 수 없습니다.", HttpStatus.NOT_FOUND);
        }
    }
}
