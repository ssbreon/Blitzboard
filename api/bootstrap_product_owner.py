import argparse
import json
import os
from pathlib import Path


def load_local_settings():
    """Load local app settings and refuse execution outside local Entra testing."""
    settings_path = Path(__file__).with_name("local.settings.json")
    settings = json.loads(settings_path.read_text(encoding="utf-8"))
    for key, value in settings.get("Values", {}).items():
        os.environ.setdefault(key, str(value))
    if (
        os.getenv("AUTH_MODE", "").lower() != "entra"
        or os.getenv("APP_ENVIRONMENT") != "local"
    ):
        raise RuntimeError("Product Owner bootstrap is restricted to local Entra testing")
    if os.getenv("WEBSITE_SITE_NAME") or os.getenv("WEBSITE_INSTANCE_ID"):
        raise RuntimeError("Do not run the local Product Owner bootstrap in Azure")


def main():
    """Bootstrap a locally signed-in, verified Product Owner's founding team."""
    load_local_settings()
    parser = argparse.ArgumentParser(description="Bootstrap a verified Product Owner's local Founding Team.")
    parser.add_argument(
        "email",
        nargs="?",
        default=os.getenv("BOOTSTRAP_PRODUCT_OWNER_EMAIL", "ssbreon@hotmail.com"),
        help="Exact verified email of an allowlisted Product Owner who has signed in locally",
    )
    parser.add_argument("--workspace-name", default="Blitzboard Founding Team")
    args = parser.parse_args()

    import accounts
    import function_app

    email = args.email.strip().casefold()
    allowed = {"ssbreon@hotmail.com", "ssbbreon@gmail.com"}
    allowed.update(
        value.strip().casefold()
        for value in os.getenv("PRODUCT_OWNER_EMAIL_WHITELIST", "").split(",")
        if value.strip()
    )
    if email not in allowed:
        raise RuntimeError("The email must be in the Product Owner whitelist")
    matches = [
        profile
        for profile in function_app.storage.list("profiles")
        if profile.get("email", "").casefold() == email and profile.get("emailVerified") is True
    ]
    if len(matches) != 1:
        raise RuntimeError("Expected exactly one locally signed-in profile with that verified email")
    workspace = accounts.bootstrap_product_owner(function_app.storage, matches[0]["id"], args.workspace_name)
    print(json.dumps({
        "workspaceId": workspace["id"],
        "workspaceName": workspace["name"],
        "role": "owner",
        "earlyAccessEnabled": True,
    }))


if __name__ == "__main__":
    main()