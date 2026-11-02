import importlib.util
import io
import json
from pathlib import Path
import tempfile
import types
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "tools" / "drive-setup" / "setup.py"
spec = importlib.util.spec_from_file_location("temiz_drive_setup", SCRIPT)
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)

CLIENT = {"client_id": "12345-example.apps.googleusercontent.com", "client_secret": "GOCSPX-example", "auth_uri": setup.GOOGLE_AUTH_URI, "token_uri": setup.GOOGLE_TOKEN_URI}
CREDS = types.SimpleNamespace(client_id=CLIENT["client_id"], refresh_token="1//example_token")


class Response:
    def __init__(self, body): self.body = body
    def raise_for_status(self): pass
    def json(self): return self.body


class Session:
    def __init__(self, email="owner@example.com", shared=False):
        self.email, self.shared, self.posts = email, shared, []
    def get(self, url, **kwargs):
        assert url == "https://openidconnect.googleapis.com/v1/userinfo"
        return Response({"email": self.email, "email_verified": True})
    def post(self, url, **kwargs):
        self.posts.append((url, kwargs))
        return Response({"id": "abcdefghijklmnop", "mimeType": setup.FOLDER_MIME, "ownedByMe": True, "shared": self.shared})


class DriveSetupTest(unittest.TestCase):
    def test_rejects_other_account_before_creating_any_folder(self):
        session = Session("other@example.com")
        with self.assertRaisesRegex(ValueError, "wrong_google_account"):
            setup.create_config(session, CREDS, CLIENT, "owner@example.com")
        self.assertEqual(session.posts, [])

    def test_creates_only_owned_private_folder_and_expected_secrets(self):
        session = Session()
        values = setup.create_config(session, CREDS, CLIENT, "owner@example.com")
        self.assertEqual(set(values), {"GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GOOGLE_FOLDER_ID"})
        self.assertEqual(session.posts[0][1]["json"]["mimeType"], setup.FOLDER_MIME)
        with self.assertRaisesRegex(ValueError, "private_owned_folder"):
            setup.create_config(Session(shared=True), CREDS, CLIENT, "owner@example.com")

    def test_rejects_untrusted_oauth_endpoints_and_env_injection(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "client.json"
            path.write_text(json.dumps({"installed": CLIENT}), encoding="utf-8")
            self.assertEqual(setup.load_client(path)["client_id"], CLIENT["client_id"])
            path.write_text(json.dumps({"installed": {**CLIENT, "token_uri": "https://example.com/token"}}), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "oauth_endpoints"):
                setup.load_client(path)
        with self.assertRaisesRegex(ValueError, "unsafe_secret_value"):
            setup.write_config(io.StringIO(), {"GOOGLE_REFRESH_TOKEN": "abc\nBAD=1"})

    def test_rejects_missing_refresh_or_mismatched_client_before_creating_folder(self):
        session = Session()
        for credentials in [types.SimpleNamespace(client_id=CLIENT["client_id"], refresh_token=""), types.SimpleNamespace(client_id="other", refresh_token="token")]:
            with self.assertRaises(ValueError):
                setup.create_config(session, credentials, CLIENT, "owner@example.com")
        self.assertEqual(session.posts, [])


if __name__ == "__main__":
    unittest.main()
