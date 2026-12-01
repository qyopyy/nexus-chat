#!/usr/bin/env python3
"""Write an App Store profile that includes the certificate inside the .p12."""
import base64, json, os, re, subprocess, sys, time, urllib.parse, urllib.request, urllib.error
from pathlib import Path

def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

def der_to_raw(der: bytes) -> bytes:
    if der[0] != 0x30:
        raise SystemExit("Apple key signature was not DER")
    i = 2
    def read_int(i: int):
        if der[i] != 0x02:
            raise SystemExit("Apple key signature was not DER")
        ln = der[i + 1]
        i += 2
        if ln & 0x80:
            n = ln & 0x7F
            ln = int.from_bytes(der[i:i + n], "big")
            i += n
        val = der[i:i + ln].lstrip(b"\x00") or b"\x00"
        return val.rjust(32, b"\x00")[-32:], i + ln
    r, i = read_int(i)
    s, _ = read_int(i)
    return r + s

def clean(value: str) -> str:
    return value.strip().strip('"').strip("'").replace("\r", "").replace("\n", "").strip()

def signing_ids():
    """Key ID and Issuer ID, with filename paste and swapped fields tolerated."""
    kid = clean(os.environ.get("ASC_KEY_ID", ""))
    iss = clean(os.environ.get("ASC_ISSUER_ID", ""))
    if kid.lower().startswith("authkey_"):
        kid = kid.split("_", 1)[1]
    if kid.lower().endswith(".p8"):
        kid = kid[:-3]
    found = re.search(
        r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}",
        iss,
    )
    if found:
        iss = found.group(0)
    uuid = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
    key = re.compile(r"^[A-Za-z0-9]{10}$")
    if uuid.match(kid) and key.match(iss):
        kid, iss = iss, kid
    return kid, iss

def token(key_path: str) -> str:
    kid, iss = signing_ids()
    header = b64url(json.dumps({"alg": "ES256", "kid": kid, "typ": "JWT"}).encode())
    now = int(time.time())
    payload = b64url(json.dumps({
        "iss": iss,
        "iat": now,
        "exp": now + 600,
        "aud": "appstoreconnect-v1",
    }).encode())
    signing = f"{header}.{payload}".encode()
    der = subprocess.check_output(["openssl", "dgst", "-sha256", "-sign", key_path], input=signing)
    return f"{header}.{payload}.{b64url(der_to_raw(der))}"

def api(tok: str, method: str, url: str, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": f"Bearer {tok}",
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(req, timeout=40) as res:
            raw = res.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="replace")
        if e.code == 401:
            kid, iss = signing_ids()
            print(
                "::error::App Store Connect rejected the API token. "
                f"Key ID length is {len(kid)}, Issuer ID length is {len(iss)}. "
                "Set APP_STORE_CONNECT_API_KEY_ID to 634X5YPSMT "
                "and APP_STORE_CONNECT_API_KEY_BASE64 to base64 of AuthKey_634X5YPSMT.p8. "
                "AuthKey_D68L923956.p8 is a different key and Apple rejects it with this Key ID. "
                "APP_STORE_CONNECT_ISSUER_ID stays 773af25b-c581-4ae9-8734-ed2fdc93f0c6.",
                file=sys.stderr,
            )
            raise SystemExit(1)
        raise SystemExit(f"App Store Connect {method} failed: {e.code} {body[:300]}")

def iter_certs(data: bytes):
    """Yield each PEM certificate. pkcs12 -nokeys writes bag attributes before the PEM."""
    text = data.decode("utf-8", errors="replace")
    begin = "-----BEGIN CERTIFICATE-----"
    end = "-----END CERTIFICATE-----"
    start = 0
    found = False
    while True:
        i = text.find(begin, start)
        if i < 0:
            break
        j = text.find(end, i)
        if j < 0:
            break
        found = True
        yield text[i : j + len(end)].encode() + b"\n"
        start = j + len(end)
    if not found:
        yield data

def fingerprint(data: bytes) -> str:
    cmd = ["openssl", "x509", "-noout", "-fingerprint", "-sha1"]
    if not data.lstrip().startswith(b"-----"):
        cmd[2:2] = ["-inform", "DER"]
    try:
        out = subprocess.check_output(cmd, input=data, stderr=subprocess.PIPE)
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or b"").decode("utf-8", "replace").strip().splitlines()
        line = detail[-1] if detail else "openssl could not read the certificate"
        print(f"::error::Could not read the certificate inside the .p12 ({line}).", file=sys.stderr)
        raise SystemExit(1)
    return out.decode().split("=", 1)[1].strip().replace(":", "").upper()

def main():
    bundle = os.environ["BUNDLE_ID"]
    leaf = Path(os.environ["LEAF_PEM"]).read_bytes()
    wanted = {fingerprint(blob) for blob in iter_certs(leaf)}
    if not wanted:
        print("::error::The .p12 did not contain a certificate.", file=sys.stderr)
        raise SystemExit(1)
    key_path = os.environ["ASC_KEY_PATH"]
    tok = token(key_path)
    certs = api(tok, "GET", "https://api.appstoreconnect.apple.com/v1/certificates?limit=50")
    cert_id = None
    for item in certs.get("data") or []:
        attrs = item.get("attributes") or {}
        content = attrs.get("certificateContent")
        if not content or attrs.get("certificateType") not in ("DISTRIBUTION", "IOS_DISTRIBUTION"):
            continue
        if fingerprint(base64.b64decode(content)) in wanted:
            cert_id = item["id"]
            break
    if not cert_id:
        raise SystemExit("The .p12 certificate is not an Apple Distribution certificate on this team.")
    found = api(tok, "GET", "https://api.appstoreconnect.apple.com/v1/bundleIds?filter[identifier]=" + urllib.parse.quote(bundle) + "&limit=20")
    rows = [row for row in (found.get("data") or []) if (row.get("attributes") or {}).get("identifier") == bundle]
    if not rows:
        raise SystemExit(f"No App ID is registered for {bundle}.")
    bundle_id = rows[0]["id"]
    created = api(tok, "POST", "https://api.appstoreconnect.apple.com/v1/profiles", {
        "data": {
            "type": "profiles",
            "attributes": {"name": f"CI {bundle.split('.')[-1]} {int(time.time())}", "profileType": "IOS_APP_STORE"},
            "relationships": {
                "bundleId": {"data": {"type": "bundleIds", "id": bundle_id}},
                "certificates": {"data": [{"type": "certificates", "id": cert_id}]},
            },
        }
    })
    content = ((created.get("data") or {}).get("attributes") or {}).get("profileContent")
    if not content:
        raise SystemExit("App Store Connect did not return a profile.")
    Path(os.environ["PROFILE_PATH"]).write_bytes(base64.b64decode(content))
    print("Wrote a new App Store profile for", bundle)

if __name__ == "__main__":
    main()
