package com.duing.domain.fee.exception;

import com.duing.global.exception.ApplicationException;
import org.springframework.http.HttpStatus;

/**
 * BANK 자동매칭 설정 관련 예외의 부모. ADMIN 의 허용/해제 적격성 검증과
 * 다른 도메인(청구·정산)의 자동매칭 사용 가능 여부 검증에서 함께 쓴다.
 */
public class BankMatchingException extends ApplicationException {

    protected BankMatchingException(String message, HttpStatus status) {
        super(message, status);
    }

    /** 회비 계좌가 없는 동아리에 자동매칭을 켜려 한 경우. 계좌 등록이 선행 조건이다. */
    public static class FeeAccountRequiredException extends BankMatchingException {
        private static final String MESSAGE = "회비 계좌를 먼저 등록해야 BANK 자동매칭을 사용할 수 있습니다.";

        public FeeAccountRequiredException() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    /** 자동매칭이 켜져 있지 않거나 사용 불가 상태인 동아리에 자동매칭 동작을 요청한 경우. */
    public static class BankMatchingNotEnabledException extends BankMatchingException {
        private static final String MESSAGE = "이 동아리는 BANK 자동매칭을 사용할 수 없습니다.";

        public BankMatchingNotEnabledException() {
            super(MESSAGE, HttpStatus.FORBIDDEN);
        }
    }

    /**
     * 저장된 회비 계좌 암호문을 복호화하지 못해(키 회전·AAD 불일치·암호문 손상) 자동매칭 등록/해제를
     * 진행할 수 없는 경우. 불투명한 500 대신 처리 불가(422)로 매핑한다.
     * 암호·평문·키 등 어떤 세부정보도 메시지에 싣지 않는다.
     */
    public static class AccountDecryptFailedException extends BankMatchingException {
        private static final String MESSAGE = "회비 계좌 복호화에 실패했습니다. 계좌를 다시 등록해 주세요.";

        public AccountDecryptFailedException() {
            super(MESSAGE, HttpStatus.UNPROCESSABLE_ENTITY);
        }
    }

    /**
     * 은행이 준 거래를 저장하지 못한 경우. 은행 조회는 이미 성공해 운영진의 입력 탓이 아니고 다시 시도해도 풀리지 않는다.
     * 문구가 동기화 창의 인증정보 입력칸 아래에 뜨므로 입력 문제가 아님을 밝힌다.
     */
    public static class TransactionNotStorableException extends BankMatchingException {
        private static final String MESSAGE = "은행에서 받은 거래 중 저장하지 못한 것이 있어 동기화하지 못했습니다. "
                + "입력한 비밀번호나 주민등록번호 문제가 아니니 총동아리연합회에 문의해주세요.";

        public TransactionNotStorableException() {
            super(MESSAGE, HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }

    /**
     * 매칭 시점에 잠근 청구의 잔액이 입금액과 더 이상 일치하지 않는 경우(동시 분할 납부로 잔액이 변동).
     * 자동 매칭은 진행하지 않고 검토 큐로 보내야 하므로 409 로 매핑한다.
     */
    public static class MatchAmountMismatchException extends BankMatchingException {
        private static final String MESSAGE = "입금 금액이 청구 잔액과 일치하지 않습니다.";

        public MatchAmountMismatchException() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    /** 매칭하려는 입금 거래를 동아리 범위에서 찾지 못한 경우(잘못된 거래 id 또는 cross-club 접근). */
    public static class BankTransactionNotFoundException extends BankMatchingException {
        private static final String MESSAGE = "입금 거래를 찾을 수 없습니다.";

        public BankTransactionNotFoundException() {
            super(MESSAGE, HttpStatus.NOT_FOUND);
        }
    }

    /**
     * 매칭 시점에 잠근 거래가 이미 매칭(AUTO/MANUAL)되었거나 무시(IGNORED)되어 더 이상 PENDING 이 아닌 경우.
     * 같은 거래를 두 청구로 동시 매칭할 때 거래 행 잠금으로 직렬화된 두 번째 호출이 여기로 떨어져
     * 한 입금이 두 청구에 이중 반영되는 것을 막는다.
     */
    public static class AlreadyMatchedException extends BankMatchingException {
        private static final String MESSAGE = "이미 매칭되었거나 처리된 거래입니다.";

        public AlreadyMatchedException() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }

    /**
     * 승인하려는 청구가 해당 입금의 매칭 후보(잔액=입금액·같은 동아리·미납)가 아닌 경우.
     * 잘못된 feeBillId·타 동아리 청구·잔액 불일치를 모두 잘못된 요청(400)으로 막는다.
     */
    public static class InvalidMatchCandidateException extends BankMatchingException {
        private static final String MESSAGE = "선택한 청구는 이 입금의 매칭 후보가 아닙니다.";

        public InvalidMatchCandidateException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST);
        }
    }

    /** 매칭되지 않은(PENDING/IGNORED) 거래에 매칭취소를 요청한 경우. 취소할 매칭이 없으므로 400 으로 막는다. */
    public static class NotMatchedException extends BankMatchingException {
        private static final String MESSAGE = "매칭된 거래만 매칭취소할 수 있습니다.";

        public NotMatchedException() {
            super(MESSAGE, HttpStatus.BAD_REQUEST);
        }
    }

    /**
     * 매칭 시점에 잠근 청구가 이미 취소(CANCELLED)된 경우. 후보 조회와 청구 잠금 획득 사이에 운영진이
     * 청구를 취소·커밋하면 잠금 후에야 드러난다. 취소된 청구에 활성 납부가 붙는 것을 막으려 409 로 거부한다.
     */
    public static class BillNotMatchableException extends BankMatchingException {
        private static final String MESSAGE = "취소된 청구에는 매칭할 수 없습니다.";

        public BillNotMatchableException() {
            super(MESSAGE, HttpStatus.CONFLICT);
        }
    }
}
