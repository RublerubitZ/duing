package com.duing.domain.application.api;

import com.duing.domain.application.controller.dto.request.BulkUpdateApplicationStatusRequest;
import com.duing.domain.application.controller.dto.request.UpdateApplicationStatusRequest;
import com.duing.domain.application.controller.dto.response.ApplicantDetailResponse;
import com.duing.domain.application.controller.dto.response.ApplicantNeighborsResponse;
import com.duing.domain.application.controller.dto.response.ApplicantPhoneResponse;
import com.duing.domain.application.controller.dto.response.ApplicantResponse;
import com.duing.domain.application.controller.dto.response.BulkUpdateApplicationStatusResponse;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.user.entity.College;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "지원자(동아리장)", description = "동아리장 전용 지원자 관리")
@SecurityRequirement(name = "BearerAuth")
public interface LeaderApplicationApi {

    @Operation(
            summary = "지원자 목록 조회",
            description = "본인이 동아리장인 모집 공고의 지원자를 최근 제출 순(desc) 으로 반환한다. "
                    + "옵셔널 필터: status, college (단과대), q (이름·학번·학과명 부분일치 OR), "
                    + "submittedFrom·submittedTo (LocalDate, half-open: submittedTo 당일 23:59 까지 포함). "
                    + "submittedFrom > submittedTo 시 400."
    )
    @GetMapping("/leader/recruitments/{recruitmentId}/applications")
    ResponseEntity<ApiResponse<List<ApplicantResponse>>> getApplicants(
            @PathVariable Long recruitmentId,
            @Parameter(description = "지원 상태 필터 (SUBMITTED | ON_HOLD | INTERVIEW_PENDING | ACCEPTED | REJECTED)", example = "ON_HOLD")
            @RequestParam(required = false) ApplicationStatus status,
            @Parameter(description = "단과대 필터", example = "ENGINEERING")
            @RequestParam(required = false) College college,
            @Parameter(description = "이름·학번·학과명 부분일치(OR), 대소문자 무시", example = "홍길동")
            @RequestParam(required = false) String q,
            @Parameter(description = "제출일 시작 (inclusive, yyyy-MM-dd)", example = "2026-05-01")
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate submittedFrom,
            @Parameter(description = "제출일 종료 (inclusive, yyyy-MM-dd)", example = "2026-05-31")
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate submittedTo,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "지원자 답변 상세 조회", description = "운영진이 지원자 모달에서 답변·신원·면접 정보를 한 번에 조회한다.")
    @GetMapping("/leader/applications/{applicationId}")
    ResponseEntity<ApiResponse<ApplicantDetailResponse>> getApplicantDetail(
            @PathVariable Long applicationId,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "지원자 원본 연락처 조회",
            description = "운영진(LEADER/OFFICER) 전용. 상세 응답은 마스킹(phoneMasked)만 싣고 원본은 이 API 로만 반환한다. "
                    + "조회 사실(조회자·대상·시각)을 club_audit_event(APPLICANT_PHONE_VIEWED)에 남기며 응답은 캐시하지 않는다(no-store). "
                    + "운영진이 아니면 403, 없는 지원서면 404.")
    @GetMapping("/leader/applications/{applicationId}/phone")
    ResponseEntity<ApiResponse<ApplicantPhoneResponse>> getApplicantPhone(
            @PathVariable Long applicationId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "지원자 상태 변경", description = "허용된 전이(보류 ON_HOLD·면접 대상 INTERVIEW_PENDING·합격 ACCEPTED·불합격 REJECTED)로만 바꿀 수 있다. SUBMITTED 로 되돌릴 수 없다. 운영진 대상(targetRole=OFFICER) 모집의 합격 처리는 동아리 회장만 할 수 있다. 결과(합격·불합격)를 정하면 그 지원은 진행 중 면접 라운드에서 빠지고 그 라운드의 가능 시간 응답·초안 배정이 지워진다(확정된 라운드는 그대로). 탈퇴한 지원자의 지원서는 없는 지원서와 같이 404 다.")
    @PatchMapping("/leader/applications/{applicationId}/status")
    ResponseEntity<ApiResponse<Void>> updateStatus(
            @PathVariable Long applicationId,
            @Valid @RequestBody UpdateApplicationStatusRequest updateApplicationStatusRequest,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "지원자 상태 일괄 변경",
            description = "N건의 지원서를 동일 status 로 일괄 전환한다. 규칙에 막히거나 다른 처리와 겹친 건은 그 건만 실패하고 나머지는 저장되며, 실패 사유는 응답의 failures 배열에 담겨 돌아온다. 서버 오류가 나면 아무것도 저장하지 않고 전 건을 failures 로 돌려준다. 운영진 대상 모집의 합격 처리는 동아리 회장만 할 수 있어, 회장이 아니면 해당 건이 failures 로 떨어진다. 결과(합격·불합격)를 정한 지원은 진행 중 면접 라운드에서 빠지고 그 라운드의 가능 시간 응답·초안 배정이 지워진다(확정된 라운드는 그대로). 탈퇴한 지원자의 지원서는 없는 지원서와 같은 일반 사유로 그 건만 failures 에 담긴다.")
    @PatchMapping("/leader/applications/bulk-status")
    ResponseEntity<ApiResponse<BulkUpdateApplicationStatusResponse>> bulkUpdateStatus(
            @Valid @RequestBody BulkUpdateApplicationStatusRequest bulkUpdateApplicationStatusRequest,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(
            summary = "지원자 이웃(prev/next) 조회",
            description = "운영진 상세 페이지의 이전/다음 지원자 이동용. "
                    + "동일 필터 컨텍스트에서 createdAt desc 정렬 기준 이웃을 반환한다. "
                    + "prev = 더 최근 (UI 상 위쪽), next = 더 오래된 (UI 상 아래쪽). "
                    + "해당 방향 이웃이 없으면 null."
    )
    @GetMapping("/leader/recruitments/{recruitmentId}/applications/{applicationId}/neighbors")
    ResponseEntity<ApiResponse<ApplicantNeighborsResponse>> getApplicantNeighbors(
            @PathVariable Long recruitmentId,
            @PathVariable Long applicationId,
            @Parameter(description = "지원 상태 필터 (SUBMITTED | ON_HOLD | INTERVIEW_PENDING | ACCEPTED | REJECTED)", example = "ON_HOLD")
            @RequestParam(required = false) ApplicationStatus status,
            @Parameter(description = "단과대 필터", example = "ENGINEERING")
            @RequestParam(required = false) College college,
            @Parameter(description = "이름·학번·학과명 부분일치(OR), 대소문자 무시", example = "홍길동")
            @RequestParam(required = false) String q,
            @Parameter(description = "제출일 시작 (inclusive, yyyy-MM-dd)", example = "2026-05-01")
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate submittedFrom,
            @Parameter(description = "제출일 종료 (inclusive, yyyy-MM-dd)", example = "2026-05-31")
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate submittedTo,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
