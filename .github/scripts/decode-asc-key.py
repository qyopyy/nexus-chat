#!/usr/bin/env python3
"""Write an App Store Connect .p8 from APP_STORE_CONNECT_API_KEY_BASE64.

Accepts the raw AuthKey file (PEM, including -----BEGIN PRIVATE KEY-----)
or base64 of that file, with or without line breaks. Never prints the key.
"""
import base64
import os
import re
import sys


def fail(msg: str) -> None:
    print(f"::error::{msg}", file=sys.stderr)
    raise SystemExit(1)


def normalize(text: str) -> str:
    text = text.strip().lstrip("\ufeff")
    if len(text) >= 2 and text[0] == text[-1] and text[0] in "\"'":
        text = text[1:-1].strip()
    text = text.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\r\n", "\n").replace("\r", "\n")
    return text.strip()


def looks_like_pem(text: str) -> bool:
    return "-----BEGIN" in text and "PRIVATE KEY-----" in text


def pem_from_der(der: bytes) -> str:
    body = base64.b64encode(der).decode()
    lines = "\n".join(body[i : i + 64] for i in range(0, len(body), 64))
    return f"-----BEGIN PRIVATE KEY-----\n{lines}\n-----END PRIVATE KEY-----"


def decode_once(text: str):
    compact = re.sub(r"\s+", "", text)
    if not compact or not re.fullmatch(r"[A-Za-z0-9+/=]+", compact):
        return None
    try:
        return base64.b64decode(compact, validate=True)
    except Exception:
        return None


def main() -> None:
    if len(sys.argv) != 2:
        fail("decode-asc-key.py needs the output path of the .p8 file.")
    raw = os.environ.get("ASC_KEY_B64", "")
    if not raw.strip():
        fail("APP_STORE_CONNECT_API_KEY_BASE64 is empty.")

    text = normalize(raw)
    pem = text if looks_like_pem(text) else None
    if pem is None:
        decoded = decode_once(text)
        if decoded is None:
            fail(
                "APP_STORE_CONNECT_API_KEY_BASE64 is not a .p8. "
                "Paste AuthKey_*.p8 as-is, or base64 of that file. Do not paste the .cer or the .p12."
            )
        try:
            decoded_text = normalize(decoded.decode("utf-8"))
        except UnicodeDecodeError:
            decoded_text = ""
        if looks_like_pem(decoded_text):
            pem = decoded_text
        else:
            inner = decode_once(decoded_text) if decoded_text else None
            if inner is not None:
                try:
                    inner_text = normalize(inner.decode("utf-8"))
                except UnicodeDecodeError:
                    inner_text = ""
                if looks_like_pem(inner_text):
                    pem = inner_text
            if pem is None and decoded[:1] == b"\x30":
                pem = pem_from_der(decoded)

    if not pem or not looks_like_pem(pem):
        fail(
            "APP_STORE_CONNECT_API_KEY_BASE64 did not contain an App Store Connect .p8 private key. "
            "On the Mac run: base64 -i AuthKey_*.p8 | pbcopy and replace that secret."
        )
    if not pem.endswith("\n"):
        pem += "\n"
    path = sys.argv[1]
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(pem)
    os.chmod(path, 0o600)


if __name__ == "__main__":
    main()
