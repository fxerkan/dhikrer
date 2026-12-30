#!/usr/bin/env python3
"""Upload a release APK to HUAWEI AppGallery (Dhikrer, App ID 120395043), write the
"What's new" from store/release-notes.json and submit the version for review.

Auth: AppGallery Connect *Service Account* key JSON (developer-level, App administrator)
in env HUAWEI_AGC_SERVICE_ACCOUNT_JSON. The signed PS256 JWT itself is the bearer token
(kid=key_id, iss=sub_account, aud=token_uri); it is NOT exchanged at the token endpoint.

Usage: agc_publish.py <apk> [--no-submit]
       agc_publish.py --status [--require-editable]   (read only: versions + review state)
"""
import base64, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

APP = os.environ.get("AGC_APP_ID", "120395043")
B = "https://connect-api.cloud.huawei.com/api"
LANGS = {"tr-TR": "tr", "en-US": "en-US", "ar": "ar"}  # AGC lang -> release-notes.json key
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def jwt(k):
    now = int(time.time())
    si = b64(json.dumps({"kid": k["key_id"], "typ": "JWT", "alg": "PS256"}).encode()) + "." + \
        b64(json.dumps({"iss": k["sub_account"], "aud": k["token_uri"], "iat": now, "exp": now + 3600}).encode())
    pk = serialization.load_pem_private_key(k["private_key"].encode(), password=None)
    return si + "." + b64(pk.sign(si.encode(), padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=32), hashes.SHA256()))


TOKEN = None


def call(method, path, body=None, **q):
    u = B + path + "?" + urllib.parse.urlencode(dict(appId=APP, **q))
    r = urllib.request.Request(u, data=json.dumps(body).encode() if body is not None else None, method=method,
                               headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
    try:
        d = json.load(urllib.request.urlopen(r, timeout=120))
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} -> {e.code} {e.read().decode()[:400]}")
    if d.get("ret", {}).get("code") not in (0, None):
        sys.exit(f"{method} {path} -> {d['ret']}")
    return d


STATES = {0: "released", 1: "release rejected", 2: "removed", 3: "releasing", 4: "in review", 5: "updating",
          6: "removal requested", 7: "draft", 8: "update rejected", 9: "removal rejected",
          10: "removed by developer", 11: "release canceled"}
LOCKED = (3, 4, 5)  # AppGallery refuses edits (error 204144647) in these states


def status():
    d = call("GET", "/publish/v2/app-info")
    i = d.get("appInfo", {})
    st = i.get("releaseState")
    print(f"AppGallery state: {st} ({STATES.get(st, 'unknown')})")
    print(f"  latest version: {i.get('versionNumber')} ({i.get('versionCode')}), "
          f"live: {i.get('onShelfVersionNumber')} ({i.get('onShelfVersionCode')}), updated: {i.get('updateTime')}")
    # CI logs of this public repo are public: say that a reviewer note exists, not what it says.
    if (d.get("auditInfo") or {}).get("auditOpinion"):
        print("  a review note is waiting in AppGallery Connect")
    return st


def main():
    global TOKEN
    apk = sys.argv[1]
    TOKEN = jwt(json.loads(os.environ["HUAWEI_AGC_SERVICE_ACCOUNT_JSON"]))
    if apk == "--status":
        if status() in LOCKED and "--require-editable" in sys.argv:
            sys.exit("AppGallery still holds the previous version, run again when its review ends")
        return
    name, n = os.path.basename(apk), os.path.getsize(apk)
    ui = call("GET", "/publish/v2/upload-url/for-obs", fileName=name, contentLength=n)["urlInfo"]
    with open(apk, "rb") as f:
        urllib.request.urlopen(urllib.request.Request(ui["url"], data=f.read(), method=ui.get("method", "PUT"),
                                                      headers=ui["headers"]), timeout=900)
    call("PUT", "/publish/v2/app-file-info", {"fileType": 5, "files": [{"fileName": name, "fileDestUrl": ui["objectId"]}]})
    print("APK uploaded:", name)

    rn = json.load(open("store/release-notes.json"))
    ver = re.search(r'versionName\s*=\s*"([^"]+)"', open("android/app/build.gradle.kts").read()).group(1)
    if rn.get("version") != ver:  # stale notes are never shipped (same rule as Play / App Store)
        print(f"WARNING: release-notes.json version {rn.get('version')!r} != {ver!r}, What's new skipped")
    else:
        for lang, key in LANGS.items():
            if rn.get("notes", {}).get(key):
                call("PUT", "/publish/v2/app-language-info", {"lang": lang, "newFeatures": rn["notes"][key][:500]})
        print("What's new set for", ver)

    if "--no-submit" in sys.argv:
        return
    # AGC compiles the uploaded package for a while before it can be submitted.
    for _ in range(20):
        r = urllib.request.Request(B + "/publish/v2/app-submit?" + urllib.parse.urlencode({"appId": APP}), method="POST",
                                   headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json"})
        ret = json.load(urllib.request.urlopen(r, timeout=120)).get("ret", {})
        if ret.get("code") == 0:
            print("Submitted for AppGallery review"); return
        print("submit not ready yet:", ret.get("msg")); time.sleep(60)
    sys.exit("AppGallery submit failed")


if __name__ == "__main__":
    main()
