package com.duing.domain.assembly.controller;

import com.duing.domain.assembly.api.AssemblyApi;
import com.duing.domain.assembly.controller.dto.request.CreateTaxiPotRequest;
import com.duing.domain.assembly.controller.dto.request.RecoverAssemblyVerificationRequest;
import com.duing.domain.assembly.controller.dto.request.SponsorTaxiPotRequest;
import com.duing.domain.assembly.controller.dto.response.RequestedVerificationResponse;
import com.duing.domain.assembly.entity.AssemblyPhotoKind;
import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.entity.AssemblyTransport;
import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.service.AssemblyContentService;
import com.duing.domain.assembly.service.AssemblyTaxiService;
import com.duing.domain.assembly.service.AssemblyVerificationService;
import com.duing.domain.assembly.service.dto.command.AssemblyPhotoCommand;
import com.duing.domain.assembly.service.dto.command.RequestAssemblyVerificationCommand;
import com.duing.domain.assembly.service.dto.query.AssemblyOverviewQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.IssuedAssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.IssuedSponsorshipQuery;
import com.duing.domain.assembly.service.dto.query.MyTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.SponsorIntentQuery;
import com.duing.domain.assembly.service.dto.query.TaxiPotQuery;
import com.duing.global.file.FileUploadPolicy;
import com.duing.global.response.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class AssemblyController implements AssemblyApi {

    // 화면이 올리기 전에 줄여 보낸다. 사진을 DB 에 잠시 두므로 공용 업로드 한도(5MB)보다 작게 잡는다.
    private static final long MAX_PHOTO_BYTES = 512 * 1024;

    private final AssemblyContentService contentService;
    private final AssemblyVerificationService verificationService;
    private final AssemblyTaxiService taxiService;

    @Override
    public ResponseEntity<ApiResponse<AssemblyOverviewQuery>> getAssembly() {
        return ResponseEntity.ok(ApiResponse.success(contentService.getPublic()));
    }

    @Override
    public ResponseEntity<ApiResponse<RequestedVerificationResponse>> requestVerification(
            String name, String studentId, boolean consent, AssemblyRideDirection direction, AssemblyTransport transport,
            MultipartFile studentCardPhoto, MultipartFile receiptPhoto, MultipartFile venuePhoto,
            HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        if (!consent) {
            throw new AssemblyException.ConsentRequiredException();
        }
        if (name.isBlank() || name.trim().length() > 30) {
            throw new AssemblyException.InvalidApplicantException("이름은 1자 이상 30자 이하여야 합니다.");
        }
        if (!studentId.matches("\\d{8}")) {
            throw new AssemblyException.InvalidApplicantException("학번은 8자리 숫자여야 합니다.");
        }
        List<AssemblyPhotoCommand> photos = new ArrayList<>(List.of(
                readPhoto(AssemblyPhotoKind.STUDENT_CARD, studentCardPhoto),
                readPhoto(AssemblyPhotoKind.RECEIPT, receiptPhoto)));
        // 집으로 간 길에는 현장 사진이 필요 없다 — 보내도 저장하지 않는다.
        if (direction == AssemblyRideDirection.TO_SCHOOL) {
            if (venuePhoto == null) {
                throw new AssemblyException.VenuePhotoRequiredException();
            }
            photos.add(readPhoto(AssemblyPhotoKind.VENUE, venuePhoto));
        }
        IssuedAssemblyVerificationQuery issued = verificationService.request(new RequestAssemblyVerificationCommand(
                name, studentId, direction, transport, photos, AssemblyCookie.tokenOf(httpRequest, direction),
                httpRequest.getRemoteAddr()));
        AssemblyCookie.issue(httpResponse, AssemblyCookie.nameOf(direction), issued.token());
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(
                        new RequestedVerificationResponse(issued.verification().status(), issued.recoveryCode())));
    }

    @Override
    public ResponseEntity<ApiResponse<List<AssemblyVerificationQuery>>> getMyVerifications(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponse.success(verificationService.getMine(AssemblyCookie.tokensOf(httpRequest))));
    }

    @Override
    public ResponseEntity<ApiResponse<AssemblyVerificationQuery>> recoverVerification(
            RecoverAssemblyVerificationRequest request, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        IssuedAssemblyVerificationQuery issued = verificationService.recover(
                request.studentId(), request.recoveryCode(), httpRequest.getRemoteAddr());
        AssemblyCookie.issue(httpResponse, AssemblyCookie.nameOf(issued.verification().direction()), issued.token());
        return ResponseEntity.ok(ApiResponse.success(issued.verification()));
    }

    @Override
    public ResponseEntity<Void> deleteMyVerification(
            AssemblyRideDirection direction, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        verificationService.deleteMine(AssemblyCookie.tokenOf(httpRequest, direction));
        AssemblyCookie.clear(httpResponse, AssemblyCookie.nameOf(direction));
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<List<TaxiPotQuery>>> listTaxiPots(String sort) {
        return ResponseEntity.ok(ApiResponse.success(taxiService.list("LATEST".equals(sort))));
    }

    @Override
    public ResponseEntity<ApiResponse<List<MyTaxiPotQuery>>> getMyTaxiPots(HttpServletRequest httpRequest) {
        return ResponseEntity.ok(ApiResponse.success(taxiService.getMine(AssemblyCookie.tokensOf(httpRequest))));
    }

    @Override
    public ResponseEntity<ApiResponse<Long>> createTaxiPot(CreateTaxiPotRequest request, HttpServletRequest httpRequest) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(taxiService.create(
                        AssemblyCookie.tokenOf(httpRequest, request.direction()), request.toCommand())));
    }

    @Override
    public ResponseEntity<Void> cancelTaxiPot(Long potId, HttpServletRequest httpRequest) {
        taxiService.cancel(AssemblyCookie.tokensOf(httpRequest), potId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<MyTaxiPotQuery>> sponsorTaxiPot(
            Long potId, SponsorTaxiPotRequest request, String sponsorToken,
            HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        IssuedSponsorshipQuery issued = taxiService.sponsor(
                potId, request.toCommand(sponsorToken, httpRequest.getRemoteAddr()));
        AssemblyCookie.issue(httpResponse, AssemblyCookie.SPONSOR_NAME, issued.token());
        return ResponseEntity.ok(ApiResponse.success(issued.pot()));
    }

    @Override
    public ResponseEntity<ApiResponse<List<MyTaxiPotQuery>>> getSponsoredTaxiPots(String sponsorToken) {
        return ResponseEntity.ok(ApiResponse.success(taxiService.getSponsored(sponsorToken)));
    }

    @Override
    public ResponseEntity<Void> withdrawSponsorship(String sponsorToken, Long potId) {
        taxiService.withdrawSponsorship(sponsorToken, potId);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<SponsorIntentQuery>> getSponsorIntent(String intentToken) {
        return ResponseEntity.ok(ApiResponse.success(taxiService.getSponsorIntent(intentToken)));
    }

    @Override
    public ResponseEntity<Void> declareSponsorIntent(
            String intentToken, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        AssemblyCookie.issue(httpResponse, AssemblyCookie.INTENT_NAME,
                taxiService.declareSponsorIntent(intentToken, httpRequest.getRemoteAddr()));
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<Void> withdrawSponsorIntent(String intentToken, HttpServletResponse httpResponse) {
        taxiService.withdrawSponsorIntent(intentToken);
        AssemblyCookie.clear(httpResponse, AssemblyCookie.INTENT_NAME);
        return ResponseEntity.noContent().build();
    }

    private static AssemblyPhotoCommand readPhoto(AssemblyPhotoKind kind, MultipartFile photo) {
        if (photo.getSize() > MAX_PHOTO_BYTES) {
            throw new AssemblyException.PhotoTooLargeException(kind);
        }
        byte[] content = readBytes(kind, photo);
        String contentType = FileUploadPolicy.detectImageContentType(content);
        if (contentType == null) {
            throw new AssemblyException.InvalidPhotoException(kind);
        }
        return new AssemblyPhotoCommand(kind, contentType, content);
    }

    private static byte[] readBytes(AssemblyPhotoKind kind, MultipartFile photo) {
        try {
            return photo.getBytes();
        } catch (IOException unreadable) {
            throw new AssemblyException.InvalidPhotoException(kind);
        }
    }
}
