#!/usr/bin/env python3
"""Write an App Store Connect .p8 from APP_STORE_CONNECT_API_KEY_BASE64.

Accepts the AuthKey file itself or base64 of that file. Extra filename
lines, quotes, wrapped lines, and Unicode dashes are ignored. The key is
checked with openssl and is never printed.
"""
import base64
import os
import re
import subprocess
import sys

DASHES = {
    "\u2010": "-",
    "\u2011": "-",
    "\u2012": "-",
    "\u2013": "-",
    "\u2014": "-",
    "\u2212": "-",
    "\u00ad": "",
    "\ufeff": "",
    "\u201c": '"',
    "\u201d": '"',
    "\u2018": "'",
    "\u2019": "'",
}


def fail(msg: str) -> None:
    print(f"::error::{msg}", file=sys.stderr)
    raise SystemExit(1)


def normalize(text: str) -> str:
    for src, dst in DASHES.items():
        text = text.replace(src, dst)
    text = text.strip().lstrip("\ufeff")
    if len(text) >= 2 and text[0] == text[-1] and text[0] in "\"'":
        text = text[1:-1].strip()
    text = text.replace("\\r\\n", "\n").replace("\\n", "\n")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    return text.strip().rstrip("%").strip()


def wrap_pem(label: str, body: str) -> str:
    lines = "\n".join(body[i : i + 64] for i in range(0, len(body), 64))
    return f"-----BEGIN {label}-----\n{lines}\n-----END {label}-----\n"


def extract_pem(text: str):
    match = re.search(r"-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----", text)
    if not match:
        return None
    label = match.group(1)
    end = f"-----END {label}-----"
    stop = text.find(end, match.end())
    if stop < 0:
        return None
    body = re.sub(r"[^A-Za-z0-9+/=]", "", text[match.end() : stop])
    if len(body) < 40:
        return None
    return wrap_pem(label, body)


def pem_from_der(der: bytes) -> str:
    return wrap_pem("PRIVATE KEY", base64.b64encode(der).decode())


def decode_b64(text: str):
    compact = re.sub(r"\s+", "", text)
    compact = re.sub(r"(?i)^data:[^,]*,", "", compact)
    compact = re.sub(r"(?i)^authkey_[a-z0-9]+\.p8", "", compact)
    compact = compact.rstrip("%")
    if len(compact) < 40:
        return None
    padded = compact.replace("-", "+").replace("_", "/")
    padded += "=" * ((4 - len(padded) % 4) % 4)
    if not re.fullmatch(r"[A-Za-z0-9+/]+=*", padded):
        return None
    try:
        return base64.b64decode(padded, validate=True)
    except Exception:
        return None


def pem_from_bytes(blob: bytes):
    if blob[:1] == b"\x30":
        return pem_from_der(blob)
    try:
        text = normalize(blob.decode("utf-8"))
    except UnicodeDecodeError:
        return None
    found = extract_pem(text)
    if found:
        return found
    inner = decode_b64(text)
    if inner and inner[:1] == b"\x30":
        return pem_from_der(inner)
    if inner:
        try:
            return extract_pem(normalize(inner.decode("utf-8")))
        except UnicodeDecodeError:
            return None
    return None


def candidate(text: str):
    found = extract_pem(text)
    if found:
        return found
    blob = decode_b64(text)
    if blob:
        found = pem_from_bytes(blob)
        if found:
            return found
    chunks = re.findall(r"[A-Za-z0-9+/=\-_]{80,}", text)
    if chunks:
        return pem_from_bytes(decode_b64(max(chunks, key=len)) or b"")
    return None


def openssl_accepts(path: str) -> bool:
    result = subprocess.run(
        ["openssl", "pkey", "-in", path, "-noout"],
        capture_output=True,
    )
    return result.returncode == 0


def main() -> None:
    if len(sys.argv) != 2:
        fail("decode-asc-key.py needs the output path of the .p8 file.")
    raw = os.environ.get("ASC_KEY_B64", "")
    if not raw.strip():
        fail("APP_STORE_CONNECT_API_KEY_BASE64 is empty.")
    pem = candidate(normalize(raw))
    path = sys.argv[1]
    if not pem or not openssl_accepts_text(pem, path):
        fail(
            "APP_STORE_CONNECT_API_KEY_BASE64 is not the current AuthKey .p8. "
            "On the Mac run: base64 -i ~/Downloads/AuthKey_XXXXXXXXXX.p8 | pbcopy "
            "and update that secret together with APP_STORE_CONNECT_API_KEY_ID. "
            "Do not upload the .p8 file into the repository."
        )


def openssl_accepts_text(pem: str, path: str) -> bool:
    if not pem.endswith("\n"):
        pem += "\n"
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(pem)
    os.chmod(path, 0o600)
    if openssl_accepts(path):
        return True
    os.remove(path)
    return False


if __name__ == "__main__":
    main()
