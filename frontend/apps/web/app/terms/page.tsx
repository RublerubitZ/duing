import type { Metadata } from 'next';

import { InfoTabs } from '@/app/_components/InfoTabs';
import { HomeFooter } from '@/app/_components/HomeFooter';

export const metadata: Metadata = {
  title: '이용약관 · 개인정보 처리방침 | 두잉',
  description: '두잉(Duing) 서비스 이용약관 및 개인정보 처리방침.',
};

// "YYYY-MM-DD" + N일. UTC 자정으로 파싱해 타임존 영향 없음. @duing/hooks 의 addDaysIso 와 같은 본문이지만
// 서버 컴포넌트가 훅 패키지 루트를 import 하는 전례가 없고, 딥 임포트는 dependency-cruiser 가 막아 여기 둔다.
function addDaysIso(iso: string, days: number): string {
  const base = new Date(`${iso}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

// 최종 개정일. 시행일은 개정일 + 7일(개정 고지 유예)로 산출한다 — 이 상수 하나만 바꾸면 헤더·약관 부칙·처리방침 13조가 함께 움직인다.
// 개정 공지일로 바꾼다(운영 반영일이 아니다 — 시행일인 공지일 + 7일이 운영 반영일과 같아야 한다) — test/terms/terms-page.test.tsx 의 날짜 5곳(테스트 이름·직전 시행일 부재 단언 포함)도 함께 바꾼다. 그중 기대값 3곳은 안 바꾸면 CI 가 깨진다.
const REVISED_DATE = '2026-12-14';
const EFFECTIVE_DATE = addDaysIso(REVISED_DATE, 7);
const OPERATOR = '두잉(Duing) 운영팀';
const CONTACT_EMAIL = 'duing.official@gmail.com';
// 처리방침 4조의 '제공받는 자' 연락처 — 집행부가 바뀌면 계정도 바뀔 수 있다.
const FEDERATION_CONTACT = '인스타그램 @du_brigde37';
const PRIVACY_OFFICER = '구승율';
const PRIVACY_OFFICER_TITLE = '팀장';
// 회원 탈퇴 시 개인정보 파기 잡(PII Retention)의 실제 보관기간과 일치시킨다.
const RETENTION_PERIOD = '탈퇴 후 45일';
// 모집 마감 후 지원서 자유서술 답변 파기 잡(PiiRetentionJob, duing.privacy.retention.application-answer-window)의 실제 보관기간과 일치시킨다.
const APPLICATION_ANSWER_RETENTION_PERIOD = '모집 종료 후 6개월';
// 동아리 등록 신청 명단 파기 잡(ClubRegistrationPurgeJob)이 쓰는 서버 코드 상수(ClubRegistrationRetentionPolicy, 45일)와 일치시킨다.
const CLUB_REGISTRATION_RETENTION_PERIOD = '45일';

export default function TermsPage() {
  return (
    // 크림 캔버스(duing min-h-lvh bg-cream)와 ExploreNav 는 terms/layout.tsx 가 렌더한다 — 로딩 경계 밖에서 유지되도록.
    // 최상위는 fragment 가 아닌 정적 div — 첫 요소가 sticky(InfoTabs)면 라우터 자동 스크롤 기준에서 제외된다.
    <div>
      <InfoTabs />

      <main className="mx-auto max-w-3xl px-5 pt-page-top pb-10 sm:pb-14">
        <h1 className="text-2xl font-bold text-ink-deep sm:text-3xl">이용약관 · 개인정보 처리방침</h1>
        <p className="mt-2 text-[13px] text-charcoal-3">최종 개정일: {REVISED_DATE} · 시행일: {EFFECTIVE_DATE}</p>

        <div className="mt-5 break-keep rounded-lg border border-warm/40 bg-warm/10 px-4 py-3 text-[13px] leading-relaxed text-charcoal-2">
          두잉은 <strong className="font-semibold text-ink">두잉 운영팀과 대구대학교 총동아리연합회가 함께 운영하는 서비스</strong>입니다.
        </div>

        <nav className="mt-6 flex flex-wrap gap-2 text-[13px]">
          <a
            href="#terms"
            className="rounded-full border border-line bg-paper px-3.5 py-1.5 font-medium text-charcoal-2 hover:border-ink hover:text-ink"
          >
            제1부 · 이용약관
          </a>
          <a
            href="#privacy"
            className="rounded-full border border-line bg-paper px-3.5 py-1.5 font-medium text-charcoal-2 hover:border-ink hover:text-ink"
          >
            제2부 · 개인정보 처리방침
          </a>
        </nav>

        {/* ───────────────── 제1부 이용약관 ───────────────── */}
        <section id="terms" className="mt-12 scroll-mt-20">
          <h2 className="pb-3 text-xl font-bold text-ink-deep">제1부 · 이용약관</h2>

          <Article title="제1조 (목적)">
            본 약관은 {OPERATOR}(이하 “운영팀”)이 제공하는 두잉(Duing) 서비스(이하 “서비스”)의 이용과 관련하여 운영팀과
            이용자(이하 “회원”) 간의 권리·의무 및 책임사항, 서비스 이용조건과 절차 등 기본적인 사항을 규정함을 목적으로
            합니다. 두잉은 두잉 운영팀이 대구대학교 총동아리연합회와 협력하여 공동으로 운영하는 서비스입니다.
          </Article>

          <Article title="제2조 (정의)">
            <List
              items={[
                '“서비스”란 대구대학교 동아리 정보 탐색, 동아리 가입·지원, 동아리 운영(공지·일정·회비 관리 등)을 지원하기 위해 운영팀이 제공하는 일체의 온라인 서비스를 말합니다.',
                '“회원”이란 본 약관에 동의하고 회원가입을 완료하여 서비스를 이용하는 대구대학교 재학생·휴학생 등을 말합니다.',
                '“운영진”이란 동아리의 회장·임원 등 동아리 운영 권한을 부여받은 회원을 말합니다.',
                '“회비”란 각 동아리가 자체적으로 정하여 회원에게 청구하는 금액을 말합니다.',
              ]}
            />
          </Article>

          <Article title="제3조 (약관의 게시와 개정)">
            <List
              items={[
                '운영팀은 본 약관의 내용을 회원이 쉽게 알 수 있도록 서비스 화면에 게시합니다.',
                '운영팀은 관련 법령을 위배하지 않는 범위에서 본 약관을 개정할 수 있으며, 개정 시 적용일자와 개정사유를 명시하여 시행일 전에 공지합니다. 회원에게 불리한 개정의 경우 시행일로부터 상당한 기간 전에 공지합니다.',
                '회원이 개정 약관의 적용에 동의하지 않는 경우 이용계약을 해지(탈퇴)할 수 있습니다.',
              ]}
            />
          </Article>

          <Article title="제4조 (서비스의 제공 및 변경)">
            <List
              items={[
                '운영팀은 동아리 탐색·지원, 동아리 운영 지원, 공지·일정·회비 관리 보조 등의 기능을 제공합니다.',
                '서비스는 연중무휴, 1일 24시간 제공함을 원칙으로 하나, 시스템 점검·장애·천재지변 등 부득이한 경우 일시 중단될 수 있습니다.',
                '운영팀은 서비스의 내용을 변경할 수 있으며, 중요한 변경은 사전에 공지합니다.',
              ]}
            />
          </Article>

          <Article title="제5조 (이용계약의 체결)">
            <List
              items={[
                '이용계약은 회원이 되고자 하는 자가 본 약관에 동의하고 운영팀이 정한 절차에 따라 회원가입을 신청한 후, 운영팀이 이를 승낙함으로써 체결됩니다.',
                '운영팀은 회원 식별 및 부정가입 방지를 위해 학번 입력과 본인 명의 휴대전화 문자(MO) 인증을 요구할 수 있습니다.',
                '운영팀은 타인의 정보를 도용하거나 허위 정보를 기재한 경우 등 신청 내용에 허위·누락이 있는 경우 승낙을 거부하거나 사후에 이용계약을 해지할 수 있습니다.',
              ]}
            />
          </Article>

          <Article title="제6조 (회원의 의무)">
            <List
              items={[
                '회원은 본 약관 및 관련 법령, 운영팀이 공지하는 사항을 준수하여야 합니다.',
                '회원은 자신의 계정 정보를 안전하게 관리할 책임이 있으며, 이를 제3자에게 양도·대여할 수 없습니다.',
                '회원은 타인의 권리를 침해하거나 서비스의 정상적인 운영을 방해하는 행위를 하여서는 안 됩니다.',
              ]}
            />
          </Article>

          <Article title="제7조 (게시물·콘텐츠)">
            회원이 서비스 내에 게시한 게시물에 대한 책임은 게시한 회원에게 있습니다. 운영팀은 관련 법령을 위반하거나
            타인의 권리를 침해하는 게시물에 대해 사전 통지 없이 삭제·이동하거나 게시를 거부할 수 있습니다.
          </Article>

          <Article title="제8조 (서비스 이용 제한)">
            운영팀은 회원이 본 약관 또는 관련 법령을 위반하는 경우 경고, 일시정지, 이용계약 해지 등 단계적으로 서비스
            이용을 제한할 수 있습니다.
          </Article>

          <Article title="제9조 (회비 등)">
            <List
              items={[
                '회비는 각 동아리가 자체적으로 책정·청구하며, 운영팀은 회비의 청구·납부 현황 확인 등 운영 보조 기능만을 제공합니다.',
                '회비의 납부는 원칙적으로 회원과 동아리 간 계좌이체 등으로 이루어지며, 운영팀은 결제를 대행하거나 회비를 직접 수취하지 않습니다.',
                '회비의 부과·환불 등에 관한 사항은 해당 동아리의 정책에 따르며, 이로 인한 분쟁은 회원과 동아리 간에 해결함을 원칙으로 합니다.',
              ]}
            />
          </Article>

          <Article title="제10조 (책임의 제한)">
            <List
              items={[
                '운영팀은 천재지변, 회원의 귀책사유, 제3자의 행위 등 운영팀의 합리적 통제를 벗어난 사유로 발생한 손해에 대해 책임을 지지 않습니다.',
                '서비스는 동아리 정보 제공·운영 보조를 목적으로 하며, 동아리 활동 자체의 내용·품질 및 회원과 동아리 간 거래에 대해 운영팀은 보증하지 않습니다.',
              ]}
            />
          </Article>

          <Article title="제11조 (분쟁 해결 및 준거법)">
            본 약관은 대한민국 법령에 따라 해석되며, 서비스 이용과 관련한 분쟁에 대해서는 관련 법령이 정한 절차에 따른
            관할 법원을 따릅니다.
          </Article>

          <Article title="부칙">본 약관은 {EFFECTIVE_DATE}부터 시행합니다.</Article>
        </section>

        {/* ───────────────── 제2부 개인정보 처리방침 ───────────────── */}
        <section id="privacy" className="mt-14 scroll-mt-20">
          <h2 className="pb-3 text-xl font-bold text-ink-deep">제2부 · 개인정보 처리방침</h2>
          <p className="mt-4 text-[13.5px] leading-relaxed text-charcoal-2">
            {OPERATOR}(이하 “운영팀”)은 「개인정보 보호법」 등 관련 법령을 준수하며, 정보주체의 개인정보를 보호하기 위해
            다음과 같이 개인정보 처리방침을 수립·공개합니다. 두잉은 두잉 운영팀이 대구대학교 총동아리연합회와 협력하여
            공동으로 운영합니다. 총동아리연합회 담당자는 동아리 등록 심사, 동아리·모집·회비·시설 예약 관리, 회원 관리,
            1:1 문의와 신고 처리에 필요한 범위에서 개인정보를 열람·처리하며, 그 항목은 4. 개인정보의 제3자 제공에
            적었습니다.
          </p>

          <Article title="1. 수집하는 개인정보 항목">
            <List
              items={[
                '회원가입·인증(모두 필수): 학번, 이름, 비밀번호(암호화 저장), 학년, 단과대학·학과, 휴대전화번호',
                '동아리·회비 이용 과정에서 생성: 가입 동아리, 지원 내역, 회비 청구·납부 내역, 입금자명 등 입금 확인에 필요한 정보',
                '동아리 회비 계좌 관리(운영진): 은행, 계좌번호, 예금주명, 거래내역 조회 시 계좌 비밀번호와 예금주 생년월일(주민등록번호 앞 6자리 — 조회에만 쓰고 저장하지 않음), 조회된 거래내역(거래 일시·금액·잔액·입금자명·적요 등)',
                '동아리 등록 신청: 동아리 정보·회칙, 신청자가 적은 회원 명단(이름·학번·학과·전화번호, 임원은 직책 포함)과 지도교수 정보(이름·소속). 단과대 동아리는 명단 대신 회원 수만 받으며 지도교수 정보는 선택입니다. 신청자가 아닌 분의 정보는 신청자에게서 받습니다.',
                '종교 분과 동아리 등록 신청: 회원 명단이 종교를 나타낼 수 있어 민감정보로 다루며, 다른 동의와 구분해 동의를 받습니다.',
                '시설 예약 신청: 신청자 이름, 예약 동아리, 사용 목적·인원, 대표 연락처',
                '서비스 이용 과정에서 자동 생성: 접속 일시, 접속 IP 주소, 기기·브라우저 정보, 서비스 이용 기록 등',
              ]}
            />
          </Article>

          <Article title="2. 개인정보의 수집·이용 목적">
            <List
              items={[
                '회원 식별·관리 및 휴대전화 본인 인증을 통한 부정가입 방지',
                '동아리 탐색·가입·지원 및 동아리 운영(공지·일정·회비 관리) 지원',
                '동아리 등록 신청 심사(회원·임원·지도교수 요건 확인)와 결과 안내',
                '시설 예약 신청의 접수·처리와 학교 제출',
                '회비 청구·납부 현황 확인 및 입금 매칭 보조',
                '공지·알림 등 서비스 운영에 필요한 안내',
                '서비스 개선, 부정이용 방지 및 문의 응대',
              ]}
            />
            <p className="mt-3">
              동아리 등록 신청 자료 가운데 신청자 본인의 정보는 동의(개인정보 보호법 제15조 제1항 제1호)를 받아 처리합니다. 신청자가 적은 회원·임원의 이름·학번·학과·전화번호와 지도교수의 이름·소속은 동아리 등록 요건을 확인하기 위한 정당한 이익(같은 항 제6호)을 근거로 처리합니다. 종교 분과의 회원 명단은 명단에 적힌 분의 별도 동의(같은 법 제23조 제1항 제1호)를 받아 처리합니다.
            </p>
          </Article>

          <Article title="3. 개인정보의 보유 및 이용 기간">
            <List
              items={[
                `운영팀은 원칙적으로 회원 탈퇴 시 개인정보를 파기하되, 운영·분쟁 대응을 위해 ${RETENTION_PERIOD} 이내 보관한 뒤 파기합니다.`,
                '파기 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 해당 개인정보가 남을 수 있으며, 운영 알림(Slack)으로 보낸 회원가입 알림(이름·학번)은 약 1년 동안 남을 수 있습니다. 그 밖에 국외 이전 사업자에 보관되는 정보는 6. 개인정보의 국외 이전 항목에 적은 보유·이용기간을 따릅니다.',
                '관련 법령에서 일정 기간 보관을 요구하는 경우(예: 통신비밀보호법에 따른 접속기록 등) 해당 기간 동안 보관 후 파기합니다.',
                `모집 지원서의 자유서술형 답변은 해당 ${APPLICATION_ANSWER_RETENTION_PERIOD}간 보관한 뒤 파기합니다. 지원 상태·지원일 등 운영에 필요한 최소 정보는 지원 내역으로 계속 보관합니다.`,
                // 백업 꼬리는 위 백업 문장(30일)과 같은 표현 — 명단은 DB 에 암호문으로만 있어 백업에도 암호문으로 남는다(스펙 §9).
                `동아리 등록 신청의 회원 명단·임원·지도교수 정보는 심사가 끝난 뒤(승인·반려·취소) ${CLUB_REGISTRATION_RETENTION_PERIOD} 동안 보관하고 파기합니다. 동아리 정보·회칙·처리 결과·반려 사유·회원 수와 신청 기록(신청자의 회원 식별번호, 신청 일시)은 동아리 기록으로 계속 보관합니다. 신청자의 이름·학번은 회원 탈퇴 시 첫 항목의 기간에 따라 파기합니다. 파기 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 암호화된 상태로 남을 수 있습니다.`,
              ]}
            />
          </Article>

          <Article title="4. 개인정보의 제3자 제공">
            운영팀은 정보주체의 동의가 있거나 법령에 근거가 있는 경우를 제외하고 개인정보를 외부에 제공하지 않습니다. 다만
            가입한 동아리의 운영진에게는 동아리 운영(회원 관리·회비 등) 목적 범위 내에서 필요한 정보가 제공·열람될 수
            있습니다. 등록된 동아리의 회장 이름은 동아리 페이지에 공개되고, 회장의 휴대전화번호는 동아리가 정한 공개
            범위(기본값은 전체 공개)에 따라 공개됩니다. 그 밖에 다음과 같이 제공합니다.
            <List
              items={[
                `대구대학교 총동아리연합회(${FEDERATION_CONTACT}) — 이용 목적: 동아리 등록 신청 심사와 결과 안내 / 제공 항목: 신청자의 이름·학번, 신청자가 적은 회원·임원의 이름·학번·학과·전화번호와 임원 직책, 지도교수의 이름·소속 / 보유·이용 기간: 명단과 지도교수 정보는 심사가 끝난 뒤(승인·반려·취소) 45일까지, 신청자의 이름·학번은 회원 탈퇴 시까지`,
                `대구대학교 총동아리연합회(${FEDERATION_CONTACT}) — 이용 목적: 동아리·모집·회비·시설 예약 관리, 회원 관리, 1:1 문의와 신고 처리 / 제공 항목: 회원의 이름·학번·학년·단과대학·학과·휴대전화번호, 가입 동아리, 지원 내역과 지원서 답변, 회비 청구·납부 내역, 시설 예약 신청 내용과 대표 연락처, 문의·신고 내용 / 보유·이용 기간: 3. 개인정보의 보유 및 이용 기간에 적은 기간까지`,
                '대구대학교 — 이용 목적: 학교 시설 사용 신청 처리 / 제공 항목: 시설 예약 신청자의 이름과 대표 연락처, 동아리명, 사용 목적·인원 / 보유·이용 기간: 대구대학교의 문서 보존 기준에 따름',
                '대구대학교 — 이용 목적: 동아리 등록·현황 확인 / 제공 항목: 동아리 회원의 이름·학번·학년·단과대학·학과, 동아리 등록 신청 명단에 적힌 회원의 전화번호 / 보유·이용 기간: 대구대학교의 문서 보존 기준에 따름',
              ]}
            />
            <p className="mt-3">
              총동아리연합회에는 담당자가 두잉 관리자 화면에서 열람하는 방식으로, 대구대학교에는 총동아리연합회가 서류로 제출하는 방식으로 제공합니다. 제공 근거는 동아리 등록 심사와 동아리·시설 운영을 위한 정당한 이익(개인정보 보호법 제17조 제1항 제2호, 제15조 제1항 제6호)이며, 종교 분과의 회원 명단은 명단에 적힌 분의 별도 동의를 받아 제공합니다.
            </p>
          </Article>

          <Article title="5. 개인정보 처리의 위탁">
            운영팀은 안정적인 서비스 제공을 위해 아래와 같이 개인정보 처리 업무를 위탁하고 있으며, 위탁업무 내용이나
            수탁자가 변경될 경우 본 방침을 통해 공개합니다.
            <List
              items={[
                'Amazon Web Services(AWS) — 서버 인프라(Lightsail, 서울 리전) 운영·호스팅',
                'Supabase — 데이터베이스 호스팅 및 관리(한국 리전)',
                'Cloudflare — 업로드 파일 저장(R2)·데이터베이스 백업 보관 및 콘텐츠 전송(CDN)·보안',
                'Vercel — 웹 프런트엔드 호스팅·렌더링',
                'Sentry — 웹·서버 오류 수집 및 분석',
                'PostHog — 서비스 이용 통계 분석',
                'Slack — 운영팀 내부 운영 알림(회원가입 알림에 이름·학번 포함)',
                'GitHub — 데이터베이스 백업 작업 실행(GitHub Actions)',
                'Bank API(bankapi.co.kr) — 동아리 회비 계좌 거래내역 조회(계좌번호·계좌 비밀번호·예금주 생년월일 전달)',
                // ⚠️ 배포 전 계약서로 확인 필요(2건): (1) 정식 법인명 — 현재 참고자료(옥토모 공식 org) 기준 가정,
                //   (2) 옥토버스 서버 소재지 — 국내로 가정하여 아래 6조(국외 이전)에는 넣지 않음. 국외라면 6조에도 추가할 것.
                '옥토버스(Octoverse Corp., 서비스명 Octomo) — 휴대전화 문자(MO) 본인 인증 확인(수신 문자 대조를 위해 휴대전화번호·인증코드 전달)',
              ]}
            />
          </Article>

          <Article title="6. 개인정보의 국외 이전">
            AWS 및 Supabase는 운영자가 선택한 한국 리전에서 처리됩니다. 다만 Cloudflare R2는 한국 내 저장 위치를
            지정할 수 없어 업로드 파일과 데이터베이스 백업에 포함된 개인정보가 국외 데이터센터에 저장될 수 있습니다.
            업로드 파일은 이용자가 올릴 때, 데이터베이스 백업은 매일 04시 15분 이후 하루 한 번 실행되는 정기 백업과
            수동 백업 때 Cloudflare R2에 업로드됩니다. Bank API는 Google Cloud Platform에서 운영되어 회비 계좌 거래내역
            조회 요청이 국외 서버를 거칠 수 있으며, Bank API는 조회에 쓴 계좌번호·계좌 비밀번호·주민등록번호
            앞자리·거래내역을 저장하지 않고 조회 직후 폐기한다고 밝히고 있습니다. 아래 사업자는 국외에 서버를 두고
            있어 일부 개인정보가 국외로 이전되며, 이전 일시 및 방법은 따로 적은 경우를 빼고 서비스 이용 시점에
            정보통신망을 통한 전송입니다.
            <List
              items={[
                // 보유기간은 무료 플랜·R2 수명 주기(30일) 기준 — 요금제나 콘솔 규칙을 바꾸면 이 문구도 바꾼다. 3조 잔존 안내와 6조 본문의 백업 30일도 함께 바꾼다.
                // 연락처는 각 사 개인정보 처리방침에 적힌 개인정보 문의 주소(2026-12-03 확인) — 보호법 28조의8 2항 '이전받는 자의 연락처'. Sentry 는 별도 privacy 주소 없이 compliance@ 를 안내한다.
                'Cloudflare, Inc.(미국) / 연락처: privacyquestions@cloudflare.com / 이전 항목: 업로드 파일·데이터베이스 백업에 포함된 개인정보, 파일 요청 시 IP 주소·브라우저 정보·요청 주소 / 이전 목적: 파일 저장·전송(CDN)·보안 / 보유·이용기간: 업로드 파일은 위탁계약 종료 시까지 보관되고, 데이터베이스 백업은 생성 후 30일이 지나면 삭제되며, 요청 기록은 Cloudflare의 정책에 따릅니다',
                'Vercel Inc.(미국) / 연락처: privacy@vercel.com / 이전 항목: IP 주소, 브라우저 정보, 접속 로그, 서비스 이용 기록 등 서비스 제공 과정에서 생성되는 정보 / 이전 목적: 웹 호스팅·렌더링 / 보유·이용기간: 위탁계약 종료 시까지',
                'Functional Software, Inc.(Sentry, 미국) / 연락처: compliance@sentry.io / 이전 항목: 오류 내용(오류 메시지·발생 위치), 요청 주소(쿼리 문자열 제외), 브라우저·기기 정보, 오류 직전 처리 기록(회원 식별번호, 접속 IP 대역 일부가 포함될 수 있음) / 이전 목적: 서비스 오류 감지·분석 / 보유·이용기간: 수집 후 30일이 지나면 삭제됩니다',
                'PostHog, Inc.(미국) / 연락처: privacy@posthog.com / 이전 항목: 쿠키 식별자, 회원 식별번호·역할·학년·단과대학, 화면 조회·기능 이용 기록(페이지 주소·제목, 쿼리 문자열 제외), 브라우저·기기 정보, IP 주소, IP 주소로 추정한 위치 / 이전 목적: 서비스 이용 통계 분석·개선 / 보유·이용기간: 이용 기록(이벤트)은 수집 후 1년이 지나면 삭제되며, 회원 식별번호에 연결된 사용자 정보(역할·학년·단과대학, 브라우저·기기 정보, 최초 방문 주소 등)는 위탁계약 종료 시까지 보관됩니다',
                'Slack Technologies, LLC(미국) / 연락처: privacy@slack.com / 이전 항목: 회원가입 알림의 이름·학번·회원 식별번호·가입 일시, 운영 알림의 회원 식별번호·동아리명 / 이전 목적: 서비스 운영 현황 확인 및 장애 대응 / 보유·이용기간: 운영팀이 따로 삭제하지 않으며, 무료 워크스페이스 정책에 따라 1년이 지난 메시지는 Slack이 순차 삭제합니다',
                'GitHub, Inc.(미국) / 연락처: privacy@github.com / 이전 항목: 데이터베이스 백업에 포함된 개인정보 / 이전 일시: 매일 04시 15분 이후 하루 한 번 실행되는 정기 백업, 수동 백업과 복구 점검 시 / 이전 목적: 데이터베이스 백업 생성 및 복구 점검 / 보유·이용기간: 백업 작업 중에만 처리하며, 백업 파일은 GitHub에 보관하지 않고 Cloudflare R2에 보관합니다',
              ]}
            />
            <p className="mt-3">
              국외 이전을 원하지 않는 이용자는 아래 개인정보 보호책임자 연락처로 이전 거부를 요청할 수 있으며, 이
              경우 서비스 이용이 제한될 수 있습니다.
            </p>
          </Article>

          <Article title="7. 정보주체의 권리·의무 및 행사방법">
            정보주체는 언제든지 자신의 개인정보에 대한 열람·정정·삭제·처리정지를 요구할 수 있으며, 서비스 내 설정 또는
            아래 연락처를 통해 행사할 수 있습니다. 운영팀은 관련 법령에 따라 지체 없이 조치합니다.
            <p className="mt-3">
              신청자가 제출한 명단에 포함된 분은 수집 출처와 처리 목적을 알려 달라고 하거나 처리정지·삭제를 요구할 수 있고, 동의한 경우 그 동의를 철회할 수 있습니다.
            </p>
          </Article>

          <Article title="8. 개인정보의 파기 절차 및 방법">
            보유기간이 경과하거나 처리목적이 달성된 개인정보는 지체 없이 파기합니다. 전자적 파일은 복구·재생되지 않도록
            안전하게 삭제하고, 출력물이 있는 경우 분쇄 또는 소각합니다.
          </Article>

          <Article title="9. 개인정보의 안전성 확보조치">
            <List
              items={[
                '비밀번호는 복호화되지 않도록 일방향 암호화하여 저장합니다.',
                '회비 계좌번호 등 민감 정보는 암호화하여 저장합니다.',
                '로그인 토큰은 비밀번호 변경·로그아웃 시 즉시 무효화될 수 있도록 관리합니다.',
                '개인정보에 접근할 수 있는 권한을 최소한으로 제한합니다.',
              ]}
            />
          </Article>

          <Article title="10. 쿠키 등 자동 수집 장치와 행태정보">
            운영팀은 서비스 제공을 위해 인증 토큰 등 필요한 정보를 이용자 기기에 저장할 수 있습니다. 이용자는 브라우저
            설정을 통해 저장을 거부할 수 있으나, 이 경우 로그인 등 일부 기능 이용이 제한될 수 있습니다.
            <p className="mt-3">
              운영팀은 서비스 이용 통계를 분석하기 위해 PostHog를 사용합니다. 서비스 화면을 열면 PostHog가 이용자
              브라우저에 ph_로 시작하는 쿠키와 브라우저 저장소(localStorage·sessionStorage) 항목을 만들어 방문자를
              구분하는 식별자를 저장하며, 쿠키는 마지막 방문 후 1년간 유지됩니다. 로그인한 회원은 회원 식별번호가 함께
              기록됩니다. 수집 항목과 국외 이전은 6. 개인정보의 국외 이전 항목과 같고, 저장 거부 방법은 위와 같습니다.
            </p>
            <p className="mt-3">
              서비스의 공개 화면에는 Google 애드센스 광고가 게재될 수 있습니다. Google과 Google이 인증한 제3자 광고
              네트워크는 쿠키를 사용해 이용자가 이 사이트나 다른 사이트를 방문한 기록을 바탕으로 광고를 게재합니다. 이
              과정에서 제3자가 이용자 브라우저에 쿠키를 저장하거나 읽고, 웹 비콘이나 IP 주소를 이용해 정보를 수집할 수
              있습니다. Google이 인증한 제3자 광고 네트워크는{' '}
              <a
                href="https://support.google.com/adsense/answer/94149?hl=ko"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-ink"
              >
                Google 인증 외부 광고 업체 안내
                <span aria-hidden="true"> ↗</span>
              </a>
              에서 확인할 수 있습니다.
            </p>
            <div className="mt-2">
              <List
                items={[
                  '행태정보를 수집·이용하는 사업자: Google LLC(미국) 및 Google이 인증한 제3자 광고 네트워크',
                  '수집 방법: 광고 코드가 실린 공개 화면을 열 때 쿠키, 웹 비콘, IP 주소를 통해 자동으로 수집',
                  '수집 항목: 웹사이트 방문 기록, 광고 노출·클릭 기록, 쿠키 식별자, IP 주소, 브라우저·기기 정보',
                  '수집 목적: 광고 게재, 이용자의 관심사에 맞춘 광고 제공, 광고 성과 측정 및 부정 클릭 방지',
                  '보유·이용 기간: 각 사업자의 개인정보 처리방침에서 정한 기간 동안 보관한 뒤 그 방침에 따라 파기하며, 운영팀은 이 정보를 직접 수집하거나 보관하지 않습니다.',
                  '운영팀은 회원의 학번, 이름, 연락처 등 개인정보를 광고 사업자에게 제공하지 않습니다.',
                ]}
              />
            </div>
            <p className="mt-3">
              이용자는{' '}
              <a
                href="https://www.google.com/settings/ads"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-ink"
              >
                Google 광고 설정
                <span aria-hidden="true"> ↗</span>
              </a>
              에서 Google의 맞춤 광고를,{' '}
              <a
                href="https://www.aboutads.info/choices/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-ink"
              >
                aboutads.info
                <span aria-hidden="true"> ↗</span>
              </a>
              에서 참여 중인 제3자 광고 네트워크의 맞춤 광고를 끌 수 있고, 브라우저 설정에서 쿠키 저장을 거부할 수
              있습니다. 맞춤 광고를 꺼도 맞춤형이 아닌 광고는 표시될 수 있습니다. Google의 데이터 처리 방식은{' '}
              <a
                href="https://policies.google.com/technologies/partner-sites?hl=ko"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-ink"
              >
                Google이 파트너 사이트·앱에서 데이터를 사용하는 방식
                <span aria-hidden="true"> ↗</span>
              </a>
              에서 확인할 수 있고, 행태정보 관련 문의는 아래 개인정보 보호책임자 연락처로 할 수 있습니다.
            </p>
          </Article>

          <Article title="11. 개인정보 보호책임자 및 문의">
            개인정보 처리에 관한 문의·불만·피해구제는 아래로 접수할 수 있으며, 운영팀은 신속하게 답변·처리합니다.
            <List
              items={[
                `개인정보 보호책임자: ${PRIVACY_OFFICER} (${PRIVACY_OFFICER_TITLE})`,
                `문의: ${CONTACT_EMAIL}`,
                '대구대학교 총동아리연합회가 받은 개인정보 요청은 운영팀에 전달되어 함께 처리합니다. 빠른 처리를 위해 위 이메일로 보내 주세요.',
              ]}
            />
          </Article>

          <Article title="12. 권익침해 구제방법">
            정보주체는 개인정보 침해로 인한 구제를 받기 위해 아래 기관에 분쟁해결·상담 등을 신청할 수 있습니다.
            <List
              items={[
                '개인정보분쟁조정위원회: (국번없이) 1833-6972 / www.kopico.go.kr',
                '개인정보침해신고센터: (국번없이) 118 / privacy.kisa.or.kr',
                '대검찰청 사이버수사과: (국번없이) 1301 / www.spo.go.kr',
                '경찰청 사이버수사국: (국번없이) 182 / ecrm.police.go.kr',
              ]}
            />
          </Article>

          <Article title="13. 개인정보 처리방침의 변경">
            본 방침은 법령·서비스 변경에 따라 개정될 수 있으며, 변경 시 시행일과 변경 내용을 서비스 화면에 공지합니다.
            본 방침은 {EFFECTIVE_DATE}부터 시행합니다.
          </Article>
        </section>
      </main>

      <HomeFooter />
    </div>
  );
}

function Article({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="mt-7">
      <h3 className="text-[15px] font-semibold text-ink-deep">{title}</h3>
      <div className="mt-2 text-[13.5px] leading-relaxed text-charcoal-2">{children}</div>
    </article>
  );
}

function List({ items }: { items: ReadonlyArray<string> }) {
  return (
    <ol className="ml-4 list-decimal space-y-1.5 marker:text-charcoal-3">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ol>
  );
}
