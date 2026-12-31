import calendar
import copy
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import resend
from datetime import datetime, timedelta, timezone
from email.utils import parseaddr
from enum import Enum
from pathlib import Path
from types import MappingProxyType
from urllib.parse import parse_qs, quote, urlparse
from uuid import UUID, uuid4

logger = logging.getLogger(__name__)


class Permission(Enum):
    """Capabilities granted to workspace roles and checked by API routes."""

    PLAY_READ = "play.read"
    PLAY_WRITE = "play.write"
    PLAY_DELETE = "play.delete"
    SCHEDULE_READ = "schedule.read"
    SCHEDULE_WRITE = "schedule.write"
    SCHEDULE_DELETE = "schedule.delete"
    GAMEPLAN_READ = "gameplan.read"
    GAMEPLAN_WRITE = "gameplan.write"
    GAMEPLAN_DELETE = "gameplan.delete"
    MEMBER_INVITE = "member.invite"
    MEMBER_REMOVE = "member.remove"
    WORKSPACE_SETTINGS = "workspace.settings"
    WORKSPACE_TRANSFER_OWNERSHIP = "workspace.transfer_ownership"


CONTENT_PERMISSIONS = frozenset({
    Permission.PLAY_READ, Permission.PLAY_WRITE, Permission.PLAY_DELETE,
    Permission.SCHEDULE_READ, Permission.SCHEDULE_WRITE, Permission.SCHEDULE_DELETE,
    Permission.GAMEPLAN_READ, Permission.GAMEPLAN_WRITE, Permission.GAMEPLAN_DELETE,
})
ROLE_PERMISSIONS = MappingProxyType({
    "owner": CONTENT_PERMISSIONS | frozenset({
        Permission.MEMBER_INVITE, Permission.MEMBER_REMOVE,
        Permission.WORKSPACE_SETTINGS, Permission.WORKSPACE_TRANSFER_OWNERSHIP,
    }),
    "coach": CONTENT_PERMISSIONS,
})
READ_PERMISSIONS = frozenset({Permission.PLAY_READ, Permission.SCHEDULE_READ, Permission.GAMEPLAN_READ})
CONTENT_ROUTE_PERMISSIONS = MappingProxyType({
    "playbooks": (Permission.PLAY_READ, Permission.PLAY_WRITE, Permission.PLAY_DELETE),
    "schedule-events": (Permission.SCHEDULE_READ, Permission.SCHEDULE_WRITE, Permission.SCHEDULE_DELETE),
    "game-plans": (Permission.GAMEPLAN_READ, Permission.GAMEPLAN_WRITE, Permission.GAMEPLAN_DELETE),
    "exports": (Permission.PLAY_READ, Permission.PLAY_READ, Permission.PLAY_DELETE),
})


def has_permission(role, permission):
    """Return whether a supported role grants the requested capability."""
    return isinstance(role, str) and isinstance(permission, Permission) and permission in ROLE_PERMISSIONS.get(role, frozenset())


def require_permission(workspace, role, permission):
    """Enforce role access together with the workspace's read/write entitlement."""
    if not has_permission(role, permission):
        raise AccountError("FORBIDDEN", "You do not have permission to perform this action", 403)
    if permission in READ_PERMISSIONS:
        if not can_read(workspace):
            raise AccountError("CONTENT_RETENTION_ENDED", "This workspace's eighteen-month content retention period has ended", 410)
    elif not can_edit(workspace):
        raise AccountError("SUBSCRIPTION_READ_ONLY", "This workspace is read-only until its subscription is active", 403)


def content_permission(path, method):
    """Resolve a content route and HTTP method to its required permission."""
    permissions = CONTENT_ROUTE_PERMISSIONS.get(path[0])
    if permissions is None or method not in {"GET", "POST", "PATCH", "DELETE"}:
        raise AccountError("FORBIDDEN", "This content operation is not supported", 403)
    return permissions[0 if method == "GET" else 2 if method == "DELETE" else 1]


def effective_permissions(workspace, role):
    """Return role permissions that remain available under the workspace plan."""
    readable, writable = can_read(workspace), can_edit(workspace)
    return frozenset(
        permission
        for permission in ROLE_PERMISSIONS.get(role, frozenset())
        if (readable if permission in READ_PERMISSIONS else writable)
    )
DEFAULT_LIMITS = {"playbooks": 100, "gamePlans": 100, "plays": 5000, "scoutPlays": 5000}
FREE_LIMITS = {"playbooks": 5, "gamePlans": 15, "plays": 500, "scoutPlays": 500}
TEAM_SEAT_LIMIT = 20
LIMIT_SETTINGS = {
    "playbooks": "CONTENT_LIMIT_PLAYBOOKS",
    "gamePlans": "CONTENT_LIMIT_GAME_PLANS",
    "plays": "CONTENT_LIMIT_PLAYS",
    "scoutPlays": "CONTENT_LIMIT_SCOUT_PLAYS",
}
PRICES = {"free": {"month": 0, "year": 0}, "individual": {"month": 999, "year": 9990}, "team": {"month": 2999, "year": 29990}}
SUPPORTED_GAME_TYPES = frozenset({"11v11", "7v7", "4v4_flag"})
DEFAULT_PREFERENCES = {"theme": "color", "fieldOrientation": "High School", "gameType": "11v11", "timezone": "UTC"}


def load_limits(environ=None):
    """Load per-entity limits, rejecting configured values that are not integers."""
    environ = os.environ if environ is None else environ
    limits = {}
    for entity, setting in LIMIT_SETTINGS.items():
        raw_value = environ.get(setting)
        if raw_value is None:
            limits[entity] = DEFAULT_LIMITS[entity]
            continue
        try:
            limit = int(raw_value)
        except (TypeError, ValueError):
            raise ValueError(f"{setting} must be a non-negative integer") from None
        if limit < 0:
            raise ValueError(f"{setting} must be a non-negative integer")
        limits[entity] = limit
    return limits


LIMITS = load_limits()
TEAM_LIMITS = {"playbooks": None, "gamePlans": None, "plays": None, "scoutPlays": None}


def limits_for_workspace(workspace):
    """Select the content limits associated with a workspace's subscription."""
    plan = workspace.get("subscription", {}).get("kind", workspace["kind"])
    if plan == "free":
        return FREE_LIMITS
    return TEAM_LIMITS if plan == "team" else LIMITS


def count_usage(storage, workspace):
    """Count records that consume capacity for the supplied workspace."""
    workspace_id = workspace["id"]
    return {
        entity: len([
            record for record in storage.list(entity, workspace_id=workspace_id)
            if entity != "playbooks" or not record.get("gameCardId")
        ])
        for entity in limits_for_workspace(workspace)
    }


class AccountError(Exception):
    """API error carrying a stable response code and HTTP status."""

    def __init__(self, code, message, status=400):
        super().__init__(message)
        self.code = code
        self.status = status


def timestamp():
    """Return the current UTC time as an aware datetime."""
    return datetime.now(timezone.utc)


