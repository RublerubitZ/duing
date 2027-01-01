package com.duing.domain.fee.api;

import com.duing.domain.fee.controller.dto.request.ApproveMatchRequest;
import com.duing.domain.fee.controller.dto.request.SyncBankTransactionsRequest;
import com.duing.domain.fee.controller.dto.response.BankMatchingStatusResponse;
import com.duing.domain.fee.controller.dto.response.BankTransactionResponse;
import com.duing.domain.fee.controller.dto.response.SyncResultResponse;
import com.duing.domain.fee.entity.MatchStatus;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import com.duing.global.response.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "회비 거래 관리 (운영진)", description = "LEADER/OFFICER BANK 거래 동기화·검토")
@SecurityRequirement(name = "BearerAuth")
public interface LeaderBankTransactionApi {

    @Operation(summary = "BANK 자동매칭 사용 가능 여부 조회 (LEADER/OFFICER)",
            description = "동아리가 BANK 자동매칭(거래 동기화)을 사용할 수 있는 상태인지 반환한다. 동기화 가드와 동일한 "
                    + "기준(설정 사용 가능 + 지원 은행 계좌)으로 판정하며, 프론트는 이 값으로 거래 동기화 노출 여부를 사전에 결정한다.")
    @GetMapping("/leader/clubs/{clubId}/bank-matching")
    ResponseEntity<ApiResponse<BankMatchingStatusResponse>> matchingStatus(
            @PathVariable Long clubId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "BANK 거래 동기화 (LEADER/OFFICER)",
            description = "계좌 비밀번호와 주민등록번호 앞 6자리로 BANK API 를 호출해 기간 내 거래를 멱등 적재한다. "
                    + "조회 기간은 마지막 적재 거래 전날과 14일 전 가운데 이른 날부터 오늘까지이고 오늘 포함 최대 31일이다. "
                    + "마지막 거래일이 그보다 앞이면, 마지막 거래일과 은행 응답을 끝까지 읽은 마지막 동기화일 가운데 늦은 날이 조회 시작보다 앞일 때 "
                    + "그날부터 조회 시작 전날까지를 이번 동기화에서 확인하지 못한 기간 missedFrom~missedTo(KST 날짜)로 돌려주고, 없으면 둘 다 null 이다. "
                    + "마지막 동기화일은 이 기간을 되풀이해 알리지 않는 데만 쓰고 조회 기간에는 쓰지 않으며, 자동매칭을 끄면 지워진다. "
                    + "그 동기화가 거래를 적재했거나, 은행 응답을 끝까지 읽고 자동매칭까지 마쳐 마지막 동기화로 기억되면 "
                    + "다음 동기화는 같은 기간을 다시 돌려주지 않는다. 적재한 거래가 없고 기억도 남지 않았으면"
                    + "(적재 롤백, 응답을 끝까지 읽지 못함, 기억 기록 실패, 그 뒤 자동매칭을 껐다 켬) 다시 돌려준다. "
                    + "14일보다 오래된 입금과 직전 마지막 적재 거래보다 앞선(같은 시각 포함) 새 입금은 자동매칭하지 않고 검토 대기로 둔다. "
                    + "KB 입금은 입금자명이 있으면 이름이 같은 후보가 정확히 1건일 때만 자동매칭한다. "
                    + "거래 시각 이후(시각이 없는 거래는 그날 0시부터) 기록한 같은 금액의 수기 납부가 정정되지 않고 남아 있으면"
                    + "(KB 입금자명이 있으면 같은 이름의 회원이 낸 것만) 검토 대기로 둔다. "
                    + "거래 상대는 100자까지만, NUL 문자는 빼고 저장하며, 그래도 저장하지 못하는 거래가 있으면 아무것도 적재하지 않고 500 으로 답한다. "
                    + "인증정보는 API 호출에만 쓰고 저장하지 않는다.")
    @PostMapping("/leader/clubs/{clubId}/bank-transactions/sync")
    ResponseEntity<ApiResponse<SyncResultResponse>> sync(
            @PathVariable Long clubId,
            @Valid @RequestBody SyncBankTransactionsRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "거래 검토 큐 조회 (LEADER/OFFICER)",
            description = "거래를 매칭 상태별로 최신순 페이지 조회한다. status 를 여러 개 주면 한 목록으로 합쳐 나눈다. PENDING 입금에는 잔액이 입금액과 일치하는 후보 청구를 "
                    + "마감일 오름차순으로 동봉한다.")
    @GetMapping("/leader/clubs/{clubId}/bank-transactions")
    ResponseEntity<ApiResponse<PageResponse<BankTransactionResponse>>> list(
            @PathVariable Long clubId,
            @RequestParam(defaultValue = "PENDING") List<MatchStatus> status,
            Pageable pageable,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "거래 승인 — 수동 매칭 (LEADER/OFFICER)",
            description = "PENDING 입금을 후보 청구 1건에 수동 매칭한다. 거래는 MANUAL_MATCHED 로 전이되고 "
                    + "TRANSFER 납부가 생성되며 청구 상태가 재산출된다.")
    @PostMapping("/leader/clubs/{clubId}/bank-transactions/{txId}/approve")
    ResponseEntity<ApiResponse<Void>> approve(
            @PathVariable Long clubId,
            @PathVariable Long txId,
            @Valid @RequestBody ApproveMatchRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "거래 무시 (LEADER/OFFICER)",
            description = "PENDING 입금을 회비와 무관한 거래로 표시한다(IGNORED).")
    @PostMapping("/leader/clubs/{clubId}/bank-transactions/{txId}/ignore")
    ResponseEntity<ApiResponse<Void>> ignore(
            @PathVariable Long clubId,
            @PathVariable Long txId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "거래 매칭취소 (LEADER/OFFICER)",
            description = "이미 매칭된 거래의 매칭을 해제한다. 연결된 납부를 VOID 하고 청구 상태를 복귀시키며 "
                    + "거래를 다시 PENDING 으로 되돌린다.")
    @PostMapping("/leader/clubs/{clubId}/bank-transactions/{txId}/unmatch")
    ResponseEntity<ApiResponse<Void>> unmatch(
            @PathVariable Long clubId,
            @PathVariable Long txId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
