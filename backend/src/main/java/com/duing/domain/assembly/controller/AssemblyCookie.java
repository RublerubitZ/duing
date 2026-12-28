package com.duing.domain.assembly.controller;

import com.duing.domain.assembly.job.AssemblyPurgeJob;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;

/** 비회원 쿠키 — 재학생 인증({@link #NAME})과 졸업생 후원({@link #SPONSOR_NAME}). 로그인 쿠키({@code WebAuthCookieService})와 이름도 수명도 따로다. */
public final class AssemblyCookie {

    public static final String NAME = "__Host-duing_assembly_token";

    public static final String SPONSOR_NAME = "__Host-duing_assembly_sponsor";

    private AssemblyCookie() {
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
