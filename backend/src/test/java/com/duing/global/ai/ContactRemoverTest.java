package com.duing.global.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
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
}