def parse_date(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else None


def add_months(value, count):
    """Add calendar months while clamping the day to the destination month."""
    month_index = value.year * 12 + value.month - 1 + count
    year, month = divmod(month_index, 12)
    month += 1
    return value.replace(year=year, month=month, day=min(value.day, calendar.monthrange(year, month)[1]))


def personal_id(user_id):
    return "individual-" + hashlib.sha256(user_id.encode()).hexdigest()[:32]


def membership_id(user_id, workspace_id):
    return hashlib.sha256(f"{user_id}:{workspace_id}".encode()).hexdigest()


def is_mock():
    return os.getenv("BILLING_MODE", "mock" if os.getenv("AUTH_MODE") == "development" else "paddle") == "mock"


def local_invite_capture():
    """Report whether invitation email should be captured in an isolated local run."""
    local = os.getenv("APP_ENVIRONMENT", "").lower() in {"local", "test"}
    deployed = bool(os.getenv("WEBSITE_SITE_NAME") or os.getenv("WEBSITE_INSTANCE_ID"))
    return not deployed and (os.getenv("AUTH_MODE", "").lower() == "development" or
                             (local and os.getenv("AUTH_MODE", "").lower() == "entra"))


def validate_environment(endpoint=None):
    """Reject mock billing or development authentication in deployed environments."""
    from urllib.parse import urlparse

    development = os.getenv("AUTH_MODE") == "development"
    deployed = bool(os.getenv("WEBSITE_SITE_NAME") or os.getenv("WEBSITE_INSTANCE_ID"))
    environment = os.getenv("APP_ENVIRONMENT", "local" if development and not deployed else "production")
    if (development or is_mock()) and (deployed or environment not in {"local", "test"}):
        raise RuntimeError("Development authentication and mock billing are restricted to local/test runtimes")
    if is_mock() and (not development or (endpoint and urlparse(endpoint).hostname not in {"localhost", "127.0.0.1", "::1", "host.docker.internal"})):
        raise RuntimeError("Mock billing requires development authentication and isolated local storage")


def new_subscription(kind, fixture=False):
    """Create the initial subscription record for a plan or local fixture."""
    if kind == "free":
        return {
            "status": "free", "interval": None, "source": "free", "periodEndsAt": None,
            "trialStartedAt": None, "trialEndsAt": None, "cancelAtPeriodEnd": False, "kind": "free",
        }
    current = timestamp()
    return {
        "status": "active" if fixture else "trialing",
        "interval": "year" if fixture else None,
        "source": "development_fixture" if fixture else "trial",
        "periodEndsAt": add_months(current, 12).isoformat() if fixture else None,
        "trialStartedAt": None,
        "trialEndsAt": None,
        "cancelAtPeriodEnd": False,
        "kind": kind,
    }


def ensure_user(storage, identity):
    """Ensure the profile and initial workspace records exist for an identity."""
    user_id = identity["userId"]
    profile = storage.get("profiles", user_id)
    initialized = False
    if profile is not None:
        email_needs_update = not profile.get("email") and bool(identity.get("email"))
        verified_email = bool(profile.get("email")) and identity.get("emailVerified") is True and identity.get("email", "").casefold() == profile["email"]
        initialized = not email_needs_update and profile.get("emailVerified") is verified_email
    if initialized and os.getenv("AUTH_MODE", "").lower() != "entra":
        workspace_id = personal_id(user_id)
        initialized = storage.get("workspaces", workspace_id) is not None and storage.get("memberships", membership_id(user_id, workspace_id)) is not None
        fixture = is_mock() and user_id == os.getenv("DEV_USER_ID", "local-coach")
        demo_plan = {"local-demo-free": "free", "local-demo-individual": "individual", "local-demo-team": "team"}.get(user_id) if is_mock() and os.getenv("AUTH_MODE") == "development" else None
        if initialized and (fixture or demo_plan == "team"):
            team_id = "local-team-" + hashlib.sha256(user_id.encode()).hexdigest()[:24]
            initialized = storage.get("workspaces", team_id) is not None and storage.get("memberships", membership_id(user_id, team_id)) is not None
    if initialized:
        return profile
    with storage.guard("user:" + user_id):
        return _ensure_user_records(storage, identity)


def _ensure_user_records(storage, identity):
    """Create or repair identity records while the caller holds the user guard."""
    user_id = identity["userId"]
    profile = storage.get("profiles", user_id)
    if profile is None:
        profile = storage.save("profiles", {
            "id": user_id, "name": identity["name"], "email": identity.get("email", ""),
            "emailVerified": bool(identity.get("email")) and identity.get("emailVerified") is True,
            "coachingTitle": "", "preferences": dict(DEFAULT_PREFERENCES),
        })
    else:
        changed = False
        if not profile.get("email") and identity.get("email"):
            profile["email"] = identity["email"]
            changed = True
        verified_email = bool(profile.get("email")) and identity.get("emailVerified") is True and identity.get("email", "").casefold() == profile["email"].casefold()
        if profile.get("emailVerified") is not verified_email:
            profile["emailVerified"] = verified_email
            changed = True
        if changed:
            profile = storage.save("profiles", profile)
    if os.getenv("AUTH_MODE", "").lower() == "entra":
        return profile

    workspace_id = personal_id(user_id)
    fixture = is_mock() and user_id == os.getenv("DEV_USER_ID", "local-coach")
    demo_plan = {"local-demo-free": "free", "local-demo-individual": "individual", "local-demo-team": "team"}.get(user_id) if is_mock() and os.getenv("AUTH_MODE") == "development" else None
    if storage.get("workspaces", workspace_id) is None:
        storage.save("workspaces", {
            "id": workspace_id, "name": "Individual" if demo_plan == "individual" else "Free" if demo_plan else "Individual", "kind": "individual", "ownerId": user_id,
            "defaults": {}, "suggestionLists": copy.deepcopy(DEFAULT_SUGGESTION_LISTS),
            "subscription": new_subscription("individual", True) if demo_plan == "individual" else new_subscription("free"),
            "createdAt": timestamp().isoformat(),
        })
    if storage.get("memberships", membership_id(user_id, workspace_id)) is None:
        joined_at = timestamp().isoformat()
        storage.save("memberships", {"id": membership_id(user_id, workspace_id), "userId": user_id, "workspaceId": workspace_id, "role": "owner", "joinedAt": joined_at, "ownerSince": joined_at})
    if fixture or demo_plan == "team":
        team_id = "local-team-" + hashlib.sha256(user_id.encode()).hexdigest()[:24]
        if storage.get("workspaces", team_id) is None:
            storage.save("workspaces", {
                "id": team_id, "name": "Local Team", "kind": "team", "ownerId": user_id,
                "defaults": {}, "suggestionLists": copy.deepcopy(DEFAULT_SUGGESTION_LISTS),
                "subscription": new_subscription("team", True), "createdAt": timestamp().isoformat(),
            })
            joined_at = timestamp().isoformat()
            storage.save("memberships", {"id": membership_id(user_id, team_id), "userId": user_id, "workspaceId": team_id, "role": "owner", "joinedAt": joined_at, "ownerSince": joined_at})
    return profile


def is_product_owner(identity):
    """Check tenant-scoped object IDs or verified allowlisted emails for owner access."""
    if os.getenv("AUTH_MODE", "").lower() != "entra" or not isinstance(identity, dict):
        return False
    external = identity.get("externalIdentity", {})
    tenant_id = os.getenv("ENTRA_TENANT_ID", "").strip().casefold()
    if (
        not tenant_id
        or not isinstance(external, dict)
        or str(external.get("tenantId", "")).casefold() != tenant_id
    ):
        return False
    object_ids = {
        value.strip().casefold()
        for value in os.getenv("PRODUCT_OWNER_OBJECT_IDS", "").split(",")
        if value.strip()
    }
    object_id = os.getenv("PRODUCT_OWNER_OBJECT_ID", "").strip().casefold()
    if object_id:
        object_ids.add(object_id)
    if str(external.get("objectId", "")).casefold() in object_ids:
        return True
    emails = {"ssbreon@hotmail.com", "ssbreon+test@hotmail.com", "ssbbreon@gmail.com"}
    emails.update(email.strip().casefold() for email in os.getenv("PRODUCT_OWNER_EMAIL_WHITELIST", "").split(",") if email.strip())
    return identity.get("emailVerified") is True and identity.get("email", "").strip().casefold() in emails


def early_access_enabled(workspace):
    """Support both current and legacy Early Access workspace flags."""
    return workspace.get("earlyAccessEnabled") is True or workspace.get("alphaEnabled") is True


def _create_product_owner(storage, user_id, workspace_name):
    return _create_early_access_team(storage, user_id, workspace_name, "operator-bootstrap")


def _create_early_access_team(storage, user_id, workspace_name, approved_by):
    """Create the initial Early Access Team and Owner membership atomically."""
    if not isinstance(user_id, str) or not user_id or storage.get("profiles", user_id) is None:
        raise AccountError("USER_NOT_FOUND", "The signed-in user profile must exist before Product Owner bootstrap", 404)
    if not isinstance(workspace_name, str) or not 1 <= len(workspace_name.strip()) <= 120:
        raise AccountError("VALIDATION_ERROR", "A Team workspace name is required (maximum 120 characters)")
    with storage.guard("early-access-team:" + user_id):
        existing_teams = [
            member
            for member in storage.list("memberships")
            if member["userId"] == user_id
            and (storage.get("workspaces", member["workspaceId"]) or {}).get("kind") == "team"
        ]
        if existing_teams:
            if len(existing_teams) == 1:
                member = existing_teams[0]
                existing = storage.get("workspaces", member["workspaceId"])
                if existing and early_access_enabled(existing) and member.get("role") == "owner":
                    return summary(storage, existing, "owner")
            raise AccountError("TEAM_MEMBERSHIP_EXISTS", "The user already belongs to a Team workspace", 409)
        workspace_id = "early-access-team-" + hashlib.sha256(user_id.encode()).hexdigest()[:24]
        workspace = storage.get("workspaces", workspace_id)
        if workspace is None:
            workspace = {
                "id": workspace_id,
                "name": workspace_name.strip(),
                "kind": "team",
                "ownerId": user_id,
                "defaults": {},
                "suggestionLists": copy.deepcopy(DEFAULT_SUGGESTION_LISTS),
                "subscription": {
                    "status": "active", "interval": None, "source": "early_access", "periodEndsAt": None,
                    "trialStartedAt": None, "trialEndsAt": None, "cancelAtPeriodEnd": False, "kind": "team",
                },
                "earlyAccessEnabled": True,
                "earlyAccessApprovedAt": timestamp().isoformat(),
                "earlyAccessApprovedBy": approved_by,
                "createdAt": timestamp().isoformat(),
            }
            storage.save("workspaces", workspace)
        elif (
            workspace.get("kind") != "team"
            or workspace.get("ownerId") != user_id
            or not early_access_enabled(workspace)
        ):
            raise AccountError("PRODUCT_OWNER_BOOTSTRAP_CONFLICT", "The deterministic Early Access workspace ID is already in use", 409)
        member_id = membership_id(user_id, workspace_id)
        member = storage.get("memberships", member_id)
        if member is None:
            joined_at = timestamp().isoformat()
            storage.save("memberships", {
                "id": member_id, "userId": user_id, "workspaceId": workspace_id, "role": "owner", "joinedAt": joined_at, "ownerSince": joined_at,
            })
        elif member.get("workspaceId") != workspace_id or member.get("role") != "owner":
            raise AccountError("PRODUCT_OWNER_BOOTSTRAP_CONFLICT", "The initial Owner membership is inconsistent", 409)
        return summary(storage, workspace, "owner")


def bootstrap_product_owner(storage, user_id, workspace_name="Blitzboard Founding Team"):
    """Bootstrap a Product Owner only in a local or test Entra environment."""
    deployed = bool(os.getenv("WEBSITE_SITE_NAME") or os.getenv("WEBSITE_INSTANCE_ID"))
    if (
        os.getenv("AUTH_MODE", "").lower() != "entra"
        or deployed
        or os.getenv("APP_ENVIRONMENT", "").lower() not in {"local", "test"}
    ):
        raise AccountError("PRODUCT_OWNER_BOOTSTRAP_LOCAL_ONLY", "Product Owner bootstrap is restricted to local Entra testing", 403)
    return _create_product_owner(storage, user_id, workspace_name)


def bootstrap_configured_product_owner(storage, identity):
    """Create the configured owner's local Early Access Team when eligible."""
    if not is_product_owner(identity):
        return None
    user_id = identity.get("userId")
    if not isinstance(user_id, str) or not user_id.startswith("entra-"):
        return None
    profile = storage.get("profiles", user_id)
    if not profile:
        return None
    with storage.guard("product-owner-bootstrap"):
        if any(member.get("userId") == user_id and storage.get("workspaces", member["workspaceId"])
               for member in storage.list("memberships")):
            return None
        return _create_product_owner(storage, user_id, "Blitzboard Founding Team")


def entra_workspace_allowed(workspace, member, user_id):
    """Check whether an Entra identity may enter this workspace during Early Access."""
    if early_access_enabled(workspace):
        return True
    subscription = workspace.get("subscription", {})
    return (
        workspace.get("kind") == "individual"
        and workspace.get("ownerId") == user_id
        and member.get("role") == "owner"
        and subscription.get("kind") == "free"
    )


def accessible(storage, user_id):
    """List the supported workspaces the user is currently allowed to access."""
    result = []
    for member in storage.list("memberships"):
        if member["userId"] == user_id and isinstance(member.get("role"), str) and member["role"] in ROLE_PERMISSIONS:
            workspace = storage.get("workspaces", member["workspaceId"])
            if os.getenv("AUTH_MODE", "").lower() == "entra" and (
                    not workspace or not entra_workspace_allowed(workspace, member, user_id)):
                continue
            if workspace:
                result.append(summary(storage, workspace, member["role"]))
    return sorted(result, key=lambda workspace: (workspace["kind"] != "individual", workspace["name"]))


def select_workspace(storage, identity, requested=None):
    """Resolve the requested workspace or choose the user's default accessible one."""
    entra_mode = os.getenv("AUTH_MODE", "").lower() == "entra"
    if entra_mode and not requested:
        available = []
        for candidate in storage.list("memberships"):
            if candidate["userId"] != identity["userId"] or candidate.get("role") not in ROLE_PERMISSIONS:
                continue
            candidate_workspace = storage.get("workspaces", candidate["workspaceId"])
            if candidate_workspace and entra_workspace_allowed(candidate_workspace, candidate, identity["userId"]):
                available.append(candidate)
        if not available:
            raise AccountError("ALPHA_ACCESS_REQUIRED", "Blitzboard Early Access is invite-only. Ask a Team Owner for an invitation.", 403)
        available.sort(key=lambda candidate: (
            storage.get("workspaces", candidate["workspaceId"]).get("kind") != "individual",
            storage.get("workspaces", candidate["workspaceId"]).get("name", ""),
        ))
        workspace_id = available[0]["workspaceId"]
    else:
        workspace_id = requested or personal_id(identity["userId"])
    member = storage.get("memberships", membership_id(identity["userId"], workspace_id))
    workspace = copy.deepcopy(storage.get("workspaces", workspace_id))
    if member is None or workspace is None:
        raise AccountError("FORBIDDEN", "You do not have access to this workspace", 403)
    if not isinstance(member.get("role"), str) or member["role"] not in ROLE_PERMISSIONS:
        raise AccountError("FORBIDDEN", "This workspace membership role is not supported", 403)
    if entra_mode and not entra_workspace_allowed(workspace, member, identity["userId"]):
        raise AccountError("FORBIDDEN", "This workspace is not enabled for Early Access", 403)
    if workspace["subscription"].get("source") == "development_fixture" and not is_mock():
        raise AccountError("FORBIDDEN", "Local fixture access is unavailable in this billing mode", 403)
    return workspace, member["role"]


def can_edit(workspace):
    """Determine whether a subscription currently permits workspace edits."""
    if early_access_enabled(workspace):
        return True
    subscription = workspace["subscription"]
    if subscription.get("kind") == "free":
        return True
    current = timestamp()
    if subscription["status"] == "trialing":
        end = parse_date(subscription.get("trialEndsAt"))
        return end is not None and current < end
    if subscription["status"] == "active":
        end = parse_date(subscription.get("periodEndsAt"))
        return end is not None and current < end
    if subscription["status"] == "past_due":
        failure = parse_date(subscription.get("paymentFailedAt"))
        return failure is not None and current < failure + timedelta(days=7)
    return False


def retention_deadline(workspace):
    """Return the end of the read-only content-retention window, if applicable."""
    if can_edit(workspace):
        return None
    subscription = workspace["subscription"]
    end = parse_date(subscription.get("readOnlySince") or subscription.get("trialEndsAt") or subscription.get("periodEndsAt"))
    if subscription["status"] == "past_due" and subscription.get("paymentFailedAt"):
        end = parse_date(subscription["paymentFailedAt"]) + timedelta(days=7)
    return add_months(end, 18) if end else None


def can_read(workspace):
    """Check whether retained content is still available for reading."""
    deadline = retention_deadline(workspace)
    return deadline is None or timestamp() < deadline


def belongs(record, workspace):
    """Check workspace ownership, including legacy personal records."""
    if record.get("workspaceId"):
        return record["workspaceId"] == workspace["id"]
    return workspace["kind"] == "individual" and record.get("ownerId") == workspace["ownerId"]


def summary(storage, workspace, role):
    """Build the workspace payload exposed to the signed-in client."""
    subscription = dict(workspace["subscription"])
    writable = can_edit(workspace)
    permissions = effective_permissions(workspace, role)
    scouting_tendencies = workspace.get("scoutingTendencies", {})
    if isinstance(scouting_tendencies, str):
        scouting_tendencies = {"offense.formation": scouting_tendencies}
    if not writable and (subscription["status"] in {"active", "past_due"} or (subscription["status"] == "trialing" and subscription.get("trialStartedAt"))):
        subscription["status"] = "expired"
    public = {"id": workspace["id"], "name": workspace["name"], "kind": workspace["kind"], "role": role,
              "alphaEnabled": early_access_enabled(workspace),
              "earlyAccessEnabled": early_access_enabled(workspace),
              "defaults": workspace.get("defaults", {}),
              "suggestionLists": workspace.get("suggestionLists", {"location": []}),
              "scoutingTendencies": scouting_tendencies, "subscription": subscription,
              "permissions": sorted(permission.value for permission in permissions),
              "capabilities": {"edit": Permission.PLAY_WRITE in permissions,
                               "delete": Permission.PLAY_DELETE in permissions,
                               "manageTeam": workspace["kind"] == "team" and Permission.WORKSPACE_SETTINGS in permissions,
                               "billing": has_permission(role, Permission.WORKSPACE_SETTINGS)}}
    limits = limits_for_workspace(workspace)
    public["usage"] = count_usage(storage, workspace)
    public["limits"] = dict(limits)
    public["seatLimit"] = TEAM_SEAT_LIMIT if workspace["kind"] == "team" else 1
    public["seatsUsed"] = sum(member["workspaceId"] == workspace["id"] for member in storage.list("memberships")) + len(pending_invites(storage, workspace["id"]))
    plan = subscription.get("kind", workspace["kind"])
    public["prices"] = dict(PRICES[plan])
    deadline = retention_deadline(workspace)
    public["deletionDueAt"] = deadline.isoformat() if deadline else None
    return public


def enter_workspace(storage, workspace):
    """Start the trial clock the first time a user enters the workspace."""
    subscription = workspace["subscription"]
    if subscription["status"] == "trialing" and not subscription.get("trialStartedAt"):
        current = timestamp()
        subscription["trialStartedAt"] = current.isoformat()
        subscription["trialEndsAt"] = (current + timedelta(days=14)).isoformat()
        storage.save("workspaces", workspace)


def validate_preferences(payload):
    """Filter and validate supported user preference fields."""
    allowed = {}
    if "gameType" in payload:
        if payload["gameType"] not in SUPPORTED_GAME_TYPES:
            raise AccountError("VALIDATION_ERROR", "Unknown game type")
        allowed["gameType"] = payload["gameType"]
    if "theme" in payload:
        if payload["theme"] not in {"color", "printerFriendly", "blackboard"}:
            raise AccountError("VALIDATION_ERROR", "Unknown diagram theme")
        allowed["theme"] = payload["theme"]
    if "fieldOrientation" in payload:
        if payload["fieldOrientation"] not in {"High School", "NCAA", "NFL"}:
            raise AccountError("VALIDATION_ERROR", "Unknown field orientation")
        allowed["fieldOrientation"] = payload["fieldOrientation"]
    if "timezone" in payload:
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
        try:
            if payload["timezone"] != "UTC":
                ZoneInfo(payload["timezone"])
        except (ZoneInfoNotFoundError, TypeError, ValueError):
            raise AccountError("VALIDATION_ERROR", "Unknown timezone") from None
        allowed["timezone"] = payload["timezone"]
    return allowed


def validate_suggestion_lists(payload):
    """Validate suggestion categories and return trimmed, unique values."""
    fields = {"location", "period", "activityGroup", "offFormation", "offPlay", "defFront", "defStunt", "defCoverage"}
    if not isinstance(payload, dict) or set(payload) - fields:
        raise AccountError("VALIDATION_ERROR", "Suggestion lists contain an unsupported field")
    allowed = {}
    for field, values in payload.items():
        if not isinstance(values, list) or len(values) > 100:
            raise AccountError("VALIDATION_ERROR", f"{field.title()} suggestions must be a list of at most 100 items")
        if any(not isinstance(value, str) or len(value.strip()) > 120 for value in values):
            raise AccountError("VALIDATION_ERROR", f"{field.title()} suggestions must be text no longer than 120 characters")
        allowed[field] = list(dict.fromkeys(value.strip() for value in values if value.strip()))
    return allowed


def load_default_suggestion_lists():
    """Load the checked-in defaults from either supported repository layout."""
    module_directory = Path(__file__).resolve().parent
    candidates = (
        module_directory / "Data" / "default-suggestion-lists.json",
        module_directory.parent / "Data" / "default-suggestion-lists.json",
    )
    for path in candidates:
        if path.is_file():
            with path.open(encoding="utf-8") as source:
                return validate_suggestion_lists(json.load(source))
    raise FileNotFoundError("Data/default-suggestion-lists.json was not found")


DEFAULT_SUGGESTION_LISTS = load_default_suggestion_lists()


def validate_scouting_tendencies(value):
    """Normalize legacy scouting text and validate configured template values."""
    template_ids = {
        "offense.formation", "offense.down-distance", "offense.field-position", "offense.game-situation", "offense.concepts",
        "defense.fronts", "defense.down-distance", "defense.field-position", "defense.game-situation", "defense.coverages-pressures",
        "special-teams.situations", "special-teams.formations", "special-teams.direction-placement", "special-teams.returns", "special-teams.fakes-specials",
    }
    if isinstance(value, str):
        value = {"offense.formation": value}
    if not isinstance(value, dict) or set(value) - template_ids:
        raise AccountError("VALIDATION_ERROR", "Scouting tendencies contain an unsupported template")
    if any(not isinstance(text, str) or len(text) > 10000 for text in value.values()):
        raise AccountError("VALIDATION_ERROR", "Scouting tendencies must be text no longer than 10000 characters")
    return value


def pending_invites(storage, workspace_id):
    """Return unexpired invitations that still reserve workspace seats."""
    return [
        invite
        for invite in storage.list("invitations")
        if invite["workspaceId"] == workspace_id
        and invite["status"] == "pending"
        and timestamp() < parse_date(invite["expiresAt"])
    ]


def outbox_cipher():
    """Create the cipher used to protect invitation payloads in storage."""
    from cryptography.fernet import Fernet
    key = os.getenv("EMAIL_OUTBOX_KEY")
    if not key and local_invite_capture():
        secret = os.getenv("DEV_AUTH_SECRET", "")
        if secret:
            key = base64.urlsafe_b64encode(hashlib.sha256(("local-email:" + secret).encode()).digest()).decode()
    if not key:
        raise AccountError("EMAIL_NOT_CONFIGURED", "Encrypted email outbox is not configured", 503)
    return Fernet(key.encode())


def send_transactional_email(email, subject, text, idempotency_key, category_name):
    """Send email through the configured provider and translate provider failures."""
    api_key = os.getenv("RESEND_API_KEY", "").strip()
    sender = os.getenv("RESEND_FROM_EMAIL", "").strip()
    if not api_key or not sender:
        raise AccountError("EMAIL_NOT_CONFIGURED", "Verification email is not configured", 503)
    resend.api_key = api_key
    try:
        resend.Emails.send({
            "from": sender,
            "to": [email],
            "subject": subject,
            "text": text,
        }, {"idempotency_key": idempotency_key})
    except resend.exceptions.ResendError as error:
        status = error.code if isinstance(error.code, int) and 100 <= error.code <= 599 else "unknown"
        category = "network" if error.error_type == "HttpClientError" else "provider"
        logger.warning("%s email failed: category=%s status=%s", category_name, category, status)
        raise AccountError("EMAIL_DELIVERY_FAILED", "Unable to send the verification email. Please try again later", 503) from None
    except (ValueError, RuntimeError) as error:
        logger.warning("%s email failed: category=%s status=unknown", category_name, "network" if isinstance(error, RuntimeError) else "request")
        raise AccountError("EMAIL_DELIVERY_FAILED", "Unable to send the verification email. Please try again later", 503) from None


def send_invitation_verification(email, code, request_id):
    """Send a short-lived verification code for invitation acceptance."""
    send_transactional_email(
        email, "Your Blitzboard invitation verification code",
        f"Your Blitzboard verification code is {code}. It expires in 10 minutes. If you did not request it, ignore this email.",
        "invitation-verification/" + request_id, "Verification",
    )


def send_invitation_email(payload, request_id):
    """Format and send an invitation message using its idempotency key."""
    invitation_text = ("You have been invited to create your own Early Access Team on Blitzboard Studio as its Owner."
                       if payload.get("role") == "owner" else f"You have been invited to join {payload['teamName']} on Blitzboard Studio as a Coach.")
    text = (f"{invitation_text}\n\n"
            f"Accept the invitation: {payload['acceptUrl']}\n\n"
            "Sign in with the invited email address to join. "
            "If you did not expect this invitation, you can ignore this email.")
    send_transactional_email(payload["to"], "Your Blitzboard team invitation", text, "invitation/" + request_id, "Invitation")


def invitation_delivery_mode():
    """Resolve the configured invitation delivery mode for this environment."""
    configured = os.getenv("INVITATION_DELIVERY_MODE", "").strip().lower()
    if not configured:
        return "capture" if local_invite_capture() else "manual"
    if configured not in {"capture", "manual", "resend"} or (configured == "capture" and not local_invite_capture()):
        raise AccountError("EMAIL_NOT_CONFIGURED", "Invitation delivery mode is invalid", 503)
    return configured


def deliver_invitation(storage, invite, message):
    """Decrypt, validate, and deliver an outbox message for its invitation."""
    from cryptography.fernet import InvalidToken
    try:
        payload = json.loads(outbox_cipher().decrypt(message["payload"].encode()))
        url = payload.get("acceptUrl") if isinstance(payload, dict) else None
        recipient = payload.get("to") if isinstance(payload, dict) else None
        tokens = parse_qs(urlparse(url).fragment).get("invite", []) if isinstance(url, str) else []
        if (
            len(tokens) != 1
            or not isinstance(recipient, str)
            or recipient.casefold() != invite["email"].casefold()
            or not secrets.compare_digest(hashlib.sha256(tokens[0].encode()).hexdigest(), invite["tokenHash"])
        ):
            raise ValueError("Invalid invitation message")
        send_invitation_email(payload, message["id"])
        message["status"] = "sent"
    except (InvalidToken, ValueError, KeyError, TypeError, AttributeError, AccountError):
        message["status"] = "failed"
    message["lastAttemptAt"] = timestamp().isoformat()
    storage.save("outbox", message)
    return message["status"]


def invitation_origin():
    """Return a validated public callback origin for invitation links."""
    capture = local_invite_capture()
    origin = os.getenv("APP_PUBLIC_URL", "http://localhost:5173" if capture else "")
    try:
        parsed = urlparse(origin)
        valid_origin = (
            bool(parsed.hostname)
            and bool(parsed.netloc)
            and parsed.port != 0
            and not parsed.username
            and not parsed.password
            and not parsed.query
            and not parsed.fragment
            and parsed.path in {"", "/"}
            and not any(character.isspace() for character in origin)
            and (
                parsed.scheme == "https"
                or (capture and parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1"})
            )
        )
    except ValueError:
        valid_origin = False
    if not valid_origin:
        raise AccountError("EMAIL_NOT_CONFIGURED", "A trusted application URL is required", 503)
    return origin.rstrip("/")


def queue_invitation(storage, identity, workspace, email, role, existing=None):
    """Persist a hashed invitation token and enqueue its encrypted delivery payload."""
    cipher = outbox_cipher()
    delivery_mode = invitation_delivery_mode()
    origin = invitation_origin()
    current = timestamp()
    token = secrets.token_urlsafe(32)
    invite = {"id": existing["id"] if existing else str(uuid4()), "workspaceId": workspace["id"],
              "email": email, "role": role, "status": "pending", "invitedBy": identity["userId"],
              "createdAt": existing["createdAt"] if existing else current.isoformat(), "lastSentAt": current.isoformat(),
              "expiresAt": (current + timedelta(days=7)).isoformat(), "tokenHash": hashlib.sha256(token.encode()).hexdigest()}
    if role == "owner":
        invite["invitationType"] = "early_access_team"
    if existing and existing.get("_etag"):
        invite["_etag"] = existing["_etag"]
    payload = {"to": email, "subject": f"Invitation to {workspace['name']}", "teamName": workspace["name"],
               "inviterName": identity["name"], "role": role, "expiresAt": invite["expiresAt"],
               "acceptUrl": origin + "/#invite=" + quote(token)}
    storage.save("invitations", invite)
    if existing:
        for message in storage.list("outbox"):
            if message.get("invitationId") == existing["id"]:
                storage.delete("outbox", message["id"])
        if storage.get("invitationChallenges", existing["id"]):
            storage.delete("invitationChallenges", existing["id"])
    message = {"id": str(uuid4()), "workspaceId": workspace["id"], "invitationId": invite["id"],
               "status": "captured" if delivery_mode == "capture" else "pending",
               "privateDelivery": delivery_mode == "resend",
               "createdAt": current.isoformat(), "payload": cipher.encrypt(json.dumps(payload).encode()).decode()}
    storage.save("outbox", message)
    delivery_status = deliver_invitation(storage, invite, message) if delivery_mode == "resend" else message["status"]
    result = {key: value for key, value in invite.items() if key != "tokenHash"}
    if delivery_mode == "resend":
        result["deliveryStatus"] = delivery_status
    return result


def invitation_link(storage, workspace, invite):
    """Return a validated manual invitation URL without exposing stored token hashes."""
    if invite.get("status") != "pending" or timestamp() >= parse_date(invite.get("expiresAt")):
        raise AccountError("INVITATION_CLOSED", "Invitation link is no longer available", 409)
    message = next((entry for entry in storage.list("outbox")
                    if entry.get("invitationId") == invite["id"]
                    and entry.get("workspaceId") == workspace["id"]), None)
    if not message:
        raise AccountError("INVITATION_LINK_UNAVAILABLE", "Invitation link is unavailable", 503)
    if message.get("privateDelivery") is True:
        raise AccountError("INVITATION_LINK_UNAVAILABLE", "Invitation link is unavailable for email delivery", 403)
    from cryptography.fernet import InvalidToken
    try:
        payload = json.loads(outbox_cipher().decrypt(message["payload"].encode()))
        url = payload.get("acceptUrl") if isinstance(payload, dict) else None
        recipient = payload.get("to") if isinstance(payload, dict) else None
        tokens = parse_qs(urlparse(url).fragment).get("invite", []) if isinstance(url, str) else []
    except (InvalidToken, ValueError, KeyError, TypeError, AttributeError):
        raise AccountError("INVITATION_LINK_UNAVAILABLE", "Invitation link is unavailable", 503) from None
    token_hash = invite.get("tokenHash")
    if (
        not isinstance(url, str)
        or not url.startswith("https://")
        or len(tokens) != 1
        or not isinstance(token_hash, str)
        or not secrets.compare_digest(hashlib.sha256(tokens[0].encode()).hexdigest(), token_hash)
        or not isinstance(recipient, str)
        or recipient.casefold() != invite.get("email", "").casefold()
    ):
        raise AccountError("INVITATION_LINK_UNAVAILABLE", "Invitation link is unavailable", 503)
    return {"url": url}, 200


def invitation_for_token(storage, token):
    """Find an invitation by constant-time comparison of its stored token digests."""
    if not isinstance(token, str) or not 20 <= len(token) <= 200:
        raise AccountError("INVALID_INVITATION", "Invitation link is invalid", 400)
    digest = hashlib.sha256(token.encode()).hexdigest()
    invite = next((item for item in storage.list("invitations")
                   if secrets.compare_digest(item.get("tokenHash", ""), digest)
                   or secrets.compare_digest(item.get("manualTokenHash", ""), digest)), None)
    if not invite:
        raise AccountError("INVALID_INVITATION", "Invitation link is invalid or has been replaced", 400)
    return invite, digest


def preview_invitation(storage, identity, payload):
    """Validate invitation state and signed-in recipient before showing its role."""
    invite, digest = invitation_for_token(storage, payload.get("token"))
    manual = secrets.compare_digest(invite.get("manualTokenHash", ""), digest)
    manual_expiry = parse_date(invite.get("manualExpiresAt")) if manual else None
    current = timestamp()
    if (
        invite["status"] != "pending"
        or current >= parse_date(invite["expiresAt"])
        or (manual and (not manual_expiry or current >= manual_expiry))
    ):
        raise AccountError("INVITATION_EXPIRED", "Invitation has expired, been revoked, or already been used", 409)
    if identity.get("email", "").casefold() != invite["email"].casefold():
        raise AccountError("INVITED_EMAIL_REQUIRED", "Sign in with the email address that received this invitation", 403)
    team_invite = invite.get("invitationType") == "early_access_team" and invite.get("role") == "owner"
    if invite.get("role") != "coach" and not team_invite:
        raise AccountError("INVALID_INVITATION", "Invitation role is not supported", 400)
    return {"role": invite["role"], "invitationType": "early_access_team" if team_invite else "team"}, 200


def verification_digest(invite_id, user_id, token_digest, code):
    """Bind a verification code digest to its invite, identity, and token."""
    key = os.getenv("EMAIL_OUTBOX_KEY", "")
    if not key:
        raise AccountError("EMAIL_NOT_CONFIGURED", "Verification email is not configured", 503)
    outbox_cipher()
    message = json.dumps([invite_id, user_id, token_digest, code], separators=(",", ":")).encode()
    return hmac.new(key.encode(), message, hashlib.sha256).hexdigest()


def invitation_was_emailed(storage, invite, digest):
    """Confirm a pending invitation was privately delivered to its intended address."""
    message = next((entry for entry in storage.list("outbox")
                    if entry.get("invitationId") == invite["id"]
                    and entry.get("workspaceId") == invite["workspaceId"]
                    and entry.get("status") == "sent" and entry.get("privateDelivery") is True), None)
    if not message or invitation_delivery_mode() != "resend":
        return False
    from cryptography.fernet import InvalidToken
    try:
        payload = json.loads(outbox_cipher().decrypt(message["payload"].encode()))
        url = payload.get("acceptUrl") if isinstance(payload, dict) else None
        recipient = payload.get("to") if isinstance(payload, dict) else None
        tokens = parse_qs(urlparse(url).fragment).get("invite", []) if isinstance(url, str) else []
        return (len(tokens) == 1 and isinstance(recipient, str)
                and recipient.casefold() == invite["email"].casefold()
                and secrets.compare_digest(hashlib.sha256(tokens[0].encode()).hexdigest(), digest))
    except (InvalidToken, ValueError, KeyError, TypeError, AttributeError, AccountError):
        return False


def send_invitation_code(storage, identity, payload):
    """Rate-limit and send a recipient-bound verification code for an invitation."""
    invite, digest = invitation_for_token(storage, payload.get("token"))
    with storage.guard(invite["workspaceId"]):
        invite = storage.get("invitations", invite["id"])
        if (
            not invite
            or not secrets.compare_digest(invite.get("tokenHash", ""), digest)
            or invite["status"] != "pending"
            or timestamp() >= parse_date(invite["expiresAt"])
        ):
            raise AccountError("INVITATION_EXPIRED", "Invitation has expired, been revoked, or already been used", 409)
        team_invite = invite.get("invitationType") == "early_access_team" and invite.get("role") == "owner"
        if invite.get("role") != "coach" and not team_invite:
            raise AccountError("INVALID_INVITATION", "Invitation role is not supported", 400)
        workspace = storage.get("workspaces", invite["workspaceId"])
        if not team_invite and (not workspace or (os.getenv("AUTH_MODE", "").lower() == "entra" and not early_access_enabled(workspace))):
            raise AccountError("ALPHA_ACCESS_REQUIRED", "This invitation is not for an approved Early Access workspace", 403)
        if not team_invite and not can_edit(workspace):
            raise AccountError("SUBSCRIPTION_READ_ONLY", "The Team subscription must be active to accept invitations", 403)
        if identity.get("email", "").casefold() != invite["email"].casefold():
            raise AccountError("INVITED_EMAIL_REQUIRED", "Sign in with the email address that received this invitation", 403)
        previous = storage.get("invitationChallenges", invite["id"])
        current = timestamp()
        if previous and current - parse_date(previous["sentAt"]) < timedelta(seconds=60):
            raise AccountError("VERIFICATION_THROTTLED", "Wait one minute before requesting another code", 429)
        window_start = parse_date(previous["windowStart"]) if previous and previous.get("windowStart") else current
        if current - window_start >= timedelta(hours=1):
            window_start = current
            send_count = 0
        else:
            send_count = previous.get("sendCount", 0) if previous else 0
        if send_count >= 5:
            raise AccountError("VERIFICATION_THROTTLED", "Too many verification requests; try again later", 429)
        code = f"{secrets.randbelow(1000000):06d}"
        challenge = {"id": invite["id"], "userId": identity["userId"], "tokenHash": digest,
                     "codeHash": verification_digest(invite["id"], identity["userId"], digest, code),
                     "sentAt": current.isoformat(), "expiresAt": (current + timedelta(minutes=10)).isoformat(),
                     "windowStart": window_start.isoformat(), "sendCount": send_count + 1,
                     "attempts": 0, "delivered": False}
        if previous and previous.get("_etag"):
            challenge["_etag"] = previous["_etag"]
        storage.save("invitationChallenges", challenge)
        send_invitation_verification(invite["email"], code, str(uuid4()))
        challenge["delivered"] = True
        storage.save("invitationChallenges", challenge)
    return {"sent": True}, 200


def accept_invitation(storage, identity, payload):
    """Verify the recipient and consume an invitation under its workspace guard."""
    invite, digest = invitation_for_token(storage, payload.get("token"))
    with storage.guard(invite["workspaceId"]):
        invite = storage.get("invitations", invite["id"])
        manual = bool(invite and secrets.compare_digest(invite.get("manualTokenHash", ""), digest))
        emailed = bool(invite and secrets.compare_digest(invite.get("tokenHash", ""), digest))
        manual_expiry = parse_date(invite.get("manualExpiresAt")) if manual else None
        if (
            not invite
            or not (manual or emailed)
            or invite["status"] != "pending"
            or timestamp() >= parse_date(invite["expiresAt"])
            or (manual and (not manual_expiry or timestamp() >= manual_expiry))
        ):
            raise AccountError("INVITATION_EXPIRED", "Invitation has expired, been revoked, or already been used", 409)
        team_invite = invite.get("invitationType") == "early_access_team" and invite.get("role") == "owner"
        if invite.get("role") != "coach" and not team_invite:
            raise AccountError("INVALID_INVITATION", "Invitation role is not supported", 400)
        if identity.get("email", "").casefold() != invite["email"].casefold():
            raise AccountError("INVITED_EMAIL_REQUIRED", "Sign in with the email address that received this invitation", 403)
        requires_code = (os.getenv("AUTH_MODE", "").lower() == "entra" or not identity.get("emailVerified"))
        if requires_code and not manual and not invitation_was_emailed(storage, invite, digest):
            challenge = storage.get("invitationChallenges", invite["id"])
            code = payload.get("code")
            if (
                not challenge
                or not challenge.get("delivered")
                or challenge.get("userId") != identity["userId"]
                or not secrets.compare_digest(challenge.get("tokenHash", ""), digest)
                or timestamp() >= parse_date(challenge["expiresAt"])
                or challenge.get("attempts", 0) >= 5
            ):
                raise AccountError("INVITATION_CODE_REQUIRED", "Request a verification code for the invited email address", 403)
            if not isinstance(code, str) or len(code) != 6 or not code.isascii() or not code.isdigit():
                raise AccountError("VERIFICATION_CODE_REQUIRED", "Enter the six-digit verification code", 400)
            challenge["attempts"] += 1
            storage.save("invitationChallenges", challenge)
            if not secrets.compare_digest(challenge["codeHash"], verification_digest(invite["id"], identity["userId"], digest, code)):
                raise AccountError("VERIFICATION_CODE_INVALID", "Verification code is invalid or expired", 403)
        workspace = storage.get("workspaces", invite["workspaceId"])
        entra_mode = os.getenv("AUTH_MODE", "").lower() == "entra"
        if not team_invite and (not workspace or (entra_mode and not early_access_enabled(workspace))):
            raise AccountError("ALPHA_ACCESS_REQUIRED", "This invitation is not for an approved Early Access workspace", 403)
        if not team_invite and not can_edit(workspace):
            raise AccountError("SUBSCRIPTION_READ_ONLY", "The Team subscription must be active to accept invitations", 403)
        for member in storage.list("memberships"):
            if member["userId"] == identity["userId"]:
                other = storage.get("workspaces", member["workspaceId"])
                if other and other["kind"] == "team":
                    raise AccountError("TEAM_MEMBERSHIP_EXISTS", "You already belong to a Team", 409)
        if team_invite:
            created = _create_early_access_team(storage, identity["userId"], "My Early Access Team", invite["invitedBy"])
            workspace = storage.get("workspaces", created["id"])
        active_count = sum(member["workspaceId"] == workspace["id"] for member in storage.list("memberships"))
        if active_count >= TEAM_SEAT_LIMIT:
            raise AccountError("SEAT_LIMIT_REACHED", "This Team has no available seats", 409)
        joined_at = timestamp().isoformat()
        if not team_invite:
            storage.save("memberships", {"id": membership_id(identity["userId"], workspace["id"]),
                             "userId": identity["userId"], "workspaceId": workspace["id"], "role": invite["role"], "joinedAt": joined_at})
        invite["status"] = "accepted"
        invite["acceptedAt"] = joined_at
        invite["acceptedWorkspaceId"] = workspace["id"]
        invite["tokenHash"] = ""
        invite.pop("manualTokenHash", None)
        invite.pop("manualExpiresAt", None)
        storage.save("invitations", invite)
        if storage.get("invitationChallenges", invite["id"]):
            storage.delete("invitationChallenges", invite["id"])
        for message in storage.list("outbox"):
            if message.get("invitationId") == invite["id"]:
                storage.delete("outbox", message["id"])
        return summary(storage, workspace, invite["role"]), 200


def administration_route(storage, identity, path, method, payload):
    """Handle Product Owner-only subscription and Early Access invitation routes."""
    if not is_product_owner(identity):
        raise AccountError("FORBIDDEN", "Product Owner access is required", 403)
    invitation_workspace = {"id": "early-access-invitations", "name": "Blitzboard Early Access"}
    if path == ["admin", "subscriptions"] and method == "GET":
        workspaces = {item["id"]: item for item in storage.list("workspaces")}
        profiles = {item["id"]: item for item in storage.list("profiles")}
        messages = {item.get("invitationId"): item for item in storage.list("outbox")}
        items = []
        for member in storage.list("memberships"):
            workspace = workspaces.get(member.get("workspaceId"))
            if not workspace:
                continue
            profile = profiles.get(member.get("userId"), {})
            subscription = workspace.get("subscription", {})
            status = subscription.get("status", "unknown")
            if not can_edit(workspace) and status in {"active", "past_due", "trialing"}:
                status = "expired"
            items.append({
                "id": "member-" + member["id"], "rowType": "member", "name": profile.get("name", ""),
                "email": profile.get("email", ""), "workspaceName": workspace.get("name", ""),
                "workspaceId": workspace["id"], "workspaceKind": workspace["kind"], "userId": member["userId"], "role": member.get("role"),
                "plan": subscription.get("kind", workspace["kind"]), "subscriptionStatus": status,
                "source": "early_access" if early_access_enabled(workspace) else subscription.get("source", ""),
                "periodEndsAt": subscription.get("periodEndsAt") or subscription.get("trialEndsAt"),
                "joinedAt": member.get("joinedAt"), "status": "member",
            })
        for invite in storage.list("invitations"):
            if invite.get("invitationType") != "early_access_team":
                continue
            status = invite["status"]
            if status == "pending" and timestamp() >= parse_date(invite["expiresAt"]):
                status = "expired"
            items.append({
                "id": invite["id"], "rowType": "invitation", "email": invite["email"], "name": "",
                "workspaceName": workspaces.get(invite.get("acceptedWorkspaceId"), {}).get("name", "New Early Access Team"),
                "role": invite["role"], "plan": "team", "source": "early_access",
                "status": status, "subscriptionStatus": "", "expiresAt": invite["expiresAt"],
                "lastSentAt": invite.get("lastSentAt") or invite["createdAt"],
                "deliveryStatus": messages.get(invite["id"], {}).get("status", "unavailable"),
            })
        return {"items": items, "deliveryMode": invitation_delivery_mode()}, 200
    if len(path) == 5 and path[:2] == ["admin", "workspaces"] and path[3] == "members" and method == "PATCH":
        workspace_id, user_id = path[2], path[4]
        with storage.guard(workspace_id):
            workspace = storage.get("workspaces", workspace_id)
            member = storage.get("memberships", membership_id(user_id, workspace_id))
            if not workspace or not member or member.get("workspaceId") != workspace_id:
                raise AccountError("NOT_FOUND", "Team member was not found", 404)
            if workspace.get("kind") != "team":
                raise AccountError("FORBIDDEN", "Only Team ownership may be changed", 403)
            target_role = payload.get("role")
            current_role = member.get("role")
            if not isinstance(current_role, str) or not isinstance(target_role, str) or (current_role, target_role) not in {("coach", "owner"), ("owner", "coach")}:
                raise AccountError("VALIDATION_ERROR", "The member's role has changed or the requested role is invalid", 409)
            if target_role == "coach":
                owner_count = sum(item.get("workspaceId") == workspace_id and item.get("role") == "owner" for item in storage.list("memberships"))
                if owner_count < 2:
                    raise AccountError("OWNER_TRANSFER_REQUIRED", "Make another Team member an Owner before demoting the last Owner", 409)
                member.pop("ownerSince", None)
            else:
                member["ownerSince"] = timestamp().isoformat()
            member["role"] = target_role
            storage.save("memberships", member)
            return {"userId": user_id, "role": target_role}, 200
    if path == ["admin", "invitations"] and method == "POST":
        email = payload.get("email", "")
        if not isinstance(email, str) or not email.strip() or len(email) > 254:
            raise AccountError("VALIDATION_ERROR", "A valid email address is required")
        email = email.strip().casefold()
        display, address = parseaddr(email)
        if display or address != email or "@" not in email or any(character.isspace() for character in email) or "." not in email.split("@")[-1]:
            raise AccountError("VALIDATION_ERROR", "A valid email address is required")
        if any(invite["email"].casefold() == email for invite in pending_invites(storage, invitation_workspace["id"])):
            raise AccountError("INVITATION_EXISTS", "An Early Access Team invitation for this email is already pending", 409)
        for member in storage.list("memberships"):
            profile = storage.get("profiles", member["userId"]) or {}
            workspace = storage.get("workspaces", member["workspaceId"]) or {}
            if profile.get("email", "").casefold() == email and workspace.get("kind") == "team":
                raise AccountError("TEAM_MEMBERSHIP_EXISTS", "This email already belongs to a Team", 409)
        return queue_invitation(storage, identity, invitation_workspace, email, "owner"), 201
    if path[:2] == ["admin", "invitations"] and len(path) in {3, 4}:
        invite = storage.get("invitations", path[2])
        if not invite or invite.get("invitationType") != "early_access_team":
            raise AccountError("NOT_FOUND", "Early Access Team invitation was not found", 404)
        with storage.guard(invite["workspaceId"]):
            invite = storage.get("invitations", invite["id"])
            if invite["status"] != "pending":
                raise AccountError("INVITATION_CLOSED", "Invitation is no longer pending", 409)
            if len(path) == 4 and path[3] == "manual-link" and method == "POST":
                current = timestamp()
                if current >= parse_date(invite["expiresAt"]):
                    raise AccountError("INVITATION_CLOSED", "Invitation has expired", 409)
                origin = invitation_origin()
                token = secrets.token_urlsafe(32)
                invite["manualTokenHash"] = hashlib.sha256(token.encode()).hexdigest()
                invite["manualExpiresAt"] = min(current + timedelta(days=7), parse_date(invite["expiresAt"])).isoformat()
                storage.save("invitations", invite)
                return {"url": origin + "/#invite=" + quote(token), "expiresAt": invite["manualExpiresAt"]}, 200
            if len(path) == 4 and path[3] == "resend" and method == "POST":
                if timestamp() - parse_date(invite["lastSentAt"]) < timedelta(seconds=60):
                    raise AccountError("RESEND_THROTTLED", "Wait one minute before resending", 429)
                if invitation_delivery_mode() == "resend" and timestamp() < parse_date(invite["expiresAt"]):
                    message = next((entry for entry in storage.list("outbox")
                                    if entry.get("invitationId") == invite["id"] and entry.get("workspaceId") == invite["workspaceId"]), None)
                    if message and message.get("status") in {"pending", "failed"}:
                        invite["lastSentAt"] = timestamp().isoformat()
                        storage.save("invitations", invite)
                        status = deliver_invitation(storage, invite, message)
                        return {**{key: value for key, value in invite.items() if key not in {"tokenHash", "manualTokenHash"}}, "deliveryStatus": status}, 200
                return queue_invitation(storage, identity, invitation_workspace, invite["email"], "owner", invite), 200
            if len(path) == 3 and method == "DELETE":
                invite.update({"status": "revoked", "tokenHash": ""})
                invite.pop("manualTokenHash", None)
                invite.pop("manualExpiresAt", None)
                storage.save("invitations", invite)
                if storage.get("invitationChallenges", invite["id"]):
                    storage.delete("invitationChallenges", invite["id"])
                for message in storage.list("outbox"):
                    if message.get("invitationId") == invite["id"]:
                        storage.delete("outbox", message["id"])
                return None, 204
    raise AccountError("NOT_FOUND", "Administrative operation was not found", 404)


def _outbox_hmac_key():
    """Return the key bytes used to authenticate verification code digests."""
    key = os.getenv("EMAIL_OUTBOX_KEY", "")
    if not key and local_invite_capture():
        secret = os.getenv("DEV_AUTH_SECRET", "")
        if secret:
            key = base64.urlsafe_b64encode(hashlib.sha256(("local-email:" + secret).encode()).digest()).decode()
    if not key:
        raise AccountError("EMAIL_NOT_CONFIGURED", "Verification email is not configured", 503)
    outbox_cipher()
    return key.encode()


def _mask_email(email):
    """Mask an email address for unauthenticated verification prompts."""
    local_part, _, domain = (email or "").partition("@")
    if not local_part or not domain:
        return ""
    prefix = local_part[0] + ("***" if len(local_part) > 1 else "")
    return f"{prefix}@{domain}"


def _collection_kind(playbook):
    """Return 'install' or 'playbook' for a shareable playbook record."""
    return "install" if (playbook.get("gameCardId") or "").endswith("-installs") else "playbook"


def _resolve_collection_plays(storage, workspace, playbook):
    """Return active plays and grouping labels for a playbook or install in slideshow order."""
    workspace_id = workspace["id"]
    if _collection_kind(playbook) == "install":
        groupings = [
            record for record in storage.list("playGroupings", parent_id=playbook["id"], workspace_id=workspace_id)
        ]
        groupings.sort(key=lambda r: (not isinstance(r.get("page"), int), r.get("page") or 0, r.get("createdAt") or ""))
        grouping_names = {g["id"]: g.get("name", "") for g in groupings}
        selections = playbook.get("installPlays") or []
        source_ids = {sel.get("playbookId") for sel in selections if isinstance(sel, dict) and sel.get("playbookId")}
        valid_books = {}
        plays_by_book = {}
        for source_id in source_ids:
            book = storage.get("playbooks", source_id)
            if book and belongs(book, workspace) and book.get("recordStatus") != "Archived" and book.get("category") == playbook.get("category"):
                valid_books[source_id] = book
                book_plays = storage.list("plays", parent_id=source_id, workspace_id=workspace_id)
                plays_by_book[source_id] = {p["id"]: p for p in book_plays}
        installed = []
        for sel in selections:
            if not isinstance(sel, dict):
                continue
            source_id = sel.get("playbookId")
            play_id = sel.get("playId")
            play = plays_by_book.get(source_id, {}).get(play_id)
            if play and play.get("recordStatus") != "Archived":
                grouping_id = sel.get("groupingId")
                installed.append({
                    **play,
                    "sourcePlaybookId": source_id,
                    "installGroupingId": grouping_id,
                    "groupingName": grouping_names.get(grouping_id, ""),
                })
        ordered = []
        for grouping in groupings:
            ordered.extend(p for p in installed if p.get("installGroupingId") == grouping["id"])
        ordered.extend(p for p in installed if p.get("installGroupingId") not in grouping_names)
        return ordered

    plays = storage.list("plays", parent_id=playbook["id"], workspace_id=workspace_id)
    groupings = storage.list("playGroupings", parent_id=playbook["id"], workspace_id=workspace_id)
    combined = [*plays, *groupings]
    combined.sort(key=lambda r: (not isinstance(r.get("page"), int), r.get("page") or 0, r.get("createdAt") or ""))
    current_grouping = ""
    ordered = []
    for record in combined:
        if record.get("entityType") == "playGroupings":
            current_grouping = record.get("name", "")
            continue
        if record.get("recordStatus") != "Archived":
            ordered.append({**record, "groupingName": current_grouping})
    return ordered


def send_player_share_email(payload, share_id):
    """Format and send a player share email using its idempotency key."""
    kind_label = "Install" if payload.get("collectionKind") == "install" else "Playbook"
    text = (
        f"Coach {payload['coachName']} shared the {kind_label.lower()} \"{payload['collectionName']}\" "
        f"for {payload['teamName']} on Blitzboard Studio for you to review.\n\n"
        f"Open slideshow: {payload['shareUrl']}\n\n"
        "When you open the link, request a one-time passcode to verify your email address and view the plays. "
        "This link expires in 14 days."
    )
    send_transactional_email(
        payload["to"],
        f"{payload['teamName']}: Review {kind_label} - {payload['collectionName']}",
        text,
        "player-share/" + share_id,
        "Player share",
    )


def send_player_share_verification(email, code, request_id):
    """Send a one-time passcode to a player opening a shared slideshow."""
    send_transactional_email(
        email,
        "Your Blitzboard slideshow passcode",
        f"Your Blitzboard one-time passcode is {code}. It expires in 10 minutes. If you did not request it, ignore this email.",
        "player-share-verification/" + request_id,
        "Player verification",
    )


def _player_share_delivery_mode():
    """Resolve delivery mode for player share emails and OTP codes."""
    mode = invitation_delivery_mode()
    if mode == "manual":
        raise AccountError("EMAIL_NOT_CONFIGURED", "Email delivery is not configured for sharing", 503)
    if mode == "resend" and (not os.getenv("RESEND_API_KEY", "").strip() or not os.getenv("RESEND_FROM_EMAIL", "").strip()):
        raise AccountError("EMAIL_NOT_CONFIGURED", "Email delivery is not configured for sharing", 503)
    return mode


def share_playbook_with_team(storage, identity, workspace, role, playbook, payload):
    """Create share tokens and send review emails to selected roster players."""
    require_permission(workspace, role, Permission.PLAY_WRITE)
    if not workspace or workspace.get("kind") != "team":
        raise AccountError("NOT_FOUND", "Team roster was not found", 404)
    if (playbook.get("gameCardId") or "").endswith("-scout"):
        raise AccountError("VALIDATION_ERROR", "Practice scripts cannot be shared with players")
    if playbook.get("recordStatus") == "Archived":
        raise AccountError("VALIDATION_ERROR", "Restore this item before sharing it with players")
    player_ids = payload.get("playerIds")
    if not isinstance(player_ids, list) or not player_ids or any(not isinstance(pid, str) or not pid for pid in player_ids):
        raise AccountError("VALIDATION_ERROR", "Select at least one player with an email address")
    roster_by_id = {player["id"]: player for player in workspace.get("roster", [])}
    selected_players = []
    seen_ids = set()
    for player_id in player_ids:
        if player_id in seen_ids:
            continue
        seen_ids.add(player_id)
        player = roster_by_id.get(player_id)
        if not player:
            raise AccountError("VALIDATION_ERROR", "Selected player was not found on the team roster")
        email = (player.get("email") or "").strip()
        if not email:
            raise AccountError("VALIDATION_ERROR", f"{player.get('first_name', '')} {player.get('last_name', '')} does not have an email address".strip())
        selected_players.append(player)

    cipher = outbox_cipher()
    delivery_mode = _player_share_delivery_mode()
    origin = invitation_origin()
    current = timestamp()
    expires_at = (current + timedelta(days=14)).isoformat()
    collection_kind = _collection_kind(playbook)
    coach_name = identity.get("name") or "Your coach"

    shared_count = 0
    for player in selected_players:
        token = secrets.token_urlsafe(32)
        share_id = str(uuid4())
        email = player["email"].strip()
        player_name = f"{player.get('first_name', '')} {player.get('last_name', '')}".strip()
        share = {
            "id": share_id,
            "workspaceId": workspace["id"],
            "collectionId": playbook["id"],
            "collectionKind": collection_kind,
            "playerId": player["id"],
            "playerEmail": email,
            "playerName": player_name,
            "sharedBy": identity["userId"],
            "sharedByName": coach_name,
            "tokenHash": hashlib.sha256(token.encode()).hexdigest(),
            "createdAt": current.isoformat(),
            "expiresAt": expires_at,
            "status": "active",
        }
        email_payload = {
            "to": email,
            "teamName": workspace["name"],
            "coachName": coach_name,
            "collectionName": playbook.get("name", ""),
            "collectionKind": collection_kind,
            "shareUrl": origin + "/#player-share=" + quote(token),
        }
        storage.save("playerShares", share)
        message = {
            "id": str(uuid4()),
            "workspaceId": workspace["id"],
            "playerShareId": share_id,
            "status": "captured" if delivery_mode == "capture" else "pending",
            "privateDelivery": delivery_mode == "resend",
            "createdAt": current.isoformat(),
            "payload": cipher.encrypt(json.dumps(email_payload).encode()).decode(),
        }
        storage.save("outbox", message)
        if delivery_mode == "resend":
            try:
                send_player_share_email(email_payload, share_id)
                message["status"] = "sent"
            except AccountError:
                message["status"] = "failed"
                message["lastAttemptAt"] = timestamp().isoformat()
                storage.save("outbox", message)
                raise
            message["lastAttemptAt"] = timestamp().isoformat()
            storage.save("outbox", message)
        shared_count += 1

    return {
        "sharedCount": shared_count,
        "deliveryMode": delivery_mode,
        "collectionId": playbook["id"],
    }, 200


def _player_share_for_token(storage, token):
    """Look up and validate an active, unexpired player share record by token."""
    if not isinstance(token, str) or not 20 <= len(token) <= 200:
        raise AccountError("INVALID_PLAYER_SHARE", "This share link is invalid", 400)
    digest = hashlib.sha256(token.encode()).hexdigest()
    share = next(
        (item for item in storage.list("playerShares") if secrets.compare_digest(item.get("tokenHash", ""), digest)),
        None,
    )
    if not share:
        raise AccountError("INVALID_PLAYER_SHARE", "This share link is invalid or no longer available", 400)
    if share.get("status") != "active" or timestamp() >= parse_date(share.get("expiresAt")):
        raise AccountError("PLAYER_SHARE_EXPIRED", "This share link has expired", 409)
    workspace = storage.get("workspaces", share["workspaceId"])
    if not workspace or not can_read(workspace):
        raise AccountError("PLAYER_SHARE_UNAVAILABLE", "This shared slideshow is no longer available", 403)
    playbook = storage.get("playbooks", share["collectionId"])
    if not playbook or not belongs(playbook, workspace) or playbook.get("recordStatus") == "Archived":
        raise AccountError("PLAYER_SHARE_UNAVAILABLE", "This shared playbook or install is no longer available", 404)
    return share, digest, workspace, playbook


def _share_code_digest(share_id, player_id, email, token_digest, code):
    """Bind a one-time passcode digest to its share, player, email, and token."""
    message = json.dumps([share_id, player_id, email.casefold(), token_digest, code], separators=(",", ":")).encode()
    return hmac.new(_outbox_hmac_key(), message, hashlib.sha256).hexdigest()


def preview_player_share(storage, payload):
    """Return safe preview metadata for a player share token."""
    share, _, workspace, playbook = _player_share_for_token(storage, payload.get("token"))
    return {
        "teamName": workspace["name"],
        "collectionName": playbook.get("name", ""),
        "collectionKind": _collection_kind(playbook),
        "playerName": share.get("playerName", ""),
        "maskedEmail": _mask_email(share.get("playerEmail", "")),
        "coachName": share.get("sharedByName", ""),
    }, 200


def send_player_share_code(storage, payload):
    """Rate-limit and send a one-time passcode to the shared player's email."""
    share, digest, _, _ = _player_share_for_token(storage, payload.get("token"))
    with storage.guard("player-share:" + share["id"]):
        share = storage.get("playerShares", share["id"])
        if not share or share.get("status") != "active" or timestamp() >= parse_date(share.get("expiresAt")):
            raise AccountError("PLAYER_SHARE_EXPIRED", "This share link has expired", 409)
        previous = storage.get("playerShareChallenges", share["id"])
        current = timestamp()
        if previous and current - parse_date(previous["sentAt"]) < timedelta(seconds=60):
            raise AccountError("VERIFICATION_THROTTLED", "Wait one minute before requesting another passcode", 429)
        window_start = parse_date(previous["windowStart"]) if previous and previous.get("windowStart") else current
        if current - window_start >= timedelta(hours=1):
            window_start = current
            send_count = 0
        else:
            send_count = previous.get("sendCount", 0) if previous else 0
        if send_count >= 5:
            raise AccountError("VERIFICATION_THROTTLED", "Too many passcode requests; try again later", 429)
        code = f"{secrets.randbelow(1000000):06d}"
        challenge = {
            "id": share["id"],
            "tokenHash": digest,
            "codeHash": _share_code_digest(share["id"], share["playerId"], share["playerEmail"], digest, code),
            "sentAt": current.isoformat(),
            "expiresAt": (current + timedelta(minutes=10)).isoformat(),
            "windowStart": window_start.isoformat(),
            "sendCount": send_count + 1,
            "attempts": 0,
            "delivered": False,
        }
        if previous and previous.get("_etag"):
            challenge["_etag"] = previous["_etag"]
        storage.save("playerShareChallenges", challenge)
        delivery_mode = _player_share_delivery_mode()
        if delivery_mode == "resend":
            send_player_share_verification(share["playerEmail"], code, str(uuid4()))
        else:
            cipher = outbox_cipher()
            otp_payload = {"to": share["playerEmail"], "playerShareId": share["id"], "code": code}
            storage.save("outbox", {
                "id": str(uuid4()),
                "workspaceId": share["workspaceId"],
                "playerShareChallengeId": share["id"],
                "status": "captured",
                "privateDelivery": False,
                "createdAt": current.isoformat(),
                "payload": cipher.encrypt(json.dumps(otp_payload).encode()).decode(),
            })
        challenge["delivered"] = True
        storage.save("playerShareChallenges", challenge)
    return {"sent": True, "maskedEmail": _mask_email(share.get("playerEmail", "")), "deliveryMode": delivery_mode}, 200


def verify_player_share_code(storage, payload):
    """Verify a player's one-time passcode and return a view-only slideshow session."""
    share, digest, workspace, playbook = _player_share_for_token(storage, payload.get("token"))
    code = payload.get("code")
    if not isinstance(code, str) or len(code) != 6 or not code.isascii() or not code.isdigit():
        raise AccountError("VERIFICATION_CODE_REQUIRED", "Enter the six-digit passcode", 400)
    with storage.guard("player-share:" + share["id"]):
        challenge = storage.get("playerShareChallenges", share["id"])
        if (
            not challenge
            or not challenge.get("delivered")
            or not secrets.compare_digest(challenge.get("tokenHash", ""), digest)
            or timestamp() >= parse_date(challenge["expiresAt"])
            or challenge.get("attempts", 0) >= 5
        ):
            raise AccountError("VERIFICATION_CODE_INVALID", "Passcode is invalid or expired; request a new one", 403)
        challenge["attempts"] += 1
        storage.save("playerShareChallenges", challenge)
        expected = _share_code_digest(share["id"], share["playerId"], share["playerEmail"], digest, code)
        if not secrets.compare_digest(challenge["codeHash"], expected):
            raise AccountError("VERIFICATION_CODE_INVALID", "Passcode is invalid or expired", 403)
        storage.delete("playerShareChallenges", share["id"])
        session_token = secrets.token_urlsafe(32)
        current = timestamp()
        expires_at = (current + timedelta(hours=4)).isoformat()
        session = {
            "id": str(uuid4()),
            "shareId": share["id"],
            "workspaceId": workspace["id"],
            "collectionId": playbook["id"],
            "playerId": share["playerId"],
            "playerName": share.get("playerName", ""),
            "sessionTokenHash": hashlib.sha256(session_token.encode()).hexdigest(),
            "createdAt": current.isoformat(),
            "expiresAt": expires_at,
        }
        storage.save("playerShareSessions", session)
    return {
        "sessionToken": session_token,
        "expiresAt": expires_at,
        "teamName": workspace["name"],
        "collection": {
            "id": playbook["id"],
            "name": playbook.get("name", ""),
            "category": playbook.get("category", "Offense"),
            "gameCardId": playbook.get("gameCardId"),
            "kind": "playbook",
        },
        "player": {"id": share["playerId"], "name": share.get("playerName", "")},
    }, 200


def authenticate_player_share_session(storage, headers):
    """Authenticate a view-only player slideshow session from X-Player-Share-Session."""
    token = headers.get("X-Player-Share-Session", "").strip()
    if not token or not 20 <= len(token) <= 200:
        raise AccountError("UNAUTHORIZED", "A valid player session is required", 401)
    digest = hashlib.sha256(token.encode()).hexdigest()
    session = next(
        (item for item in storage.list("playerShareSessions") if secrets.compare_digest(item.get("sessionTokenHash", ""), digest)),
        None,
    )
    if not session or timestamp() >= parse_date(session.get("expiresAt")):
        raise AccountError("UNAUTHORIZED", "Your slideshow session has expired; reopen your link to verify again", 401)
    workspace = storage.get("workspaces", session["workspaceId"])
    if not workspace or not can_read(workspace):
        raise AccountError("PLAYER_SHARE_UNAVAILABLE", "This shared slideshow is no longer available", 403)
    playbook = storage.get("playbooks", session["collectionId"])
    if not playbook or not belongs(playbook, workspace) or playbook.get("recordStatus") == "Archived":
        raise AccountError("PLAYER_SHARE_UNAVAILABLE", "This shared playbook or install is no longer available", 404)
    return session, workspace, playbook


def get_player_share_slideshow(storage, headers):
    """Return ordered active plays for a verified player slideshow session."""
    session, workspace, playbook = authenticate_player_share_session(storage, headers)
    plays = _resolve_collection_plays(storage, workspace, playbook)
    omitted = {"markers", "drawings", "textAnnotations", "zones", "scoutingTendencies", "createdAt", "_rid", "_self", "_ts", "_attachments"}
    rows = [{key: value for key, value in play.items() if key not in omitted} for play in plays]
    return {
        "teamName": workspace["name"],
        "playerName": session.get("playerName", ""),
        "collection": {
            "id": playbook["id"],
            "name": playbook.get("name", ""),
            "category": playbook.get("category", "Offense"),
            "gameCardId": playbook.get("gameCardId"),
            "kind": "playbook",
        },
        "rows": rows,
    }, 200


def get_player_share_play(storage, headers, play_id):
    """Return full play design and adjustments when the play belongs to the shared collection."""
    _, workspace, playbook = authenticate_player_share_session(storage, headers)
    plays = _resolve_collection_plays(storage, workspace, playbook)
    match = next((play for play in plays if play["id"] == play_id), None)
    if not match:
        raise AccountError("NOT_FOUND", "Play was not found in this shared collection", 404)
    slides = storage.list("slides", parent_id=play_id, workspace_id=workspace["id"])
    return {"play": match, "adjustments": slides}, 200


def _play_views_id(workspace_id, collection_id, player_id):
    return hashlib.sha256(f"{workspace_id}:{collection_id}:{player_id}".encode()).hexdigest()


def record_player_share_view(storage, headers, payload):
    """Record that the verified player viewed a play in the shared collection."""
    session, workspace, playbook = authenticate_player_share_session(storage, headers)
    play_id = payload.get("playId")
    if not isinstance(play_id, str) or not play_id:
        raise AccountError("VALIDATION_ERROR", "playId is required")
    plays = _resolve_collection_plays(storage, workspace, playbook)
    if not any(play["id"] == play_id for play in plays):
        raise AccountError("NOT_FOUND", "Play was not found in this shared collection", 404)
    record_id = _play_views_id(workspace["id"], playbook["id"], session["playerId"])
    viewed_at = timestamp().isoformat()
    with storage.guard(workspace["id"]):
        existing = storage.get("playerPlayViews", record_id)
        viewed_plays = dict((existing or {}).get("viewedPlays") or {})
        viewed_plays.setdefault(play_id, viewed_at)
        record = {
            "id": record_id,
            "workspaceId": workspace["id"],
            "collectionId": playbook["id"],
            "playerId": session["playerId"],
            "viewedPlays": viewed_plays,
            "lastViewedAt": viewed_at,
        }
        if existing and existing.get("_etag"):
            record["_etag"] = existing["_etag"]
        storage.save("playerPlayViews", record)
    return {"recorded": True, "playId": play_id, "viewedAt": viewed_plays[play_id]}, 200


def get_player_review(storage, workspace, role, playbook):
    """Return player review completion and per-play view statuses for a playbook or install."""
    require_permission(workspace, role, Permission.PLAY_READ)
    if not workspace or workspace.get("kind") != "team":
        raise AccountError("NOT_FOUND", "Team roster was not found", 404)
    if (playbook.get("gameCardId") or "").endswith("-scout"):
        raise AccountError("VALIDATION_ERROR", "Player review is only available for playbooks and installs")
    plays = _resolve_collection_plays(storage, workspace, playbook)
    active_play_ids = [play["id"] for play in plays]
    total_plays = len(active_play_ids)

    shares = [
        item for item in storage.list("playerShares", workspace_id=workspace["id"])
        if item.get("collectionId") == playbook["id"]
    ]
    latest_share_by_player = {}
    for share in shares:
        pid = share.get("playerId")
        created_at = share.get("createdAt", "")
        if pid and created_at >= latest_share_by_player.get(pid, ""):
            latest_share_by_player[pid] = created_at

    view_records = {
        item["playerId"]: item
        for item in storage.list("playerPlayViews", workspace_id=workspace["id"])
        if item.get("collectionId") == playbook["id"]
    }

    players = []
    for player in workspace.get("roster", []):
        pid = player["id"]
        viewed_map = (view_records.get(pid) or {}).get("viewedPlays") or {}
        filtered_views = {play_id: viewed_map[play_id] for play_id in active_play_ids if play_id in viewed_map}
        viewed_count = len(filtered_views)
        completion_percent = round((viewed_count / total_plays) * 100) if total_plays else 0
        players.append({
            "id": pid,
            "first_name": player.get("first_name", ""),
            "last_name": player.get("last_name", ""),
            "jersey_number": player.get("jersey_number", ""),
            "offensive_position": player.get("offensive_position", ""),
            "defensive_position": player.get("defensive_position", ""),
            "email": player.get("email", ""),
            "shared": pid in latest_share_by_player,
            "lastSharedAt": latest_share_by_player.get(pid),
            "lastViewedAt": (view_records.get(pid) or {}).get("lastViewedAt"),
            "viewedPlayIds": filtered_views,
            "viewedCount": viewed_count,
            "totalPlays": total_plays,
            "completionPercent": completion_percent,
        })

    return {
        "collection": {
            "id": playbook["id"],
            "name": playbook.get("name", ""),
            "kind": _collection_kind(playbook),
        },
        "plays": [
            {
                "id": play["id"],
                "name": play.get("name", ""),
                "formation": play.get("formation", ""),
                "category": play.get("category", ""),
                "groupingName": play.get("groupingName", ""),
            }
            for play in plays
        ],
        "players": players,
    }, 200


def account_route(storage, identity, workspace, role, path, method, payload):
    """Handle profile, workspace, membership, billing, and invitation routes."""
    user_id = identity["userId"]
    profile = copy.deepcopy(storage.get("profiles", user_id))
    if path[0] == "admin":
        return administration_route(storage, identity, path, method, payload)
    if path == ["invitations", "preview"] and method == "POST":
        return preview_invitation(storage, identity, payload)
    if path == ["invitations", "accept"] and method == "POST":
        return accept_invitation(storage, identity, payload)
    if path == ["invitations", "verification"] and method == "POST":
        return send_invitation_code(storage, identity, payload)
    if path[:2] == ["workspace", "invitations"]:
        if workspace["kind"] != "team" or not has_permission(role, Permission.MEMBER_INVITE):
            raise AccountError("FORBIDDEN", "You may not manage this workspace's invitations", 403)
        if len(path) == 2 and method == "GET":
            items = []
            delivery_mode = invitation_delivery_mode()
            for invite in storage.list("invitations"):
                if invite["workspaceId"] != workspace["id"]:
                    continue
                item = {key: value for key, value in invite.items() if key not in {"tokenHash", "manualTokenHash"}}
                if item["status"] == "pending" and timestamp() >= parse_date(item["expiresAt"]):
                    item["status"] = "expired"
                message = next((entry for entry in storage.list("outbox") if entry.get("invitationId") == invite["id"]), None)
                if delivery_mode == "resend" and message:
                    item["deliveryStatus"] = message.get("status", "unknown")
                if delivery_mode == "capture" and item["status"] == "pending":
                    if message and message.get("privateDelivery") is not True:
                        from cryptography.fernet import InvalidToken
                        try:
                            item["capturedUrl"] = json.loads(outbox_cipher().decrypt(message["payload"].encode()))["acceptUrl"]
                        except InvalidToken:
                            item["captureUnavailable"] = True
                items.append(item)
            return {"items": items, "deliveryMode": delivery_mode}, 200
        require_permission(workspace, role, Permission.MEMBER_INVITE)
        if len(path) == 4 and path[3] == "manual-link" and method == "POST":
            invite = storage.get("invitations", path[2])
            if not invite or invite["workspaceId"] != workspace["id"]:
                raise AccountError("NOT_FOUND", "Invitation was not found", 404)
            current = timestamp()
            if invite.get("status") != "pending" or current >= parse_date(invite.get("expiresAt")):
                raise AccountError("INVITATION_CLOSED", "Invitation link is no longer available", 409)
            origin = invitation_origin()
            token = secrets.token_urlsafe(32)
            invite["manualTokenHash"] = hashlib.sha256(token.encode()).hexdigest()
            invite["manualExpiresAt"] = min(current + timedelta(hours=1), parse_date(invite["expiresAt"])).isoformat()
            storage.save("invitations", invite)
            return {"url": origin + "/#invite=" + quote(token), "expiresAt": invite["manualExpiresAt"]}, 200
        if len(path) == 2 and method == "POST":
            email = payload.get("email", "")
            if not isinstance(email, str) or len(email) > 254:
                raise AccountError("VALIDATION_ERROR", "A valid email address is required")
            email = email.strip()
            display, address = parseaddr(email)
            if display or address != email or "@" not in email or any(character.isspace() for character in email) or "." not in email.split("@")[-1]:
                raise AccountError("VALIDATION_ERROR", "A valid email address is required")
            assigned_role = payload.get("role", "coach")
            if assigned_role != "coach":
                raise AccountError("VALIDATION_ERROR", "Invitation role must be Coach")
            pending = pending_invites(storage, workspace["id"])
            if any(invite["email"].casefold() == email.casefold() for invite in pending):
                raise AccountError("INVITATION_EXISTS", "An invitation for this email is already pending", 409)
            members = [member for member in storage.list("memberships") if member["workspaceId"] == workspace["id"]]
            if any((storage.get("profiles", member["userId"]) or {}).get("email", "").casefold() == email.casefold() for member in members):
                raise AccountError("MEMBER_EXISTS", "This email already belongs to the Team", 409)
            if len(members) + len(pending) >= TEAM_SEAT_LIMIT:
                raise AccountError("SEAT_LIMIT_REACHED", "This Team has no available seats", 409)
            return queue_invitation(storage, identity, workspace, email, assigned_role), 201
        if len(path) == 4 and path[3] == "link" and method == "GET":
            invite = storage.get("invitations", path[2])
            if not invite or invite["workspaceId"] != workspace["id"]:
                raise AccountError("NOT_FOUND", "Invitation was not found", 404)
            return invitation_link(storage, workspace, invite)
        if len(path) == 3:
            invite = storage.get("invitations", path[2])
            if not invite or invite["workspaceId"] != workspace["id"]:
                raise AccountError("NOT_FOUND", "Invitation was not found", 404)
            if method == "DELETE":
                if invite["status"] != "pending":
                    raise AccountError("INVITATION_CLOSED", "Invitation is no longer pending", 409)
                invite.update({"status": "revoked", "tokenHash": ""})
                invite.pop("manualTokenHash", None)
                invite.pop("manualExpiresAt", None)
                storage.save("invitations", invite)
                if storage.get("invitationChallenges", invite["id"]):
                    storage.delete("invitationChallenges", invite["id"])
                for message in storage.list("outbox"):
                    if message.get("invitationId") == invite["id"]:
                        storage.delete("outbox", message["id"])
                return None, 204
        if len(path) == 4 and path[3] == "resend" and method == "POST":
            invite = storage.get("invitations", path[2])
            if not invite or invite["workspaceId"] != workspace["id"] or invite["status"] != "pending":
                raise AccountError("INVITATION_CLOSED", "Invitation is no longer pending", 409)
            if timestamp() - parse_date(invite["lastSentAt"]) < timedelta(seconds=60):
                raise AccountError("RESEND_THROTTLED", "Wait one minute before resending", 429)
            if timestamp() >= parse_date(invite["expiresAt"]) and len(pending_invites(storage, workspace["id"])) + sum(member["workspaceId"] == workspace["id"] for member in storage.list("memberships")) >= TEAM_SEAT_LIMIT:
                raise AccountError("SEAT_LIMIT_REACHED", "This Team has no available seats", 409)
            if invitation_delivery_mode() == "resend" and timestamp() < parse_date(invite["expiresAt"]):
                message = next((entry for entry in storage.list("outbox")
                                if entry.get("invitationId") == invite["id"] and entry.get("workspaceId") == workspace["id"]), None)
                if message and message.get("status") in {"pending", "failed"}:
                    invite["lastSentAt"] = timestamp().isoformat()
                    storage.save("invitations", invite)
                    status = deliver_invitation(storage, invite, message)
                    return {**{key: value for key, value in invite.items() if key not in {"tokenHash", "manualTokenHash"}}, "deliveryStatus": status}, 200
            return queue_invitation(storage, identity, workspace, invite["email"], invite["role"], invite), 200
    if path == ["me"]:
        if method == "GET":
            return {**profile, "userId": user_id, "roles": [role] if role else [],
                    "isProductOwner": is_product_owner(identity),
                    "emailVerified": identity.get("emailVerified") is True,
                    "workspaces": accessible(storage, user_id)}, 200
        if method == "PATCH":
            for key in ("name", "coachingTitle"):
                if key in payload:
                    value = payload[key]
                    if not isinstance(value, str) or len(value.strip()) > 120 or (key == "name" and not value.strip()):
                        raise AccountError("VALIDATION_ERROR", f"Invalid {key}")
                    profile[key] = value.strip()
            return storage.save("profiles", profile), 200
    if path == ["me", "preferences"] and method == "PATCH":
        profile["preferences"].update(validate_preferences(payload))
        return storage.save("profiles", profile)["preferences"], 200
    if path == ["workspaces"] and method == "GET":
        return {"items": accessible(storage, user_id)}, 200
    if path == ["workspace", "roster"]:
        if not workspace or workspace.get("kind") != "team":
            raise AccountError("NOT_FOUND", "Team roster was not found", 404)
        if method == "GET":
            require_permission(workspace, role, Permission.PLAY_READ)
            return {"items": workspace.get("roster", []), "revision": workspace.get("rosterRevision", 0)}, 200
        if method == "PATCH":
            require_permission(workspace, role, Permission.PLAY_WRITE)
            if payload.get("revision") != workspace.get("rosterRevision", 0):
                raise AccountError("CONFLICT", "Roster changed since it was loaded; reload before saving", 409)
            items = payload.get("items")
            fields = ("player_id", "first_name", "last_name", "email", "jersey_number", "offensive_position", "defensive_position", "grade", "graduation_year", "height", "weight", "status")
            if not isinstance(items, list) or len(items) > 2000:
                raise AccountError("VALIDATION_ERROR", "Roster must contain at most 2000 players")
            normalized = []
            identifiers = set()
            for index, item in enumerate(items, 1):
                if not isinstance(item, dict) or any(not isinstance(item.get(field, ""), str) or len(item.get(field, "")) > 254 for field in fields):
                    raise AccountError("VALIDATION_ERROR", f"Player {index}: fields must be text of at most 254 characters")
                player = {field: item.get(field, "").strip() for field in fields}
                identifier = item.get("id")
                try:
                    identifier = str(UUID(identifier))
                except (ValueError, TypeError, AttributeError):
                    raise AccountError("VALIDATION_ERROR", f"Player {index}: invalid internal ID")
                if identifier in identifiers:
                    raise AccountError("VALIDATION_ERROR", f"Player {index}: duplicate internal ID")
                identifiers.add(identifier)
                if not player["first_name"] or not player["last_name"]:
                    raise AccountError("VALIDATION_ERROR", f"Player {index}: first and last name are required")
                email = player["email"]
                if email:
                    display, address = parseaddr(email)
                    if display or address != email or email.count("@") != 1 or any(character.isspace() for character in email) or "." not in email.split("@")[-1]:
                        raise AccountError("VALIDATION_ERROR", f"Player {index}: invalid email address")
                if player["grade"] and not player["grade"].isdigit():
                    raise AccountError("VALIDATION_ERROR", f"Player {index}: grade must be a number")
                if player["graduation_year"] and (len(player["graduation_year"]) != 4 or not player["graduation_year"].isdigit()):
                    raise AccountError("VALIDATION_ERROR", f"Player {index}: graduation year must be four digits")
                if player["weight"]:
                    try:
                        weight = float(player["weight"])
                        if not 0 < weight < 2000:
                            raise ValueError()
                    except ValueError:
                        raise AccountError("VALIDATION_ERROR", f"Player {index}: weight must be a positive number")
                normalized.append({"id": identifier, **player})
            if len(json.dumps(normalized, ensure_ascii=False).encode("utf-8")) > 1000000:
                raise AccountError("VALIDATION_ERROR", "Roster is too large to save")
            workspace["roster"] = normalized
            workspace["rosterRevision"] = workspace.get("rosterRevision", 0) + 1
            storage.save("workspaces", workspace)
            return {"items": normalized, "revision": workspace["rosterRevision"]}, 200
    if path == ["workspace"]:
        if method == "GET":
            enter_workspace(storage, workspace)
            return summary(storage, workspace, role), 200
        if method == "PATCH":
            require_permission(workspace, role, Permission.WORKSPACE_SETTINGS)
            if "name" in payload and workspace["kind"] == "team":
                if not isinstance(payload["name"], str) or not 1 <= len(payload["name"].strip()) <= 120:
                    raise AccountError("VALIDATION_ERROR", "Team name is required (maximum 120 characters)")
                workspace["name"] = payload["name"].strip()
            if "defaults" in payload:
                workspace["defaults"].update(validate_preferences(payload["defaults"]))
            if "suggestionLists" in payload:
                workspace.setdefault("suggestionLists", {}).update(validate_suggestion_lists(payload["suggestionLists"]))
            if "scoutingTendencies" in payload:
                scouting_tendencies = workspace.get("scoutingTendencies", {})
                if isinstance(scouting_tendencies, str):
                    scouting_tendencies = {"offense.formation": scouting_tendencies}
                scouting_tendencies.update(validate_scouting_tendencies(payload["scoutingTendencies"]))
                workspace["scoutingTendencies"] = scouting_tendencies
            storage.save("workspaces", workspace)
            return summary(storage, workspace, role), 200
    if path == ["workspace", "ownership", "transfer"] and method == "POST":
        if workspace["kind"] != "team":
            raise AccountError("FORBIDDEN", "Only a Team Owner may transfer ownership", 403)
        require_permission(workspace, role, Permission.WORKSPACE_TRANSFER_OWNERSHIP)
        target_user_id = payload.get("userId")
        if not isinstance(target_user_id, str) or not target_user_id.strip():
            raise AccountError("VALIDATION_ERROR", "A Team member userId is required")
        if target_user_id == user_id:
            raise AccountError("VALIDATION_ERROR", "Choose another Team member to receive ownership")
        target = storage.get("memberships", membership_id(target_user_id, workspace["id"]))
        if target is None:
            raise AccountError("NOT_FOUND", "Team member was not found", 404)
        if target["role"] == "owner":
            raise AccountError("ALREADY_OWNER", "This Team member is already an Owner", 409)
        if target["role"] != "coach":
            raise AccountError("FORBIDDEN", "Only a supported Coach membership may receive ownership", 403)
        target["role"] = "owner"
        target["ownerSince"] = timestamp().isoformat()
        storage.save("memberships", target)
        return {"userId": target_user_id, "role": "owner"}, 200
    if path == ["workspace", "members"] and method == "GET":
        members = []
        for member in storage.list("memberships"):
            if member["workspaceId"] == workspace["id"]:
                member_profile = storage.get("profiles", member["userId"]) or {}
                members.append({"userId": member["userId"], "name": member_profile.get("name", "Coach"),
                                "coachingTitle": member_profile.get("coachingTitle", ""), "role": member["role"],
                                "dateJoined": member.get("ownerSince") if member["role"] == "owner" else member.get("joinedAt")})
        return {"items": members}, 200
    if len(path) == 3 and path[:2] == ["workspace", "members"]:
        require_permission(workspace, role, Permission.WORKSPACE_TRANSFER_OWNERSHIP if method == "PATCH" else Permission.MEMBER_REMOVE)
        member = storage.get("memberships", membership_id(path[2], workspace["id"]))
        if not member:
            raise AccountError("NOT_FOUND", "Member was not found", 404)
        if method == "PATCH":
            target_role = payload.get("role")
            if member["role"] == "owner":
                if member["userId"] != user_id:
                    raise AccountError("OWNER_TRANSFER_REQUIRED", "Transfer ownership before demoting another Owner", 409)
                if target_role != "coach":
                    raise AccountError("VALIDATION_ERROR", "An Owner may only demote themselves to Coach")
                owner_count = sum(item["workspaceId"] == workspace["id"] and item["role"] == "owner" for item in storage.list("memberships"))
                if owner_count < 2:
                    raise AccountError("OWNER_TRANSFER_REQUIRED", "Transfer ownership before demoting the last Owner", 409)
            if target_role != "coach":
                raise AccountError("VALIDATION_ERROR", "Role must be Coach")
            member["role"] = target_role
            member.pop("ownerSince", None)
            storage.save("memberships", member)
            return {"userId": member["userId"], "role": member["role"]}, 200
        if method == "DELETE":
            if member["role"] == "owner":
                raise AccountError("OWNER_TRANSFER_REQUIRED", "Demote yourself to Coach before leaving the Team", 409)
            storage.delete("memberships", member["id"])
            return None, 204
    if path == ["workspace", "billing"] and method == "GET":
        if not has_permission(role, Permission.WORKSPACE_SETTINGS):
            return {"managedByTeam": True, "status": summary(storage, workspace, role)["subscription"]["status"]}, 200
        plan = workspace["subscription"].get("kind", workspace["kind"])
        return {"subscription": summary(storage, workspace, role)["subscription"], "prices": PRICES[plan],
            "plans": {kind: dict(prices) for kind, prices in PRICES.items() if kind != "free"},
                "taxIncluded": True, "provider": "mock" if is_mock() else "paddle", "connected": False}, 200
    if path[:2] == ["workspace", "billing"] and method == "POST":
        if not has_permission(role, Permission.WORKSPACE_SETTINGS):
            raise AccountError("FORBIDDEN", "Only the subscription Owner may manage billing", 403)
        raise AccountError("BILLING_NOT_CONNECTED", "Paddle checkout and portal are not configured for this workspace", 503)
    return None