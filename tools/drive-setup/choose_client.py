"""Start the owner-run Drive setup after selecting the OAuth JSON on Windows."""
from pathlib import Path
import subprocess
import sys


def choose_client():
    import tkinter as tk
    from tkinter import filedialog

    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    try:
        return filedialog.askopenfilename(
            parent=root,
            title="Select the downloaded Google Desktop OAuth JSON",
            filetypes=[("Google OAuth JSON", "*.json")],
        )
    finally:
        root.destroy()


def main():
    print("Select the Google Desktop OAuth JSON in the file dialog.", flush=True)
    try:
        client_path = choose_client()
    except Exception:
        print("Could not open the file dialog. Please ask for help.")
        return 1
    if not client_path:
        print("No file selected. Setup cancelled.")
        return 1
    account = input("Google Drive owner's email: ").strip()
    if not account:
        print("Email is required. Setup cancelled.")
        return 1
    print("Do not share the authorization link, token, or OAuth JSON.", flush=True)
    return subprocess.run(
        [sys.executable, str(Path(__file__).with_name("setup.py")),
         "--client", client_path, "--account", account],
        check=False,
    ).returncode


if __name__ == "__main__":
    raise SystemExit(main())
