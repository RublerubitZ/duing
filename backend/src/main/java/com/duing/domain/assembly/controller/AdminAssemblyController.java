package com.duing.domain.assembly.controller;

import com.duing.domain.assembly.api.AdminAssemblyApi;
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
import com.duing.domain.assembly.service.AssemblyContentService;
import com.duing.domain.assembly.service.AssemblyTaxiService;
import com.duing.domain.assembly.service.AssemblyVerificationService;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyQuery;
import com.duing.domain.assembly.service.dto.query.AdminAssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyPhotoQuery;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import com.duing.global.response.PageResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class AdminAssemblyController implements AdminAssemblyApi {

    private final AssemblyContentService contentService;
    private final AssemblyVerificationService verificationService;
    private final AssemblyTaxiService taxiService;

    @Override
    public ResponseEntity<ApiResponse<AdminAssemblyQuery>> getAssembly() {
        return ResponseEntity.ok(ApiResponse.success(contentService.getAdmin()));
    }

    @Override
    public ResponseEntity<Void> updateInfo(UpdateAssemblyInfoRequest request) {
        contentService.updateInfo(request.toCommand());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> updateQuorum(UpdateAssemblyQuorumRequest request, UserPrincipal currentUser) {
        contentService.updateQuorum(request.toCommand(currentUser.id()));
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> updateSponsorship(UpdateAssemblySponsorshipRequest request) {
        contentService.updateSponsorship(request.toCommand());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<Long>> createPrepaid(SaveAssemblyPrepaidRequest request) {
        Long createdId = contentService.createPrepaid(request.toCommand());
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(createdId));
    }

    @Override
    public ResponseEntity<Void> updatePrepaid(Long prepaidId, SaveAssemblyPrepaidRequest request) {
        contentService.updatePrepaid(prepaidId, request.toCommand());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> deletePrepaid(Long prepaidId) {
        contentService.deletePrepaid(prepaidId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<Long>> createPost(CreateAssemblyPostRequest request) {
        Long createdId = contentService.createPost(request.type(), request.title(), request.body(), request.visible());
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(createdId));
    }

    @Override
    public ResponseEntity<Void> updatePost(Long postId, UpdateAssemblyPostRequest request) {
        contentService.updatePost(postId, request.title(), request.body(), request.visible());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> deletePost(Long postId) {
        contentService.deletePost(postId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<Long>> createDonation(SaveAssemblyDonationRequest request) {
        Long createdId = contentService.createDonation(request.toCommand());
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(createdId));
    }

    @Override
    public ResponseEntity<Void> updateDonation(Long donationId, SaveAssemblyDonationRequest request) {
        contentService.updateDonation(donationId, request.toCommand());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> changeDonationStatus(Long donationId, ChangeAssemblyDonationStatusRequest request) {
        contentService.changeDonationStatus(donationId, request.status());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> deleteDonation(Long donationId) {
        contentService.deleteDonation(donationId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<PageResponse<AdminAssemblyVerificationQuery>>> listVerifications(AssemblyVerificationStatus status, int page, int size) {
        return ResponseEntity.ok(ApiResponse.success(PageResponse.from(verificationService.list(status, page, size))));
    }

    @Override
    public ResponseEntity<byte[]> getPhoto(Long verificationId, AssemblyPhotoKind kind, UserPrincipal currentUser) {
        AssemblyPhotoQuery photo = verificationService.getPhoto(verificationId, kind, currentUser.id());
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.contentType()))
                .cacheControl(CacheControl.noStore())
                .body(photo.content());
    }

    @Override
    public ResponseEntity<Void> approveVerification(Long verificationId, UserPrincipal currentUser) {
        verificationService.approve(verificationId, currentUser.id());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> rejectVerification(Long verificationId, RejectAssemblyVerificationRequest request, UserPrincipal currentUser) {
        verificationService.reject(verificationId, currentUser.id(), request.reason());
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<PageResponse<AdminTaxiPotQuery>>> listTaxiPots(AssemblyTaxiPotStatus status, int page, int size) {
        return ResponseEntity.ok(ApiResponse.success(PageResponse.from(taxiService.listForAdmin(status, page, size))));
    }

    @Override
    public ResponseEntity<Void> closeTaxiPot(Long potId, CloseTaxiPotRequest request) {
        taxiService.close(potId, request.reason());
        return ResponseEntity.noContent().build();
    }
}
