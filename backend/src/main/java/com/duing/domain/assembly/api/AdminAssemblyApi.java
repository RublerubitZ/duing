package com.duing.domain.assembly.api;

import com.duing.domain.assembly.controller.dto.request.ChangeAssemblyDonationStatusRequest;
import com.duing.domain.assembly.controller.dto.request.CloseTaxiPotRequest;
import com.duing.domain.assembly.controller.dto.request.CreateAssemblyPostRequest;
import com.duing.domain.assembly.controller.dto.request.RejectAssemblyVerificationRequest;
import com.duing.domain.assembly.controller.dto.request.SaveAssemblyDonationRequest;
import com.duing.domain.assembly.controller.dto.request.SaveAssemblyPrepaidRequest;
import com.duing.domain.assembly.controller.dto.request.UpdateAssemblyInfoRequest;
import com.duing.domain.assembly.controller.dto.request.UpdateAssemblyPostRequest;
import com.duing.domain.assembly.controller.dto.request.UpdateAssemblyQuorumRequest;
import com.duing.domain.assembly.controller.dto.request.UpdateAssemblySponsorshipRequest;
import com.duing.domain.assembly.entity.AssemblyTaxiPotStatus;
import com.duing.domain.assembly.entity.AssemblyPhotoKind;
import com.duing.domain.assembly.entity.AssemblyVerificationStatus;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyQuery;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotQuery;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import com.duing.global.response.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;

@Tag(name = "학생총회 (어드민)")
@SecurityRequirement(name = "BearerAuth")
public interface AdminAssemblyApi {

    @Operation(summary = "총회 전체 조회 (ADMIN)")
    @GetMapping("/admin/assembly")
    ResponseEntity<ApiResponse<AdminAssemblyQuery>> getAssembly();

    @Operation(summary = "총회 안내 수정 (ADMIN)")
    @PutMapping("/admin/assembly/info")
    ResponseEntity<Void> updateInfo(
            @Valid @RequestBody UpdateAssemblyInfoRequest request);

    @Operation(summary = "정족수 수정 — 보던 값과 다르면 409 (ADMIN)")
    @PutMapping("/admin/assembly/quorum")
    ResponseEntity<Void> updateQuorum(
            @Valid @RequestBody UpdateAssemblyQuorumRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser);

    @Operation(summary = "후원 현황 수정 (ADMIN)")
    @PutMapping("/admin/assembly/sponsorship")
    ResponseEntity<Void> updateSponsorship(
            @Valid @RequestBody UpdateAssemblySponsorshipRequest request);

    @Operation(summary = "선결제 등록 (ADMIN)")
    @PostMapping("/admin/assembly/prepaids")
    ResponseEntity<ApiResponse<Long>> createPrepaid(
            @Valid @RequestBody SaveAssemblyPrepaidRequest request);

    @Operation(summary = "선결제 수정 (ADMIN)")
    @PutMapping("/admin/assembly/prepaids/{prepaidId}")
    ResponseEntity<Void> updatePrepaid(
            @PathVariable Long prepaidId, @Valid @RequestBody SaveAssemblyPrepaidRequest request);

    @Operation(summary = "선결제 삭제 (ADMIN)")
    @DeleteMapping("/admin/assembly/prepaids/{prepaidId}")
    ResponseEntity<Void> deletePrepaid(
            @PathVariable Long prepaidId);

    @Operation(summary = "공지·FAQ 등록 (ADMIN)")
    @PostMapping("/admin/assembly/posts")
    ResponseEntity<ApiResponse<Long>> createPost(
            @Valid @RequestBody CreateAssemblyPostRequest request);

    @Operation(summary = "공지·FAQ 수정 (ADMIN)")
    @PutMapping("/admin/assembly/posts/{postId}")
    ResponseEntity<Void> updatePost(
            @PathVariable Long postId, @Valid @RequestBody UpdateAssemblyPostRequest request);

    @Operation(summary = "공지·FAQ 삭제 (ADMIN)")
    @DeleteMapping("/admin/assembly/posts/{postId}")
    ResponseEntity<Void> deletePost(
            @PathVariable Long postId);

    @Operation(summary = "후원 등록 (ADMIN)")
    @PostMapping("/admin/assembly/donations")
    ResponseEntity<ApiResponse<Long>> createDonation(
            @Valid @RequestBody SaveAssemblyDonationRequest request);

    @Operation(summary = "후원 수정 (ADMIN)")
    @PutMapping("/admin/assembly/donations/{donationId}")
    ResponseEntity<Void> updateDonation(
            @PathVariable Long donationId, @Valid @RequestBody SaveAssemblyDonationRequest request);

    @Operation(summary = "후원 상태만 변경 (ADMIN)")
    @PutMapping("/admin/assembly/donations/{donationId}/status")
    ResponseEntity<Void> changeDonationStatus(
            @PathVariable Long donationId, @Valid @RequestBody ChangeAssemblyDonationStatusRequest request);

    @Operation(summary = "후원 삭제 (ADMIN)")
    @DeleteMapping("/admin/assembly/donations/{donationId}")
    ResponseEntity<Void> deleteDonation(
            @PathVariable Long donationId);

    @Operation(summary = "재학생 인증 신청 목록 (ADMIN)")
    @GetMapping("/admin/assembly/verifications")
    ResponseEntity<ApiResponse<PageResponse<AdminAssemblyVerificationQuery>>> listVerifications(
            @RequestParam(required = false) AssemblyVerificationStatus status,
            @RequestParam(defaultValue = "0") @Min(0) int page, @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size);

    @Operation(summary = "학생증·영수증·총회 현장 사진 (ADMIN)")
    @GetMapping("/admin/assembly/verifications/{verificationId}/photos/{kind}")
    ResponseEntity<byte[]> getPhoto(
            @PathVariable Long verificationId, @PathVariable AssemblyPhotoKind kind,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser);

    @Operation(summary = "재학생 인증 승인 — 사진을 즉시 지운다 (ADMIN)")
    @PostMapping("/admin/assembly/verifications/{verificationId}/approve")
    ResponseEntity<Void> approveVerification(
            @PathVariable Long verificationId,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser);

    @Operation(summary = "재학생 인증 거절 — 사진을 즉시 지운다 (ADMIN)")
    @PostMapping("/admin/assembly/verifications/{verificationId}/reject")
    ResponseEntity<Void> rejectVerification(
            @PathVariable Long verificationId, @Valid @RequestBody RejectAssemblyVerificationRequest request,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser);

    @Operation(summary = "택시팟 목록 (ADMIN)")
    @GetMapping("/admin/assembly/taxi-pots")
    ResponseEntity<ApiResponse<PageResponse<AdminTaxiPotQuery>>> listTaxiPots(
            @RequestParam(required = false) AssemblyTaxiPotStatus status,
            @RequestParam(defaultValue = "0") @Min(0) int page, @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size);

    @Operation(summary = "택시팟 강제 종료 (ADMIN)")
    @PostMapping("/admin/assembly/taxi-pots/{potId}/close")
    ResponseEntity<Void> closeTaxiPot(
            @PathVariable Long potId, @Valid @RequestBody CloseTaxiPotRequest request);
}
