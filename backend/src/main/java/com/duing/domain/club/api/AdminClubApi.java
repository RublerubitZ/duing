package com.duing.domain.club.api;

import com.duing.domain.club.controller.dto.request.AdminUpdateClubRequest;
import com.duing.domain.club.controller.dto.request.CloseClubRequest;
import com.duing.domain.club.controller.dto.request.CreateClubRequest;
import com.duing.domain.club.controller.dto.request.UpdateClubCentralClubRequest;
import com.duing.domain.club.controller.dto.request.UpdateClubFacilitySecuredTimeTargetRequest;
import com.duing.domain.club.controller.dto.request.UpdateClubStatusRequest;
import com.duing.domain.club.controller.dto.response.AdminClubPendingCleanupResponse;
import com.duing.domain.club.controller.dto.response.AdminClubSummaryResponse;
import com.duing.domain.club.controller.dto.response.ClubDetailResponse;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.service.dto.query.AdminClubSignal;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import com.duing.global.response.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.Pageable;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "동아리(총동연)", description = "총동연 전용 동아리 관리 API")
@SecurityRequirement(name = "BearerAuth")
public interface AdminClubApi {

    @Operation(summary = "동아리 목록 조회 (ADMIN)",
            description = "모든 상태(PENDING_APPROVAL/ACTIVE/INACTIVE) 동아리를 조회한다. status 미지정 시 전체 반환. 응답에 leader 정보 포함. "
                    + "운영 중단(INACTIVE) 행에는 남은 미결 건수(undecidedApplicationCount — 제출·보류·면접 대기 지원서, "
                    + "pendingJoinRequestCount — 대기 가입 신청)를 싣고, 다른 상태 행은 두 값이 null 이다. "
                    + "signal 을 보내면 모든 행의 signalDetail 이 객체다 — operatorsLastActiveAt(운영진 세션·로그인 중 늦은 시각, 기록 없으면 null), "
                    + "resultWaiting(signal=RESULT_WAITING — 가장 오래된 신호 모집 id·제목·끝난 날, 신호 모집 수, 결과 미확정 지원 합), "
                    + "joinRequestWaiting(signal=JOIN_REQUEST_WAITING — 대기 신청 전부의 수, 가장 오래된 신청 시각). "
                    + "신호와 무관한 하위 레코드는 null 이고(NO_RECORD·OPERATOR_INACTIVE 는 둘 다 null), "
                    + "행 조회와 재료 조회 사이에 처리돼 재료가 없으면 그 하위 레코드도 null 이다. "
                    + "운영진 마지막 접속(operatorsLastActiveAt)은 판정과 다른 문장으로 읽어, 그 사이 접속이 생기면 "
                    + "signal=OPERATOR_INACTIVE 행에 30일 안의 시각이 보일 수 있다. signal 을 보내지 않으면 signalDetail 은 null 이다. "
                    + "학생이 등록 신청한 동아리 행은 registration 이 { memberCount }(신청 당시 회원 수)이고, "
                    + "총동연이 직접 만든 동아리는 null 이다(상태와 무관).")
    @GetMapping("/admin/clubs")
    ResponseEntity<ApiResponse<PageResponse<AdminClubSummaryResponse>>> getAdminClubs(
            @Parameter(description = "상태 필터 (미지정 시 전체)") @RequestParam(required = false) ClubStatus status,
            @Parameter(description = "카테고리 필터") @RequestParam(required = false) ClubCategory category,
            @Parameter(description = "분류 필터") @RequestParam(required = false) String division,
            @Parameter(description = "이름/소개/태그/학과 키워드") @RequestParam(required = false) String keyword,
            @Parameter(description = "true 면 정리할 남은 미결(결과 미정 지원서·대기 가입 신청)이 있는 운영 중단 동아리만 반환한다. "
                    + "status 와 함께 오면 둘 다 건다(다른 상태를 고르면 빈 결과)")
            @RequestParam(defaultValue = "false") boolean needsPendingCleanup,
            @Parameter(description = "신호 필터(값은 AdminClubSignal). 운영 중(ACTIVE) 조건을 품고, status·needsPendingCleanup·category·division·keyword 와 "
                    + "함께 오면 모두 건다(AND — 다른 상태나 미결 정리 필요와 함께면 빈 결과). 대문자 값만 받는다(모르는 값·소문자는 400), "
                    + "빈 값(signal=)은 신호 없음과 같다. RESULT_WAITING 은 판정·재료 모두 지원자 목록과 같은 기준이라 "
                    + "탈퇴한 지원자의 지원서는 세지 않는다. 정렬은 그대로 이름순이다.")
            @RequestParam(required = false) AdminClubSignal signal,
            @Parameter(hidden = true) Pageable pageable
    );

