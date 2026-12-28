package com.duing.domain.assembly.controller;

import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.job.AssemblyPurgeJob;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.web.util.WebUtils;

/** 비회원 쿠키 — 재학생 인증(방향마다 하나, {@link #nameOf})과 졸업생 후원({@link #SPONSOR_NAME}). 로그인 쿠키({@code WebAuthCookieService})와 이름도 수명도 따로다. */
public final class AssemblyCookie {

    public static final String SPONSOR_NAME = "__Host-duing_assembly_sponsor";

    /** 후원 의사 표시 — 매칭과 무관해 후원 쿠키와 따로 둔다. */
    public static final String INTENT_NAME = "__Host-duing_assembly_intent";

    private AssemblyCookie() {
    }

    /** 방향마다 인증을 따로 받으므로 쿠키도 따로 둔다 — 한쪽을 새로 신청하거나 지워도 다른 쪽이 그대로다. */
    public static String nameOf(AssemblyRideDirection direction) {
        return "__Host-duing_assembly_" + direction.name().toLowerCase(Locale.ROOT);
    }

    static String tokenOf(HttpServletRequest request, AssemblyRideDirection direction) {
        Cookie cookie = WebUtils.getCookie(request, nameOf(direction));
        return cookie == null ? null : cookie.getValue();
    }

    /** 이 브라우저가 가진 재학생 인증 토큰(최대 두 개). */
    static List<String> tokensOf(HttpServletRequest request) {
        return Arrays.stream(AssemblyRideDirection.values())
                .map(direction -> tokenOf(request, direction)).filter(Objects::nonNull).toList();
    }

    static void issue(HttpServletResponse response, String name, String token) {
        add(response, name, token, AssemblyPurgeJob.RETENTION);
    }

    static void clear(HttpServletResponse response, String name) {
        add(response, name, "", Duration.ZERO);
    }

    private static void add(HttpServletResponse response, String name, String value, Duration maxAge) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(name, value)
                .httpOnly(true).secure(true).sameSite("Lax").path("/").maxAge(maxAge).build().toString());
    }
}
