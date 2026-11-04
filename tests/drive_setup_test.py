import importlib.util
import contextlib
import io
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import MagicMock, Mock, patch
import urllib.error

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


class FakeHTTPResponse:
    status = 200
    def __enter__(self): return self
    def __exit__(self, *args): pass


class FakeOpener:
    def __init__(self): self.requests = []
    def open(self, request, timeout):
        self.requests.append(request)
        return FakeHTTPResponse()


class DriveSetupTest(unittest.TestCase):
    def test_windows_token_dialog_pastes_and_masks_without_printing(self):
        fake_token = "sbp_fc_" + "x" * 40
        root = MagicMock()
        root.clipboard_get.return_value = fake_token
        entry = MagicMock()
        entry.get.return_value = fake_token
        buttons = {}

        def create_button(parent, *, text, width, command):
            buttons[text] = command
            return MagicMock()

        def simulate_user():
            root.clipboard_get.assert_not_called()
            buttons["Paste"]()
            buttons["Continue"]()

        root.mainloop.side_effect = simulate_user
        fake_tk = types.SimpleNamespace(
            Tk=Mock(return_value=root), Label=Mock(return_value=MagicMock()),
            Entry=Mock(return_value=entry), Frame=Mock(return_value=MagicMock()),
            Button=Mock(side_effect=create_button), END="end", TclError=RuntimeError,
        )
        captured = io.StringIO()
        with contextlib.redirect_stdout(captured), contextlib.redirect_stderr(captured):
            result = setup.supabase_token_dialog(fake_tk)
        self.assertEqual(result, fake_token)
        self.assertNotIn(fake_token, captured.getvalue())
        fake_tk.Entry.assert_called_once_with(root, show="*", width=58)
        root.clipboard_get.assert_called_once_with()
        entry.insert.assert_called_once_with(0, fake_token)
        root.destroy.assert_called_once_with()

    def test_windows_token_dialog_rejects_incomplete_input_and_allows_cancel(self):
        root = MagicMock()
        root.clipboard_get.return_value = "invalid.token"
        entry = MagicMock()
        entry.get.return_value = "invalid.token"
        buttons = {}

        def create_button(parent, *, text, width, command):
            buttons[text] = command
            return MagicMock()

        def simulate_user():
            buttons["Paste"]()
            buttons["Continue"]()
            root.quit.assert_not_called()
            buttons["Cancel"]()

        root.mainloop.side_effect = simulate_user
        fake_tk = types.SimpleNamespace(
            Tk=Mock(return_value=root), Label=Mock(return_value=MagicMock()),
            Entry=Mock(return_value=entry), Frame=Mock(return_value=MagicMock()),
            Button=Mock(side_effect=create_button), END="end", TclError=RuntimeError,
        )
        with self.assertRaisesRegex(ValueError, "supabase_token_cancelled"):
            setup.supabase_token_dialog(fake_tk)
        root.destroy.assert_called_once_with()

    def test_empty_or_unrecognized_token_stops_before_network_request(self):
        for token, code in [("", "empty_supabase_token"), ("invalid.token", "invalid_supabase_token")]:
            opener = FakeOpener()
            with self.assertRaisesRegex(ValueError, code):
                setup.check_supabase_access(token, opener)
            self.assertEqual(opener.requests, [])

    def test_error_reporting_never_includes_secrets_or_response_details(self):
        secret = "example-secret-must-not-be-printed"
        errors = [
            ("supabase_access", ValueError(secret), "unexpected_error"),
            ("supabase_access", ValueError("empty_supabase_token"), "empty_supabase_token"),
            ("supabase_access", urllib.error.HTTPError("https://example.invalid/" + secret, 403, secret, {}, None), "http_403"),
        ]
        for stage, error, expected_code in errors:
            captured = io.StringIO()
            with contextlib.redirect_stderr(captured):
                setup.report_error(stage, error)
            self.assertIn(expected_code, captured.getvalue())
            self.assertIn(stage, captured.getvalue())
            self.assertNotIn(secret, captured.getvalue())

    def test_main_identifies_empty_token_at_supabase_access_stage(self):
        captured = io.StringIO()
        fake_opener = FakeOpener()
        with patch.object(setup.sys, "argv", ["setup.py", "--client", "client.json", "--account", "owner@example.com"]), \
             patch.object(setup, "load_client", return_value=CLIENT), \
             patch.object(setup, "read_supabase_token", return_value=""), \
             patch.object(setup.urllib.request, "build_opener", return_value=fake_opener), \
             contextlib.redirect_stderr(captured):
            self.assertEqual(setup.main(), 1)
        self.assertIn("Stage: supabase_access", captured.getvalue())
        self.assertIn("empty_supabase_token", captured.getvalue())
        self.assertEqual(fake_opener.requests, [])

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
        with self.assertRaisesRegex(ValueError, "invalid_secret_values"):
            setup.install_config("sbp_fc_" + "x" * 40, {"GOOGLE_REFRESH_TOKEN": "abc\nBAD=1"}, FakeOpener())

    def test_rejects_missing_refresh_or_mismatched_client_before_creating_folder(self):
        session = Session()
        for credentials in [types.SimpleNamespace(client_id=CLIENT["client_id"], refresh_token=""), types.SimpleNamespace(client_id="other", refresh_token="token")]:
            with self.assertRaises(ValueError):
                setup.create_config(session, credentials, CLIENT, "owner@example.com")
        self.assertEqual(session.posts, [])

    def test_supabase_sends_only_four_secrets_to_exact_project_over_https(self):
        opener = FakeOpener()
        token = "sbp_fc_" + "x" * 40
        values = setup.create_config(Session(), CREDS, CLIENT, "owner@example.com")
        setup.check_supabase_access(token, opener)
        setup.install_config(token, values, opener)
        self.assertEqual([r.get_method() for r in opener.requests], ["GET", "POST"])
        self.assertTrue(all(r.full_url == setup.SUPABASE_SECRETS and r.full_url.startswith("https://api.supabase.com/") for r in opener.requests))
        self.assertEqual({row["name"] for row in json.loads(opener.requests[1].data)}, setup.SECRET_NAMES)
        self.assertNotIn("TEMIZ_ENABLE_DRAFT_API", opener.requests[1].data.decode())


if __name__ == "__main__":
    unittest.main()
