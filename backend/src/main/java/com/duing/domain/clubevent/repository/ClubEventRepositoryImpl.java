package com.duing.domain.clubevent.repository;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.entity.QClub;
import com.duing.domain.clubevent.entity.AdminPublicEventStatus;
import com.duing.domain.clubevent.entity.QClubEvent;
import com.duing.domain.clubevent.service.dto.query.AdminPublicEventSearchCondition;
import com.querydsl.core.types.Projections;
import com.querydsl.core.types.dsl.BooleanExpression;
import com.querydsl.jpa.impl.JPAQueryFactory;
import java.time.LocalDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.support.PageableExecutionUtils;
import org.springframework.stereotype.Repository;
import org.springframework.util.StringUtils;

@Repository
@RequiredArgsConstructor
public class ClubEventRepositoryImpl implements ClubEventRepositoryCustom {

    private static final QClubEvent clubEvent = QClubEvent.clubEvent;
    private static final QClub club = QClub.club;

    private final JPAQueryFactory queryFactory;

    @Override
    public Page<AdminPublicEventRow> searchPublicForAdmin(
            AdminPublicEventSearchCondition condition, LocalDateTime now, Pageable pageable
    ) {
        BooleanExpression[] conditions = {
                clubEvent.publicEvent.isTrue(),
                // Club 의 @SQLRestriction 이 조인에 자동으로 걸리는지에 기대지 않는다(ClubEventRepository 의 같은 이유).
                club.deletedAt.isNull(),
                statusEq(condition.status(), now),
                StringUtils.hasText(condition.clubName())
                        ? club.name.containsIgnoreCase(condition.clubName().trim()) : null,
        };
        List<AdminPublicEventRow> content = queryFactory
                .select(Projections.constructor(AdminPublicEventRow.class, clubEvent, club.name, club.status))
                .from(clubEvent)
                .join(club).on(club.id.eq(clubEvent.clubId))
                .where(conditions)
                .orderBy(clubEvent.id.desc())
                .offset(pageable.getOffset())
                .limit(pageable.getPageSize())
                .fetch();
        var countQuery = queryFactory.select(clubEvent.count())
                .from(clubEvent)
                .join(club).on(club.id.eq(clubEvent.clubId))
                .where(conditions);
        return PageableExecutionUtils.getPage(content, pageable, countQuery::fetchOne);
    }

    // AdminPublicEventStatus#of 와 같은 순서 — 앞 상태가 아닌 것만 다음 상태로 센다.
    private static BooleanExpression statusEq(AdminPublicEventStatus status, LocalDateTime now) {
        if (status == null) {
            return null;
        }
        BooleanExpression notHidden = clubEvent.publicHiddenAt.isNull();
        BooleanExpression clubActive = club.status.eq(ClubStatus.ACTIVE);
        return switch (status) {
            case HIDDEN -> clubEvent.publicHiddenAt.isNotNull();
            case CLUB_INACTIVE -> notHidden.and(club.status.ne(ClubStatus.ACTIVE));
            case ENDED -> notHidden.and(clubActive).and(clubEvent.endAt.lt(now));
            case PUBLIC -> notHidden.and(clubActive).and(clubEvent.endAt.goe(now));
        };
    }
}
