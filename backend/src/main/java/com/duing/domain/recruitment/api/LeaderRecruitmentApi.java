package com.duing.domain.recruitment.api;

import com.duing.domain.recruitment.controller.dto.request.CreateRecruitmentAiDraftRequest;
import com.duing.domain.recruitment.controller.dto.request.CreateRecruitmentRequest;
import com.duing.domain.recruitment.controller.dto.request.UpdateRecruitmentRequest;
import com.duing.domain.recruitment.controller.dto.response.RecruitmentAiDraftResponse;
import com.duing.domain.recruitment.controller.dto.response.RecruitmentClosedViaResponse;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

@Tag(name = "모집 공고(동아리장)", description = "동아리장 전용 모집 공고 관리 API")
@SecurityRequirement(name = "BearerAuth")
public interface LeaderRecruitmentApi {

    @Operation(summary = "모집 공고 생성", description = "본인이 운영진(LEADER/OFFICER)인 동아리에만 등록 가능. "
            + "단 targetRole=OFFICER(운영진 대상) 모집은 동아리장만 생성할 수 있다. "
            + "질문 목록을 함께 전송하면 RecruitmentForm 도 함께 생성된다. "
            + "모집 시작일·종료일은 2000-01-01 ~ 2100-12-31 사이여야 하며, 벗어나면 400 반환.")
    @PostMapping("/leader/clubs/{clubId}/recruitments")
    ResponseEntity<ApiResponse<Long>> createRecruitment(
            @PathVariable Long clubId,
            @Valid @RequestBody CreateRecruitmentRequest createRecruitmentRequest,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "AI 모집 초안 생성", description = "동아리 공개 정보로 안내문과 지원서 질문 초안을 만든다. 저장하지 않는다. "
            + "권한은 모집 공고 생성과 같다. 동아리마다 하루 3회(09:00 KST 초기화)이며, 응답까지 최대 약 30초 걸린다. "
            + "꺼짐 503(AI_DRAFT_DISABLED), 동아리 횟수 초과 429(AI_DRAFT_CLUB_LIMIT), "
            + "전체 횟수 소진 503(AI_DRAFT_QUOTA_EXHAUSTED), 생성 실패 502(AI_DRAFT_FAILED).")
    @PostMapping("/leader/clubs/{clubId}/recruitments/ai-draft")
    ResponseEntity<ApiResponse<RecruitmentAiDraftResponse>> createRecruitmentAiDraft(
            @PathVariable Long clubId,
            @Valid @RequestBody CreateRecruitmentAiDraftRequest createAiDraftRequest,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "동아리 모집 마감 경로 목록", description = "운영진 화면의 마감 경로 표기용(#1583). "
            + "경로가 기록된 모집만 [{recruitmentId, closedVia}] 로 모집 id 오름차순 반환한다 — 진행 중·V141 이전 마감·삭제 모집은 빠진다. "
            + "closedVia 는 MANAGER·ADMIN_FORCE·AUTO·NEW_RECRUITMENT·CLUB_DEACTIVATION·CLUB_CLOSURE. 마감한 사람은 싣지 않는다. "
            + "운영진(LEADER/OFFICER)만, 동아리가 ACTIVE 가 아니면 403.")
    @GetMapping("/leader/clubs/{clubId}/recruitments/closed-via")
    ResponseEntity<ApiResponse<List<RecruitmentClosedViaResponse>>> getRecruitmentClosedVia(
            @PathVariable Long clubId,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "모집 공고 수정", description = "null 이 아닌 필드만 부분 갱신된다. applicationMode·externalFormUrl·targetRole 은 변경 불가. 이미 마감된 공고 수정 시 409 반환. "
            + "바꾸는 시작일·종료일이 2000-01-01 ~ 2100-12-31 밖이면 400 반환(저장된 값과 같은 날짜를 다시 보내는 것은 허용). "
            + "면접을 켜 둔 모집에서 끄려는데 취소하지 않은 면접 라운드가 있으면 409 반환.")
    @PatchMapping("/leader/recruitments/{recruitmentId}")
    ResponseEntity<Void> updateRecruitment(
            @PathVariable Long recruitmentId,
            @Valid @RequestBody UpdateRecruitmentRequest updateRecruitmentRequest,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "모집 공고 수동 마감", description = "OPEN 상태의 모집 공고를 즉시 마감한다. 이미 마감된 공고에 호출하면 409 반환.")
    @PatchMapping("/leader/recruitments/{recruitmentId}/close")
    ResponseEntity<Void> closeRecruitment(
            @PathVariable Long recruitmentId,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "상시모집 접수 마감", description = "상시모집(endDate 없음)의 종료일을 어제로 확정해 신규 지원 접수만 즉시 중단한다. "
            + "status 는 OPEN 을 유지하므로 기존 지원자 심사·면접은 계속 가능하다. 상시모집이 아니면 400, "
            + "시작일이 지나지 않았으면(당일 포함) 400 — 시작일 다음 날부터 가능, 이미 마감(CLOSED)된 공고면 409 반환. 운영진(LEADER/OFFICER) 권한 필요.")
    @PatchMapping("/leader/recruitments/{recruitmentId}/stop-intake")
    ResponseEntity<Void> stopRecruitmentIntake(
            @PathVariable Long recruitmentId,
            @AuthenticationPrincipal UserPrincipal currentUser
    );

    @Operation(summary = "모집 공고 삭제", description = "지원자가 없는 모집 공고만 삭제할 수 있다. 지원자가 1명이라도 있으면 409 — 진행 중 공고는 마감을 사용한다."
            + " 처리되지 않은 가입 요청이 남아 있어도 409 이며, 삭제되는 모집의 활성 가입 링크는 같은 트랜잭션에서 폐기된다. 운영진(LEADER/OFFICER) 권한 필요.")
    @DeleteMapping("/leader/recruitments/{recruitmentId}")
    ResponseEntity<Void> deleteRecruitment(
            @PathVariable Long recruitmentId,
            @AuthenticationPrincipal UserPrincipal currentUser
    );
}
