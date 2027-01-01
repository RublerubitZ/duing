package com.duing.global.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeout;

import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class ContactRemoverTest {

    @ParameterizedTest
    @ValueSource(strings = {
            "010-1234-5678", "01012345678", "010 - 1234 - 5678", "010)1234-5678", "+82 10-1234-5678", "053-850-1234",
            "duing.club+1@daegu.ac.kr", "https://open.kakao.com/o/abc", "open.kakao.com/o/abc", "instagram.com/duet",
            "www.duings.com/clubs/1", "duings.com", "forms.gle/abc", "bit.ly/3xYz", "linktr.ee/duing", "litt.ly/duing",
            "youtu.be/abc", "duing.notion.so/page", "band.us/@duing", "OPEN.KAKAO.COM/o/abc", "82-10-1234-5678",
            "+82 (0)10-1234-5678", "010–1234–5678", "010·1234·5678", "0507-1234-5678",
            "+82 (0) 10-1234-5678", "vo.la/abc", "han.gl/abc", "me2.do/abc",
            "010－1234－5678", "０１０-１２３４-５６７８", "010\u20111234\u20115678", "010—1234—5678", "010~1234~5678",
            "010\u00a01234\u00a05678", "+82–10–1234–5678", "duing＠daegu.ac.kr", "duing.club", "duing.info/join", "duing.dev",
            "010ㅡ1234ㅡ5678", "010ㆍ1234ㆍ5678", "010•1234•5678",
    })
    @DisplayName("전화번호·이메일·주소는 표기가 달라도 지운다")
    void removesContactVariants(String contact) {
        assertThat(ContactRemover.remove("문의: " + contact)).isEqualTo("문의:");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "A.I.S 는 2026년 3월 2일에 시작해요", "회비는 20000원, 정원 100명", "Node.js 와 Vue.js 를 배워요",
            "19:00~21:00 에 모여요", "@duing_club", "<3 별을 좋아해요", "2026.03.02 ~ 2026.12.18", "부원 82명, 회비 1000 2000원",
            "정기모임 0302 1900-2100", "0900-1800 2026",
            "2026.03.02~2026.12.18", "03월~06월 2026", "초보 환영! ㅋㅋ ① 관측",
            "2023.05/2024/2025 수상", "2025.03 2026-2027학년도",
    })
    @DisplayName("날짜·금액·기술 이름 같은 일반 글은 그대로 둔다")
    void keepsOrdinaryText(String text) {
        assertThat(ContactRemover.remove(text)).isEqualTo(text);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "회비 20,000 / 010-1234-5678|회비 20,000 /",
            "회비 5,000 010-1234-5678|회비 5,000",
            "접수 ~03.02 010-1234-5678|접수 ~03.02",
            "문의 12.010-1234-5678|문의 12.",
            "문의 1.053-850-1234|문의 1.",
            "문의 053-999-8888,053-850-1234|문의 ,",
            "회비 1,000,000 053-850-1234|회비 1,000,000"
    })
    @DisplayName("번호 앞에 붙은 금액·날짜는 남기고 번호만 지운다")
    void keepsAmountOrDateBeforePhoneNumber(String text, String expected) {
        assertThat(ContactRemover.remove(text)).isEqualTo(expected);
    }

    @Test
    @DisplayName("글이 아무리 길어도 앞부분만 훑어 금방 끝난다")
    void longTextIsScannedOnlyAtTheFront() {
        // 재 본 글 가운데 가장 느린 모양. 앞부분만 훑으면 길이와 무관하게 0.1초 안팎이고, 전체(16MB)를 훑으면 30초를 넘는다.
        // 바쁜 CI 에서도 흔들리지 않게 실제 요청 상한(2MB)보다 길게 잡고 기준을 그 사이에 넉넉히 둔다.
        String slowestText = ("a".repeat(63) + ".").repeat(262_144);

        assertTimeout(Duration.ofSeconds(10), () -> ContactRemover.removeFromLongText(slowestText));
    }

    @Test
    @DisplayName("10,000자까지는 전체에서 지운 글과 같고, 넘으면 그 글의 앞부분이다")
    void longTextKeepsTheSameLeadingText() {
        String text = "별을 보는 동아리 010-1234-5678 입니다. ".repeat(1_000);
        String longestFullyScanned = text.substring(0, ContactRemover.MAX_SCANNED_CHARS);

        assertThat(ContactRemover.removeFromLongText(longestFullyScanned))
                .isEqualTo(ContactRemover.remove(longestFullyScanned));
        assertThat(ContactRemover.remove(text)).startsWith(ContactRemover.removeFromLongText(text));
        assertThat(ContactRemover.removeFromLongText(text)).hasSizeGreaterThan(3_000);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "010-1234-5678", "+82 (0) 10-1234-5678", "duing.club+1@daegu.ac.kr", "https://open.kakao.com/o/abc",
            "instagram.com/duet", "LONGEST_EMAIL", "LONGEST_DOMAIN",
    })
    @DisplayName("긴 글을 자른 자리에 연락처가 걸쳐도 반 토막 난 조각이 남지 않는다")
    void contactSplitByCutIsNotLeft(String contactCase) {
        String contact = switch (contactCase) {
            case "LONGEST_EMAIL" -> "a".repeat(64) + "@" + "b".repeat(63) + ("." + "c".repeat(63)).repeat(4);
            // 잘린 조각이 가장 길게(261자) 남는다.
            case "LONGEST_DOMAIN" -> ("a".repeat(63) + ".").repeat(4) + "online";
            default -> contactCase;
        };
        for (int keptLength = 1; keptLength < contact.length(); keptLength++) {
            String intro = "가".repeat(ContactRemover.MAX_SCANNED_CHARS - 1 - keptLength);

            assertThat(ContactRemover.removeFromLongText(intro + " " + contact + " 끝"))
                    .as("앞 %d자만 남은 경우", keptLength).matches("가+");
        }
    }

    @Test
    @DisplayName("긴 글의 끝을 버릴 때 그림 문자를 반으로 자르지 않는다")
    void longTextDoesNotSplitSurrogatePair() {
        // 앞의 한 글자 때문에 그림 문자가 홀수 자리에서 시작해, 버리는 자리가 그림 문자 한가운데에 놓인다.
        assertThat(ContactRemover.removeFromLongText("가" + "😀".repeat(6_000))).endsWith("😀");
    }
}
