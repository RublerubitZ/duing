package com.duing.domain.user.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 관리자 역할을 지정·해제할 수 있는 단 한 사람을 판정한다. 역할 변경(403)과 상세 화면의 버튼 노출이
 * 같은 판정을 쓰도록 한 곳에 둔다.
 */
@Component
public class AdminRoleManagerPolicy {

    private final long roleManagerUserId;

    // primitive long — 값이 비었거나 숫자가 아니면 기동이 실패해, 아무나 통과하는(fail-open) 상태가 생기지 않는다.
    public AdminRoleManagerPolicy(@Value("${duing.admin.role-manager-user-id}") long roleManagerUserId) {
        this.roleManagerUserId = roleManagerUserId;
    }

    public boolean isRoleManager(Long actorUserId) {
        return actorUserId != null && actorUserId == roleManagerUserId;
    }
}
