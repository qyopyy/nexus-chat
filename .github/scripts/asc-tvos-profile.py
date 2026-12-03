#!/usr/bin/env python3
"""Register the Apple TV bundle if needed, then write a tvOS App Store profile."""
import base64
import importlib.util
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

here = Path(__file__).with_name("asc-profile.py")
spec = importlib.util.spec_from_file_location("asc_profile", here)
asc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(asc)

BUNDLE = "hu.qyopy.nexus.tv"


def api_ok(tok, method, url, payload=None):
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
        if e.code in (400, 404, 409, 422):
            print(f"App Store Connect {method} {e.code}: {body[:400]}")
            return None
        raise SystemExit(f"App Store Connect {method} failed: {e.code} {body[:400]}")


def main():
    leaf = Path(os.environ["LEAF_PEM"]).read_bytes()
    wanted = {asc.fingerprint(blob) for blob in asc.iter_certs(leaf)}
    tok = asc.token(os.environ["ASC_KEY_PATH"])
    certs = asc.api(tok, "GET", "https://api.appstoreconnect.apple.com/v1/certificates?limit=50")
    cert_id = None
    for item in certs.get("data") or []:
        attrs = item.get("attributes") or {}
        content = attrs.get("certificateContent")
        if not content or attrs.get("certificateType") not in ("DISTRIBUTION", "IOS_DISTRIBUTION"):
            continue
        if asc.fingerprint(base64.b64decode(content)) in wanted:
            cert_id = item["id"]
            break
    if not cert_id:
        raise SystemExit("The .p12 certificate is not an Apple Distribution certificate on this team.")

    quoted = urllib.parse.quote(BUNDLE)
    found = asc.api(tok, "GET", f"https://api.appstoreconnect.apple.com/v1/bundleIds?filter[identifier]={quoted}&limit=20")
    rows = [row for row in (found.get("data") or []) if (row.get("attributes") or {}).get("identifier") == BUNDLE and (row.get("attributes") or {}).get("platform") in (None, "TVOS", "UNIVERSAL")]
    tv_rows = [row for row in rows if (row.get("attributes") or {}).get("platform") == "TVOS"]
    bundle_id = (tv_rows or rows or [None])[0]
    if bundle_id is None:
        created_bundle = api_ok(tok, "POST", "https://api.appstoreconnect.apple.com/v1/bundleIds", {
            "data": {
                "type": "bundleIds",
                "attributes": {"identifier": BUNDLE, "name": "Nexus Apple TV", "platform": "TVOS"},
            }
        })
        bundle_id = (created_bundle or {}).get("data") or {}
        if not bundle_id.get("id"):
            found = asc.api(tok, "GET", f"https://api.appstoreconnect.apple.com/v1/bundleIds?filter[identifier]={quoted}&limit=20")
            bundle_id = next((row for row in (found.get("data") or []) if (row.get("attributes") or {}).get("platform") == "TVOS"), None)
        if not bundle_id or not bundle_id.get("id"):
            raise SystemExit(f"Could not register the Apple TV App ID {BUNDLE}.")
    resource = bundle_id["id"]

    apps = api_ok(tok, "GET", "https://api.appstoreconnect.apple.com/v1/apps?filter[bundleId]=" + quoted + "&limit=5") or {}
    if not (apps.get("data") or []):
        made = api_ok(tok, "POST", "https://api.appstoreconnect.apple.com/v1/apps", {
            "data": {
                "type": "apps",
                "attributes": {"name": "Nexus TV", "primaryLocale": "en-US", "sku": "nexus-appletv"},
                "relationships": {"bundleId": {"data": {"type": "bundleIds", "id": resource}}},
            }
        })
        if made is None:
            print("Nexus TV may already exist in App Store Connect. Continuing.")
        else:
            print("Created the Nexus TV app record.")

    created = asc.api(tok, "POST", "https://api.appstoreconnect.apple.com/v1/profiles", {
        "data": {
            "type": "profiles",
            "attributes": {"name": f"CI tv {int(time.time())}", "profileType": "TVOS_APP_STORE"},
            "relationships": {
                "bundleId": {"data": {"type": "bundleIds", "id": resource}},
                "certificates": {"data": [{"type": "certificates", "id": cert_id}]},
            },
        }
    })
    content = ((created.get("data") or {}).get("attributes") or {}).get("profileContent")
    if not content:
        raise SystemExit("App Store Connect did not return a tvOS profile.")
    Path(os.environ["PROFILE_PATH"]).write_bytes(base64.b64decode(content))
    print("Wrote a tvOS App Store profile for", BUNDLE)


if __name__ == "__main__":
    main()
