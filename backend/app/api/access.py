from typing import Protocol

from app.api.errors import ApiError
from app.auth.service import Principal
from app.models import Membership, MembershipStatus, PermissionRole


class MembershipAccess(Protocol):
    @property
    def membership(self) -> Membership: ...

    @property
    def role(self) -> PermissionRole | None: ...


def require_active(principal: MembershipAccess) -> None:
    if principal.membership.removed_at:
        raise ApiError(403, "account_removed", "Este cadastro foi removido.")
    if principal.membership.status == MembershipStatus.SUSPENDED:
        raise ApiError(403, "account_suspended", "Seu acesso está suspenso.")
    if principal.membership.status != MembershipStatus.ACTIVE or not principal.role:
        raise ApiError(403, "approval_required", "Seu cadastro aguarda liberação.")


def require_permission(principal: MembershipAccess, permission: str) -> None:
    require_active(principal)
    permissions = set(principal.role.permissions if principal.role else [])
    if "*" not in permissions and permission not in permissions:
        raise ApiError(403, "permission_denied", "Você não tem permissão para esta ação.")


def require_any_permission(principal: Principal, *required: str) -> None:
    require_active(principal)
    permissions = set(principal.role.permissions if principal.role else [])
    if "*" not in permissions and permissions.isdisjoint(required):
        raise ApiError(403, "permission_denied", "Você não tem permissão para esta ação.")