    @Operation(summary = "동아리 단건 조회 (ADMIN)",
            description = "상태 무관 동아리 상세 조회. 공개 GET /clubs/{clubId} 와 응답 형태가 동일하지만, ADMIN 권한 가드 하에 PENDING_APPROVAL/REJECTED/INACTIVE 동아리도 조회 가능하다. "
                    + "총동연 조회이므로 대표 연락처(contactPhone)는 공개 범위와 무관하게 항상 노출된다.")
    @GetMapping("/admin/clubs/{clubId}")
    ResponseEntity<ApiResponse<ClubDetailResponse>> getAdminClub(
            @PathVariable Long clubId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser);

    @Operation(summary = "동아리 정보 수정 (ADMIN)",
            description = "총동연이 임의 동아리의 프로필을 부분 수정한다. 리더 요청과 달리 동아리명·카테고리·분과·단과대학(잠금 필드)까지 수정할 수 있다. "
                    + "null/미포함 필드는 변경되지 않고, 조회 가능한 모든 상태의 동아리를 수정할 수 있다.")
    @PatchMapping("/admin/clubs/{clubId}")
    ResponseEntity<ApiResponse<ClubDetailResponse>> updateClub(
            @PathVariable Long clubId,
            @Valid @RequestBody AdminUpdateClubRequest adminUpdateClubRequest,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "동아리 생성", description = "총동연이 신규 동아리를 등록한다. 기본 상태는 PENDING_APPROVAL.")
    @PostMapping("/admin/clubs")
    ResponseEntity<ApiResponse<Long>> createClub(@Valid @RequestBody CreateClubRequest createClubRequest);

    @Operation(summary = "동아리 상태 변경", description = "운영 상태 변경. REJECTED 전이 시 rejectionReason 필수.")
    @PatchMapping("/admin/clubs/{clubId}/status")
    ResponseEntity<ApiResponse<Void>> updateClubStatus(
            @PathVariable Long clubId,
            @Valid @RequestBody UpdateClubStatusRequest updateClubStatusRequest,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "중앙동아리 토글", description = "ADMIN 이 동아리의 중앙동아리 여부를 변경한다.")
    @PatchMapping("/admin/clubs/{clubId}/central-club")
    ResponseEntity<ApiResponse<Void>> updateClubCentralClub(
            @PathVariable Long clubId,
            @Valid @RequestBody UpdateClubCentralClubRequest updateClubCentralClubRequest
    );

    @Operation(summary = "기본 확보 시간 대상 토글",
            description = "ADMIN 이 동아리의 시설 기본 확보 시간 대상 여부를 변경한다. ON 인 동아리의 시설 크롤 예약은 "
                    + "조회 시점에 BASIC_SECURED_TIME 으로 자동 분류되어 예약 차단에서 제외된다"
                    + "(다른 동아리가 그 시간대를 신청·승인받을 수 있다, 변경 시 감사 기록). "
                    + "승인 전(승인 대기·거절) 동아리는 켜 두어도 승인된 뒤부터 적용된다.")
    @PatchMapping("/admin/clubs/{clubId}/facility-secured-time-target")
    ResponseEntity<ApiResponse<Void>> updateClubFacilitySecuredTimeTarget(
            @PathVariable Long clubId,
            @Valid @RequestBody UpdateClubFacilitySecuredTimeTargetRequest updateClubFacilitySecuredTimeTargetRequest,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "동아리 폐쇄",
            description = "운영 중단(INACTIVE) 또는 거절(REJECTED) 동아리를 폐쇄(soft-delete)하고 진행 중인 모집·지원·면접·인증·홍보·멤버십·이벤트·즐겨찾기를 자동 종료한다. "
                    + "요청 본문은 생략 가능하며, 생략하거나 폐쇄 사유가 비어 있으면 기본 사유로 처리된다.")
    @PostMapping("/admin/clubs/{clubId}/close")
    ResponseEntity<ApiResponse<Void>> closeClub(
            @PathVariable Long clubId,
            @Valid @RequestBody(required = false) CloseClubRequest closeClubRequest,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "운영 중단 동아리 남은 미결 정리",
            description = "운영 중단(INACTIVE) 동아리의 결과 미정 지원서(제출·보류·면접 대기 — 마감 모집 포함)를 불합격으로, "
                    + "대기 중 가입 신청을 거절(사유 '동아리 운영 중단')로 한 번에 정리하고 실제 처리 건수를 돌려준다. "
                    + "알림은 보내지 않고 면접 라운드·일정은 그대로 둔다. 운영 중단이 아니면 409, 없거나 폐쇄된 동아리는 404.")
    @PostMapping("/admin/clubs/{clubId}/pending-cleanup")
    ResponseEntity<ApiResponse<AdminClubPendingCleanupResponse>> cleanupPendingItems(
            @PathVariable Long clubId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
