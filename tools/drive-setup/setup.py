"""Owner-run Google OAuth setup for the Temiz Iz photo folder.

Uses Google's installed-app OAuth library with PKCE and loopback only. It never
enables the application or sends its credentials to this repository or chat.
The resulting local env file must be sent to the correct Supabase project via
its dashboard or CLI and then deleted by the owner.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import sys
import tempfile

SCOPES = ["openid", "https://www.googleapis.com/auth/userinfo.email", "https://www.googleapis.com/auth/drive.file"]
GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/auth"
GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token"
FOLDER_MIME = "application/vnd.google-apps.folder"
SAFE_VALUE = re.compile(r"^[A-Za-z0-9._~/-]{1,4096}$")
FOLDER_ID = re.compile(r"^[A-Za-z0-9_-]{10,200}$")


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


def write_config(stream, values: dict) -> None:
    for key, value in values.items():
        if not re.fullmatch(r"GOOGLE_[A-Z_]+", key) or not isinstance(value, str) or not SAFE_VALUE.fullmatch(value):
            raise ValueError("unsafe_secret_value")
        stream.write(f"{key}={value}\n")
    stream.flush()
    os.fsync(stream.fileno())


def main() -> int:
    parser = argparse.ArgumentParser(description="Connect the photo owner's Google Drive to the Temiz Iz project.")
    parser.add_argument("--client", type=Path, required=True, help="Downloaded Google Cloud Desktop OAuth client JSON; keep it private.")
    parser.add_argument("--account", required=True, help="Google account email that must own the new photo folder.")
    parser.add_argument("--output", type=Path, default=Path(tempfile.gettempdir()) / "temiz-iz-drive.env", help="Private temporary env file; must not exist yet.")
    args = parser.parse_args()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", args.account) or len(args.account) > 254:
        print("Invalid account email.", file=sys.stderr)
        return 1
    output_created = False
    try:
        client = load_client(args.client)
        # Reserve the output path before asking Google for consent or creating a folder.
        fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        output_created = True
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as stream:
            from google_auth_oauthlib.flow import InstalledAppFlow
            flow = InstalledAppFlow.from_client_config({"installed": client}, scopes=SCOPES, autogenerate_code_verifier=True)
            credentials = flow.run_local_server(
                host="127.0.0.1", port=0, timeout_seconds=300, prompt="consent", login_hint=args.account,
                authorization_prompt_message="Open this Google authorization link if a browser did not open: {url}",
                success_message="Google authorization completed. Return to the setup window.",
            )
            config = create_config(flow.authorized_session(), credentials, client, args.account)
            write_config(stream, config)
        print("Google account verified; a private Temiz Iz photo folder was created.")
        print("Private temporary secrets file:", args.output)
        print("Transfer it to the Temiz Iz Supabase project using the official CLI, then delete the local file.")
        print("Do not send the file, its contents, or Google credentials in chat.")
        return 0
    except Exception as exc:
        if output_created:
            try:
                args.output.unlink(missing_ok=True)
            except OSError:
                pass
        # Do not echo Google's errors or URLs: they may include credentials or codes.
        print(f"Setup did not complete ({type(exc).__name__}). No settings were sent to Supabase.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
