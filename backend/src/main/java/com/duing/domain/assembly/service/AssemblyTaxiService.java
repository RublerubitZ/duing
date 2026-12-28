package com.duing.domain.assembly.service;

import com.duing.domain.assembly.entity.AssemblyTaxiPotStatus;
import com.duing.domain.assembly.service.dto.command.CreateTaxiPotCommand;
import com.duing.domain.assembly.service.dto.command.SponsorTaxiPotCommand;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.IssuedSponsorshipQuery;
import com.duing.domain.assembly.service.dto.query.MyTaxiPotQuery;
import com.duing.domain.assembly.service.dto.query.TaxiPotQuery;
import java.util.List;
import org.springframework.data.domain.Page;

/** 재학생의 택시팟을 졸업생이 후원하는 1:1 매칭. 올리기는 재학생 인증이 필요하고, 후원은 이름·연락처만 받는다. */
public interface AssemblyTaxiService {

    List<TaxiPotQuery> list(boolean latestFirst);

    /** 재학생이 올린 진행 중 택시팟, 없으면 null. */
    MyTaxiPotQuery getMine(String token);

    Long create(String token, CreateTaxiPotCommand command);

    /** 재학생이 올린 택시팟을 취소한다 — 후원하던 졸업생의 자리도 함께 빈다. */
    void cancel(String token, Long potId);

    IssuedSponsorshipQuery sponsor(Long potId, SponsorTaxiPotCommand command);

    /** 이 후원 토큰으로 후원 중인 택시팟, 없으면 null. */
    MyTaxiPotQuery getSponsored(String sponsorToken);

    /** 후원을 취소하고 택시팟을 다시 모집 상태로 돌린다. */
    void withdrawSponsorship(String sponsorToken, Long potId);

    Page<AdminTaxiPotQuery> listForAdmin(AssemblyTaxiPotStatus status, int page, int size);

    void close(Long potId, String reason);
}
