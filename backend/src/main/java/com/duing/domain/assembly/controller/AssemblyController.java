package com.duing.domain.assembly.controller;

import com.duing.domain.assembly.api.AssemblyApi;
import com.duing.domain.assembly.controller.dto.request.CreateTaxiPotRequest;
import com.duing.domain.assembly.controller.dto.request.RecoverAssemblyVerificationRequest;
import com.duing.domain.assembly.controller.dto.request.SponsorTaxiPotRequest;
import com.duing.domain.assembly.controller.dto.response.RequestedVerificationResponse;
import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.service.AssemblyContentService;
import com.duing.domain.assembly.service.AssemblyTaxiService;
import com.duing.domain.assembly.service.AssemblyVerificationService;
import com.duing.domain.assembly.service.dto.command.RequestAssemblyVerificationCommand;
import com.duing.domain.assembly.service.dto.query.AssemblyOverviewQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.IssuedAssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.IssuedSponsorshipQuery;
import com.duing.domain.assembly.service.dto.query.MyTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.TaxiPotQuery;
import com.duing.global.file.FileUploadPolicy;
import com.duing.global.response.ApiResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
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
            String name, String studentId, boolean consent, MultipartFile photo, String token,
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
        if (photo.getSize() > MAX_PHOTO_BYTES) {
            throw new AssemblyException.PhotoTooLargeException();
        }
        byte[] photoBytes = readBytes(photo);
        String contentType = FileUploadPolicy.detectImageContentType(photoBytes);
        if (contentType == null) {
            throw new AssemblyException.InvalidPhotoException();
        }
        IssuedAssemblyVerificationQuery issued = verificationService.request(new RequestAssemblyVerificationCommand(
                name, studentId, contentType, photoBytes, token, httpRequest.getRemoteAddr()));
        AssemblyCookie.issue(httpResponse, AssemblyCookie.NAME, issued.token());
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(ApiResponse.success(
                        new RequestedVerificationResponse(issued.verification().status(), issued.recoveryCode())));
    }

    @Override
    public ResponseEntity<ApiResponse<AssemblyVerificationQuery>> getMyVerification(String token) {
        return ResponseEntity.ok(ApiResponse.success(verificationService.getMine(token)));
    }

    @Override
    public ResponseEntity<ApiResponse<AssemblyVerificationQuery>> recoverVerification(
            RecoverAssemblyVerificationRequest request, HttpServletRequest httpRequest, HttpServletResponse httpResponse) {
        IssuedAssemblyVerificationQuery issued = verificationService.recover(
                request.studentId(), request.recoveryCode(), httpRequest.getRemoteAddr());
        AssemblyCookie.issue(httpResponse, AssemblyCookie.NAME, issued.token());
        return ResponseEntity.ok(ApiResponse.success(issued.verification()));
    }

    @Override
    public ResponseEntity<Void> deleteMyVerification(String token, HttpServletResponse httpResponse) {
        verificationService.deleteMine(token);
        AssemblyCookie.clear(httpResponse, AssemblyCookie.NAME);
        return ResponseEntity.noContent().build();
    }

    @Override
    public ResponseEntity<ApiResponse<List<TaxiPotQuery>>> listTaxiPots(String sort) {
        return ResponseEntity.ok(ApiResponse.success(taxiService.list("LATEST".equals(sort))));
    }

    @Override
    public ResponseEntity<ApiResponse<MyTaxiPotQuery>> getMyTaxiPot(String token) {
        return ResponseEntity.ok(ApiResponse.success(taxiService.getMine(token)));
    }

    @Override
    public ResponseEntity<ApiResponse<Long>> createTaxiPot(String token, CreateTaxiPotRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.success(taxiService.create(token, request.toCommand())));
    }

    @Override
    public ResponseEntity<Void> cancelTaxiPot(String token, Long potId) {
        taxiService.cancel(token, potId);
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
    public ResponseEntity<ApiResponse<MyTaxiPotQuery>> getSponsoredTaxiPot(String sponsorToken) {
        return ResponseEntity.ok(ApiResponse.success(taxiService.getSponsored(sponsorToken)));
    }

    @Override
    public ResponseEntity<Void> withdrawSponsorship(String sponsorToken, Long potId, HttpServletResponse httpResponse) {
        taxiService.withdrawSponsorship(sponsorToken, potId);
        AssemblyCookie.clear(httpResponse, AssemblyCookie.SPONSOR_NAME);
        return ResponseEntity.noContent().build();
    }

    private static byte[] readBytes(MultipartFile photo) {
        try {
            return photo.getBytes();
        } catch (IOException unreadable) {
            throw new AssemblyException.InvalidPhotoException();
        }
    }
}
