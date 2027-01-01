package com.duing.global.ai;

import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 외부 모델로 보내는 글에서 전화번호·이메일·주소를 지운다. */
public final class ContactRemover {

    /** 붙임표로 쓰이는 여러 글자(문자 클래스 안에서 쓴다). 한글 자판의 'ㅡ'(U+3161)도 붙임표 대신 쓴다. */
    private static final String DASH = "\\u2010-\\u2015\\u2212\\u3161-";

    // 앞에 오는 갈래부터 맞춘다 — 이메일을 주소보다 먼저 두지 않으면 "a@" 가 남는다.
    // 휴대폰(01x)은 앞에 무엇이 붙어도 지우고, 지역번호 갈래만 '20,000'·'03.02' 의 뒷자리에서 시작하지 않게 한다.
    // 끝말로 주소를 가려 "Socket.io" 같은 이름도 지워진다 — 연락처를 놓치는 것보다 낫다.
    private static final Pattern CONTACT = Pattern.compile(
            "https?://\\S+|www\\.\\S+"
                    + "|[\\w.+-]{1,64}@[\\w-]{1,63}(?:\\.[\\w-]{1,63}){1,4}"
                    + "|(?:[\\w-]{1,63}\\.){1,4}"
                    + "(?:com|net|org|kr|io|me|gg|link|page|site|app|gle|ly|ee|be|us|so|la|gl|do|im|tv|my"
                    + "|co|info|biz|club|xyz|store|shop|dev|blog|online)(?![\\w-])(?:/\\S*)?"
                    + "|(?<!\\d)(?:\\+?82[.()0\\h" + DASH + "]{0,5}\\d{1,2}|050\\d|01\\d|(?<!(?<!\\d)\\d{1,3},|\\d{2}\\.)0\\d{1,2})"
                    + "[.·ㆍ•~/_)\\h" + DASH + "]{0,3}\\d{3,4}[.·ㆍ•~/_\\h" + DASH + "]{0,3}\\d{4}(?!\\d)",
            Pattern.CASE_INSENSITIVE);
    // 전각으로 적은 번호·주소도 맞추려고 반각으로 바꾼다. 글 전체를 NFKC 로 바꾸면 'ㅋㅋ'·'①' 까지 달라진다.
    private static final Pattern FULL_WIDTH = Pattern.compile("[\\uFF01-\\uFF5E]");

    /** {@link #removeFromLongText} 가 훑는 길이. 지우면 짧아지므로 부르는 쪽이 쓰는 길이(3,000자 안쪽)보다 넉넉히 둔다. */
    public static final int MAX_SCANNED_CHARS = 10_000;
    /**
     * 먼저 자른 자리에 남을 수 있는 연락처 조각보다 넉넉한 길이. 가장 긴 조각은 끝말이 잘린 주소다 —
     * 63자 라벨과 점 4묶음(256자)에 "onlin" 까지 261자. 더 긴 이메일·주소는 앞부분만으로도 맞아 지워진다.
     */
    private static final int MAX_SPLIT_CONTACT_CHARS = 400;

    private ContactRemover() {
    }

    public static String remove(String text) {
        String halfWidthText = FULL_WIDTH.matcher(text).replaceAll(fullWidth ->
                Matcher.quoteReplacement(Normalizer.normalize(fullWidth.group(), Normalizer.Form.NFKC)));
        return CONTACT.matcher(halfWidthText).replaceAll("").strip();
    }

    /**
     * 길이 상한이 없는 글(동아리 소개글)에서 앞부분만 쓸 때 부른다 — 2MB 글 전체를 훑으면 수 초가 걸린다.
     * 10,000자까지는 {@link #remove} 와 같다. 넘으면 앞 10,000자에서만 지우고, 잘린 자리에 남은 연락처 조각이
     * 나가지 않게 끝 400자를 버린다.
     */
    public static String removeFromLongText(String text) {
        if (text.length() <= MAX_SCANNED_CHARS) {
            return remove(text);
        }
        String cleaned = remove(text.substring(0, MAX_SCANNED_CHARS));
        int end = Math.max(0, cleaned.length() - MAX_SPLIT_CONTACT_CHARS);
        // 그림 문자의 한가운데에서 자르지 않는다.
        boolean isSplitPair = end > 0 && Character.isHighSurrogate(cleaned.charAt(end - 1));
        return cleaned.substring(0, isSplitPair ? end - 1 : end);
    }
}
