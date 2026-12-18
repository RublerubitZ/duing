package com.duing.global.kakao;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * {@code kakao.provider=stub} 전용 — 카카오를 부르지 않는다. 코드만 알면 연결된 회원 누구로든 통과하므로
 * local·test 프로파일에서만 켜진다(KakaoLoginConfig).
 *
 * <p>코드 형식: {@code stub:<숫자>} = 그 회원번호의 계정, {@code stub-nonick:<숫자>} = 닉네임 없는 계정,
 * {@code stub-unavailable} = 제공자 장애. 그 밖은 인증 실패.
 */
public class StubKakaoOAuthClient implements KakaoOAuthClient {

    public static final String STUB_NICKNAME = "카카오닉네임";

    private static final Pattern CODE_WITH_NICKNAME = Pattern.compile("stub:(\\d{1,20})");
    private static final Pattern CODE_WITHOUT_NICKNAME = Pattern.compile("stub-nonick:(\\d{1,20})");
    private static final String UNAVAILABLE_CODE = "stub-unavailable";

    @Override
    public KakaoAccount fetchAccount(String authorizationCode) {
        if (UNAVAILABLE_CODE.equals(authorizationCode)) {
            throw new KakaoException.ProviderUnavailableException();
        }
        Matcher withNickname = CODE_WITH_NICKNAME.matcher(authorizationCode);
        if (withNickname.matches()) {
            return new KakaoAccount(withNickname.group(1), STUB_NICKNAME);
        }
        Matcher withoutNickname = CODE_WITHOUT_NICKNAME.matcher(authorizationCode);
        if (withoutNickname.matches()) {
            return new KakaoAccount(withoutNickname.group(1), null);
        }
        throw new KakaoException.AuthFailedException();
    }
}
