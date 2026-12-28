package com.duing.domain.assembly.api;

import com.duing.domain.assembly.controller.AssemblyCookie;
import com.duing.domain.assembly.controller.dto.request.CreateTaxiPotRequest;
import com.duing.domain.assembly.controller.dto.request.RecoverAssemblyVerificationRequest;
import com.duing.domain.assembly.controller.dto.request.SponsorTaxiPotRequest;
import com.duing.domain.assembly.controller.dto.response.RequestedVerificationResponse;
import com.duing.domain.assembly.service.dto.query.AssemblyOverviewQuery;
import com.duing.domain.assembly.service.dto.query.AssemblyVerificationQuery;
import com.duing.domain.assembly.service.dto.query.MyTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.TaxiPotQuery;
import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.entity.AssemblyTransport;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.multipart.MultipartFile;

/** 로그인 없이 쓰는 학생총회 API. 재학생 인증은 {@link AssemblyCookie} 의 HttpOnly 쿠키로 확인한다. */
@Tag(name = "학생총회")
public interface AssemblyApi {

    @Operation(summary = "총회 안내·정족수·선결제·후원·공지·FAQ")
    @GetMapping("/assembly")
    ResponseEntity<ApiResponse<AssemblyOverviewQuery>> getAssembly();

    @Operation(summary = "재학생 인증 신청 — 복구 코드는 이 응답에서 한 번만 나간다")
    @PostMapping(value = "/assembly/verification", consumes = "multipart/form-data")
    ResponseEntity<ApiResponse<RequestedVerificationResponse>> requestVerification(
            @RequestParam String name,
            @RequestParam String studentId,
            @RequestParam boolean consent,
            @Parameter(description = "학교로 온 길(TO_SCHOOL)이면 venuePhoto 가 필수, 집으로 간 길(TO_HOME)이면 받지 않는다")
            @RequestParam AssemblyRideDirection direction,
            @RequestParam AssemblyTransport transport,
            @RequestPart MultipartFile studentCardPhoto,
            @RequestPart MultipartFile receiptPhoto,
            @RequestPart(required = false) MultipartFile venuePhoto,
            @CookieValue(name = AssemblyCookie.NAME, required = false) String token,
            HttpServletRequest httpRequest, HttpServletResponse httpResponse);

    @Operation(summary = "내 인증 상태")
    @GetMapping("/assembly/verification/me")
    ResponseEntity<ApiResponse<AssemblyVerificationQuery>> getMyVerification(
            @CookieValue(name = AssemblyCookie.NAME, required = false) String token);

    @Operation(summary = "복구 코드로 인증 되찾기 — 전에 쓰던 브라우저의 인증은 풀린다")
    @PostMapping("/assembly/verification/recover")
    ResponseEntity<ApiResponse<AssemblyVerificationQuery>> recoverVerification(
            @Valid @RequestBody RecoverAssemblyVerificationRequest request,
            HttpServletRequest httpRequest, HttpServletResponse httpResponse);

    @Operation(summary = "내 인증 정보 삭제")
    @DeleteMapping("/assembly/verification/me")
    ResponseEntity<Void> deleteMyVerification(
            @CookieValue(name = AssemblyCookie.NAME, required = false) String token, HttpServletResponse httpResponse);

    @Operation(summary = "택시팟 목록")
    @GetMapping("/assembly/taxi-pots")
    ResponseEntity<ApiResponse<List<TaxiPotQuery>>> listTaxiPots(@RequestParam(defaultValue = "DEPARTURE") String sort);

    @Operation(summary = "내가 올린 택시팟")
    @GetMapping("/assembly/taxi-pots/mine")
    ResponseEntity<ApiResponse<MyTaxiPotQuery>> getMyTaxiPot(
            @CookieValue(name = AssemblyCookie.NAME, required = false) String token);

    @Operation(summary = "택시팟 만들기 (인증 필요)")
    @PostMapping("/assembly/taxi-pots")
    ResponseEntity<ApiResponse<Long>> createTaxiPot(
            @CookieValue(name = AssemblyCookie.NAME, required = false) String token,
            @Valid @RequestBody CreateTaxiPotRequest request);

    @Operation(summary = "내가 올린 택시팟 취소 (인증 필요)")
    @DeleteMapping("/assembly/taxi-pots/{potId}/participation")
    ResponseEntity<Void> cancelTaxiPot(
            @CookieValue(name = AssemblyCookie.NAME, required = false) String token, @PathVariable Long potId);

    @Operation(summary = "택시팟 후원 — 졸업생용, 인증 없이 이름·연락처만 받고 매칭되면 오픈채팅 링크를 돌려준다")
    @PostMapping("/assembly/taxi-pots/{potId}/sponsor")
    ResponseEntity<ApiResponse<MyTaxiPotQuery>> sponsorTaxiPot(
            @PathVariable Long potId, @Valid @RequestBody SponsorTaxiPotRequest request,
            @CookieValue(name = AssemblyCookie.SPONSOR_NAME, required = false) String sponsorToken,
            HttpServletRequest httpRequest, HttpServletResponse httpResponse);

    @Operation(summary = "이 브라우저에서 후원 중인 택시팟")
    @GetMapping("/assembly/taxi-pots/sponsored")
    ResponseEntity<ApiResponse<MyTaxiPotQuery>> getSponsoredTaxiPot(
            @CookieValue(name = AssemblyCookie.SPONSOR_NAME, required = false) String sponsorToken);

    @Operation(summary = "후원 취소 — 택시팟은 다시 모집한다")
    @DeleteMapping("/assembly/taxi-pots/{potId}/sponsorship")
    ResponseEntity<Void> withdrawSponsorship(
            @CookieValue(name = AssemblyCookie.SPONSOR_NAME, required = false) String sponsorToken,
            @PathVariable Long potId, HttpServletResponse httpResponse);
}
