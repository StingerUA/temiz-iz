"""Owner-run Google OAuth setup for the Temiz Iz photo folder.

Uses Google's installed-app OAuth library with PKCE and loopback only. It never
enables the application or sends its credentials to this repository or chat.
An owner-supplied, scoped Supabase token is used only in memory to transmit the
Google credentials over HTTPS directly to this project's Edge Function secrets.
"""
from __future__ import annotations

import argparse
import getpass
import json
import logging
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request

SCOPES = ["openid", "https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/drive.file"]
GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/auth"
GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token"
FOLDER_MIME = "application/vnd.google-apps.folder"
SAFE_VALUE = re.compile(r"^[A-Za-z0-9._~/-]{1,4096}$")
FOLDER_ID = re.compile(r"^[A-Za-z0-9_-]{10,200}$")
PROJECT_REF = "uqgeyeqoyoopikhjtgxi"
SUPABASE_SECRETS = f"https://api.supabase.com/v1/projects/{PROJECT_REF}/secrets"
SECRET_NAMES = {"GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GOOGLE_FOLDER_ID"}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Credentials and Google refresh tokens must never follow a redirect.
        raise urllib.error.HTTPError(req.full_url, code, "redirect_not_allowed", headers, fp)


def check_supabase_access(token: str, opener) -> None:
    if not re.fullmatch(r"[A-Za-z0-9_-]{20,512}", token):
        raise ValueError("invalid_supabase_token")
    request = urllib.request.Request(SUPABASE_SECRETS, headers={"Authorization": "Bearer " + token}, method="GET")
    with opener.open(request, timeout=20) as response:
        if response.status != 200:
            raise ValueError("supabase_access_unavailable")


def install_config(token: str, values: dict, opener) -> None:
    if set(values) != SECRET_NAMES or any(not isinstance(v, str) or not SAFE_VALUE.fullmatch(v) for v in values.values()):
        raise ValueError("invalid_secret_values")
    body = json.dumps([{"name": key, "value": value} for key, value in values.items()]).encode("utf-8")
    request = urllib.request.Request(
        SUPABASE_SECRETS, data=body,
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"}, method="POST",
    )
    with opener.open(request, timeout=20) as response:
        if not 200 <= response.status < 300:
            raise ValueError("supabase_secret_save_failed")


def load_client(path: Path) -> dict:
    if path.stat().st_size > 32 * 1024:
        raise ValueError("client_file_too_large")
    data = json.loads(path.read_text(encoding="utf-8"))
    client = data.get("installed") if isinstance(data, dict) else None
    if not isinstance(client, dict):
        raise ValueError("desktop_client_required")
    if client.get("auth_uri") != GOOGLE_AUTH_URI or client.get("token_uri") != GOOGLE_TOKEN_URI:
        raise ValueError("unexpected_oauth_endpoints")
    for key in ("client_id", "client_secret"):
        if not isinstance(client.get(key), str) or not SAFE_VALUE.fullmatch(client[key]):
            raise ValueError("invalid_client_file")
    if not client["client_id"].endswith(".apps.googleusercontent.com"):
        raise ValueError("invalid_client_id")
    return client


def create_config(session, credentials, client: dict, expected_email: str) -> dict:
    if not credentials.refresh_token or not SAFE_VALUE.fullmatch(credentials.refresh_token):
        raise ValueError("missing_refresh_token")
    if credentials.client_id != client["client_id"]:
        raise ValueError("oauth_client_mismatch")
    identity = session.get("https://openidconnect.googleapis.com/v1/userinfo", timeout=20)
    identity.raise_for_status()
    user = identity.json()
    if user.get("email_verified") is not True or str(user.get("email", "")).lower() != expected_email.lower():
        raise ValueError("wrong_google_account")
    response = session.post(
        "https://www.googleapis.com/drive/v3/files",
        params={"fields": "id,mimeType,ownedByMe,shared"},
        json={"name": "Temiz Iz Photos", "mimeType": FOLDER_MIME},
        timeout=30,
    )
    response.raise_for_status()
    folder = response.json()
    if (not FOLDER_ID.fullmatch(str(folder.get("id", ""))) or folder.get("mimeType") != FOLDER_MIME
            or folder.get("ownedByMe") is not True or folder.get("shared") is not False):
        raise ValueError("private_owned_folder_not_confirmed")
    return {
        "GOOGLE_CLIENT_ID": client["client_id"],
        "GOOGLE_CLIENT_SECRET": client["client_secret"],
        "GOOGLE_REFRESH_TOKEN": credentials.refresh_token,
        "GOOGLE_FOLDER_ID": folder["id"],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Connect the photo owner's Google Drive to the Temiz Iz project.")
    parser.add_argument("--client", type=Path, required=True, help="Downloaded Google Cloud Desktop OAuth client JSON; keep it private.")
    parser.add_argument("--account", required=True, help="Google account email that must own the new photo folder.")
    args = parser.parse_args()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", args.account) or len(args.account) > 254:
        print("Invalid account email.", file=sys.stderr)
        return 1
    try:
        client = load_client(args.client)
        opener = urllib.request.build_opener(NoRedirect())
        token = getpass.getpass("Short-lived Supabase project token (input hidden): ").strip()
        check_supabase_access(token, opener)
        logging.getLogger("google_auth_oauthlib").setLevel(logging.WARNING)
        logging.getLogger("requests_oauthlib").setLevel(logging.WARNING)
        from google_auth_oauthlib.flow import InstalledAppFlow
        flow = InstalledAppFlow.from_client_config({"installed": client}, scopes=SCOPES, autogenerate_code_verifier=True)
        credentials = flow.run_local_server(
            host="127.0.0.1", port=0, timeout_seconds=300, prompt="consent", login_hint=args.account,
            authorization_prompt_message="Open this Google authorization link if a browser did not open: {url}",
            success_message="Google authorization completed. Return to the setup window.",
        )
        config = create_config(flow.authorized_session(), credentials, client, args.account)
        install_config(token, config, opener)
        print("Google account verified; a private Temiz Iz photo folder was created.")
        print("Google settings were sent directly to the Temiz Iz Supabase project. The application remains disabled.")
        print("Revoke the temporary Supabase token and delete the downloaded Google client JSON when finished.")
        return 0
    except Exception as exc:
        # Do not echo Google's errors or URLs: they may include credentials or codes.
        print(f"Setup did not complete ({type(exc).__name__}). Check Supabase secrets and Drive for a folder before retrying.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
