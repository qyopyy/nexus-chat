#!/usr/bin/env python3
"""
Fill App Store Connect + TestFlight for one app from mobile/store/listings.json, then (optionally) send it for review.

  ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_P8 (the .p8 text)         required
  ASC_REVIEW_PHONE, ASC_REVIEW_DEMO_USER, ASC_REVIEW_DEMO_PASS  optional (App Review contact + demo sign-in)
  ASC_BASE                                                      optional (tests point it at a mock server)

  python3 mobile/scripts/asc_publish.py --app snap [--submit-review] [--no-testflight]

Every step is independent: a step that Apple refuses is reported at the end instead of stopping the rest.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
from pathlib import Path

import jwt
import requests

BASE = os.environ.get("ASC_BASE", "https://api.appstoreconnect.apple.com/v1")
ROOT = Path(__file__).resolve().parents[1]
EMAIL = os.environ.get("ASC_REVIEW_EMAIL", "martinmgmt@tutamail.com")
FIRST, LAST = "Martin", "Csattos"
problems: list[str] = []


def token() -> str:
    now = int(time.time())
    return jwt.encode(
        {"iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 1000, "aud": "appstoreconnect-v1"},
        os.environ["ASC_KEY_P8"],
        algorithm="ES256",
        headers={"kid": os.environ["ASC_KEY_ID"], "typ": "JWT"},
    )


class Api:
    def __init__(self):
        self.s = requests.Session()

    def call(self, method: str, path: str, body=None, **params):
        self.s.headers["Authorization"] = f"Bearer {token()}"
        self.s.headers["Content-Type"] = "application/json"
        r = self.s.request(method, f"{BASE}{path}", params=params or None, data=json.dumps(body) if body is not None else None, timeout=60)
        if not r.ok:
            raise RuntimeError(f"{method} {path} -> {r.status_code} {r.text[:700]}")
        return r.json() if r.text else {}

    def get(self, path, **p):
        return self.call("GET", path, **p)

    def post(self, path, body):
        return self.call("POST", path, body)

    def patch(self, path, body):
        return self.call("PATCH", path, body)


def step(name: str):
    def deco(fn):
        def run(*a, **k):
            try:
                out = fn(*a, **k)
                print(f"OK    {name}")
                return out
            except Exception as e:  # noqa: BLE001
                msg = str(e)
                print(f"FAIL  {name}: {msg}")
                problems.append(f"{name}: {msg}")
                return None

        return run

    return deco


def data(x, i=0):
    d = x.get("data") or []
    return d[i] if len(d) > i else None


# ---------------------------------------------------------------------------- App Store page

def editable_version(api: Api, app_id: str) -> dict:
    vs = api.get(f"/apps/{app_id}/appStoreVersions", **{"filter[platform]": "IOS", "limit": 10}).get("data") or []
    ok = {"PREPARE_FOR_SUBMISSION", "DEVELOPER_REJECTED", "REJECTED", "METADATA_REJECTED", "INVALID_BINARY"}
    for v in vs:
        if (v["attributes"].get("appStoreState") or v["attributes"].get("appVersionState")) in ok:
            return v
    nxt = f"1.{len(vs) + 1}" if vs else "1.0"
    return api.post(
        "/appStoreVersions",
        {"data": {"type": "appStoreVersions", "attributes": {"platform": "IOS", "versionString": nxt},
                  "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}},
    )["data"]


def upsert_version_loc(api: Api, version_id: str, L: dict) -> str:
    attrs = {"description": L["description"], "keywords": L["keywords"], "promotionalText": L["promo"],
             "supportUrl": L["support_url"], "marketingUrl": L["marketing_url"], "whatsNew": L["whats_new"]}
    locs = api.get(f"/appStoreVersions/{version_id}/appStoreVersionLocalizations").get("data") or []
    en = next((x for x in locs if x["attributes"].get("locale") == "en-US"), None)
    if en:
        try:
            api.patch(f"/appStoreVersionLocalizations/{en['id']}", {"data": {"type": "appStoreVersionLocalizations", "id": en["id"], "attributes": attrs}})
        except RuntimeError:  # first version: whatsNew isn't editable
            attrs.pop("whatsNew")
            api.patch(f"/appStoreVersionLocalizations/{en['id']}", {"data": {"type": "appStoreVersionLocalizations", "id": en["id"], "attributes": attrs}})
        return en["id"]
    attrs["locale"] = "en-US"
    attrs.pop("whatsNew", None)
    return api.post("/appStoreVersionLocalizations", {"data": {"type": "appStoreVersionLocalizations", "attributes": attrs,
            "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": version_id}}}}})["data"]["id"]


def app_info(api: Api, app_id: str, L: dict):
    infos = api.get(f"/apps/{app_id}/appInfos").get("data") or []
    info = next((i for i in infos if "PREPARE" in str(i["attributes"].get("appStoreState") or "")), infos[0] if infos else None)
    if not info:
        raise RuntimeError("no appInfo")
    rel = {"primaryCategory": {"data": {"type": "appCategories", "id": L["primary_category"]}}}
    if L.get("secondary_category"):
        rel["secondaryCategory"] = {"data": {"type": "appCategories", "id": L["secondary_category"]}}
    api.patch(f"/appInfos/{info['id']}", {"data": {"type": "appInfos", "id": info["id"], "relationships": rel}})
    locs = api.get(f"/appInfos/{info['id']}/appInfoLocalizations").get("data") or []
    en = next((x for x in locs if x["attributes"].get("locale") == "en-US"), locs[0] if locs else None)
    attrs = {"subtitle": L["subtitle"], "privacyPolicyUrl": L["privacy_url"]}
    if en:
        api.patch(f"/appInfoLocalizations/{en['id']}", {"data": {"type": "appInfoLocalizations", "id": en["id"], "attributes": attrs}})
    else:
        attrs.update(locale="en-US", name=L["name"])
        api.post("/appInfoLocalizations", {"data": {"type": "appInfoLocalizations", "attributes": attrs,
                "relationships": {"appInfo": {"data": {"type": "appInfos", "id": info["id"]}}}}})


def review_details(api: Api, version_id: str, L: dict):
    phone, user, pw = os.environ.get("ASC_REVIEW_PHONE"), os.environ.get("ASC_REVIEW_DEMO_USER"), os.environ.get("ASC_REVIEW_DEMO_PASS")
    if not (phone and user and pw):
        raise RuntimeError("skipped: set ASC_REVIEW_PHONE, ASC_REVIEW_DEMO_USER, ASC_REVIEW_DEMO_PASS (App Review needs a phone number and a demo sign-in)")
    attrs = {"contactFirstName": FIRST, "contactLastName": LAST, "contactEmail": EMAIL, "contactPhone": phone,
             "demoAccountRequired": True, "demoAccountName": user, "demoAccountPassword": pw, "notes": L["review_notes"]}
    cur = api.get(f"/appStoreVersions/{version_id}/appStoreReviewDetail").get("data")
    if cur:
        api.patch(f"/appStoreReviewDetails/{cur['id']}", {"data": {"type": "appStoreReviewDetails", "id": cur["id"], "attributes": attrs}})
    else:
        api.post("/appStoreReviewDetails", {"data": {"type": "appStoreReviewDetails", "attributes": attrs,
                "relationships": {"appStoreVersion": {"data": {"type": "appStoreVersions", "id": version_id}}}}})


def screenshots(api: Api, loc_id: str, app: str):
    shots = ROOT / "store" / app
    groups = {"APP_IPHONE_67": sorted((shots / "iphone").glob("*.[pj][np]g")), "APP_IPAD_PRO_3GEN_129": sorted((shots / "ipad").glob("*.[pj][np]g"))}
    if not any(groups.values()):
        raise RuntimeError(f"skipped: no screenshots in mobile/store/{app}/iphone (and /ipad). Apple requires them before App Review.")
    for display, files in groups.items():
        if not files:
            continue
        sets = api.get(f"/appStoreVersionLocalizations/{loc_id}/appScreenshotSets", **{"filter[screenshotDisplayType]": display}).get("data") or []
        sid = sets[0]["id"] if sets else api.post("/appScreenshotSets", {"data": {"type": "appScreenshotSets", "attributes": {"screenshotDisplayType": display},
                "relationships": {"appStoreVersionLocalization": {"data": {"type": "appStoreVersionLocalizations", "id": loc_id}}}}})["data"]["id"]
        for old in api.get(f"/appScreenshotSets/{sid}/appScreenshots").get("data") or []:
            api.call("DELETE", f"/appScreenshots/{old['id']}")
        for f in files[:10]:
            raw = f.read_bytes()
            c = api.post("/appScreenshots", {"data": {"type": "appScreenshots", "attributes": {"fileName": f.name, "fileSize": len(raw)},
                    "relationships": {"appScreenshotSet": {"data": {"type": "appScreenshotSets", "id": sid}}}}})["data"]
            off = 0
            for op in c["attributes"].get("uploadOperations") or []:
                n = int(op["length"])
                hdr = {h["name"]: h["value"] for h in op.get("requestHeaders") or []}
                r = requests.request(op.get("method", "PUT"), op["url"], data=raw[off:off + n], headers=hdr, timeout=120)
                if not r.ok:
                    raise RuntimeError(f"screenshot upload {r.status_code}")
                off += n
            api.patch(f"/appScreenshots/{c['id']}", {"data": {"type": "appScreenshots", "id": c["id"], "attributes": {"uploaded": True, "sourceFileChecksum": hashlib.md5(raw).hexdigest()}}})


# ---------------------------------------------------------------------------- TestFlight

def latest_build(api: Api, app_id: str, wait: int) -> dict:
    deadline = time.time() + wait
    while True:
        bs = api.get("/builds", **{"filter[app]": app_id, "sort": "-uploadedDate", "limit": 5}).get("data") or []
        if bs and bs[0]["attributes"].get("processingState") == "VALID":
            return bs[0]
        if time.time() > deadline:
            raise RuntimeError("no processed build yet (upload one with the signed workflow, wait for Apple to finish processing, run this again)")
        print("      waiting for Apple to finish processing the build…")
        time.sleep(30)


def testflight(api: Api, app_id: str, build: dict, L: dict):
    # tester-facing info
    locs = api.get(f"/apps/{app_id}/betaAppLocalizations").get("data") or []
    en = next((x for x in locs if x["attributes"].get("locale") == "en-US"), None)
    attrs = {"description": L["beta_description"], "feedbackEmail": EMAIL, "marketingUrl": L["marketing_url"], "privacyPolicyUrl": L["privacy_url"]}
    if en:
        api.patch(f"/betaAppLocalizations/{en['id']}", {"data": {"type": "betaAppLocalizations", "id": en["id"], "attributes": attrs}})
    else:
        attrs["locale"] = "en-US"
        api.post("/betaAppLocalizations", {"data": {"type": "betaAppLocalizations", "attributes": attrs, "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})
    # what to test for this build
    bl = api.get(f"/builds/{build['id']}/betaBuildLocalizations").get("data") or []
    b_en = next((x for x in bl if x["attributes"].get("locale") == "en-US"), None)
    if b_en:
        api.patch(f"/betaBuildLocalizations/{b_en['id']}", {"data": {"type": "betaBuildLocalizations", "id": b_en["id"], "attributes": {"whatsNew": L["beta_whats_new"]}}})
    else:
        api.post("/betaBuildLocalizations", {"data": {"type": "betaBuildLocalizations", "attributes": {"locale": "en-US", "whatsNew": L["beta_whats_new"]},
                "relationships": {"build": {"data": {"type": "builds", "id": build["id"]}}}}})
    api.patch(f"/builds/{build['id']}", {"data": {"type": "builds", "id": build["id"], "attributes": {"usesNonExemptEncryption": False}}})


def beta_review_contact(api: Api, app_id: str, L: dict):
    phone, user, pw = os.environ.get("ASC_REVIEW_PHONE"), os.environ.get("ASC_REVIEW_DEMO_USER"), os.environ.get("ASC_REVIEW_DEMO_PASS")
    if not (phone and user and pw):
        raise RuntimeError("skipped: set ASC_REVIEW_PHONE, ASC_REVIEW_DEMO_USER, ASC_REVIEW_DEMO_PASS")
    d = api.get(f"/apps/{app_id}/betaAppReviewDetail")["data"]
    api.patch(f"/betaAppReviewDetails/{d['id']}", {"data": {"type": "betaAppReviewDetails", "id": d["id"], "attributes": {
        "contactFirstName": FIRST, "contactLastName": LAST, "contactEmail": EMAIL, "contactPhone": phone,
        "demoAccountRequired": True, "demoAccountName": user, "demoAccountPassword": pw, "notes": L["review_notes"]}}})


def public_group(api: Api, app_id: str, build: dict) -> str:
    groups = api.get(f"/apps/{app_id}/betaGroups").get("data") or []
    g = next((x for x in groups if not x["attributes"].get("isInternalGroup") and x["attributes"].get("name") == "Public testers"), None)
    if not g:
        g = api.post("/betaGroups", {"data": {"type": "betaGroups", "attributes": {"name": "Public testers", "publicLinkEnabled": True, "publicLinkLimitEnabled": True, "publicLinkLimit": 100},
                "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})["data"]
    api.post(f"/betaGroups/{g['id']}/relationships/builds", {"data": [{"type": "builds", "id": build["id"]}]})
    g = api.get(f"/betaGroups/{g['id']}")["data"]
    return g["attributes"].get("publicLink") or "(link appears once Apple approves the first build)"


def submit_beta(api: Api, build: dict):
    api.post("/betaAppReviewSubmissions", {"data": {"type": "betaAppReviewSubmissions", "relationships": {"build": {"data": {"type": "builds", "id": build["id"]}}}}})


def submit_review(api: Api, app_id: str, version_id: str, build: dict):
    api.patch(f"/appStoreVersions/{version_id}/relationships/build", {"data": {"type": "builds", "id": build["id"]}})
    sub = api.post("/reviewSubmissions", {"data": {"type": "reviewSubmissions", "attributes": {"platform": "IOS"}, "relationships": {"app": {"data": {"type": "apps", "id": app_id}}}}})["data"]
    api.post("/reviewSubmissionItems", {"data": {"type": "reviewSubmissionItems", "relationships": {
        "reviewSubmission": {"data": {"type": "reviewSubmissions", "id": sub["id"]}}, "appStoreVersion": {"data": {"type": "appStoreVersions", "id": version_id}}}}})
    api.patch(f"/reviewSubmissions/{sub['id']}", {"data": {"type": "reviewSubmissions", "id": sub["id"], "attributes": {"submitted": True}}})


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--app", required=True, choices=["snap", "nexus"])
    ap.add_argument("--submit-review", action="store_true", help="send the App Store version to App Review")
    ap.add_argument("--no-testflight", action="store_true")
    ap.add_argument("--wait", type=int, default=0, help="seconds to wait for a build to finish processing")
    a = ap.parse_args()
    L = json.loads((ROOT / "store" / "listings.json").read_text())[a.app]
    app_id = L["app_id"]
    api = Api()
    print(f"App {L['name']} ({app_id})")

    shots_ok = False
    version = step("App Store version")(editable_version)(api, app_id)
    if version:
        print(f"      version {version['attributes'].get('versionString')} · {version['attributes'].get('appStoreState') or version['attributes'].get('appVersionState')}")
        loc = step("App Store description / keywords / promo")(upsert_version_loc)(api, version["id"], L)
        step("Copyright")(lambda: api.patch(f"/appStoreVersions/{version['id']}", {"data": {"type": "appStoreVersions", "id": version["id"], "attributes": {"copyright": L["copyright"]}}}))()
        shots_ok = bool(loc) and step("Screenshots")(screenshots)(api, loc, a.app) is not False and not any(x.startswith("Screenshots") for x in problems)
        step("App Review contact + demo account")(review_details)(api, version["id"], L)
    step("Subtitle, privacy URL, categories")(app_info)(api, app_id, L)

    build = None
    if not a.no_testflight or a.submit_review:
        build = step("Latest processed build")(latest_build)(api, app_id, a.wait)
    if build and not a.no_testflight:
        step("TestFlight info + what to test")(testflight)(api, app_id, build, L)
        step("TestFlight review contact")(beta_review_contact)(api, app_id, L)
        link = step("TestFlight public group + link")(public_group)(api, app_id, build)
        step("Send build to TestFlight review")(submit_beta)(api, build)
        if link:
            print(f"      TestFlight public link: {link}")
    if a.submit_review and build and version:
        if shots_ok and not any(x.startswith("App Review contact") for x in problems):
            step("Attach build + send to App Review")(submit_review)(api, app_id, version["id"], build)
        else:
            problems.append("Send to App Review: not sent yet — it needs screenshots and the review contact/demo account first (see above). Run again once they're in.")

    print("\nDONE" if not problems else f"\nDONE with {len(problems)} item(s) to finish by hand:")
    for p in problems:
        print(" -", p[:300])
    return 0


if __name__ == "__main__":
    sys.exit(main())
