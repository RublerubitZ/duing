package com.duing.domain.assembly.service.dto.query;

import java.util.List;

/** 총회 화면 한 벌 — 공개 조회와 관리자 조회가 같은 모양이고, 공개 쪽은 숨긴 항목이 빠진다. */
public record AssemblyOverviewQuery(AssemblyInfoQuery info, AssemblyQuorumQuery quorum, AssemblySponsorshipQuery sponsorship,
                                    List<AssemblyPrepaidQuery> prepaids, List<AssemblyPostQuery> notices,
                                    List<AssemblyPostQuery> faqs, List<AssemblyDonationQuery> donations) {
}
