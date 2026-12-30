#!/usr/bin/env python3
"""Google Play store listing from this repo: store/android/listings/<play-locale>.json + images.

  play_listing.py pull                 read only: live texts, images, countries, default language
  play_listing.py push [--commit]      sends every locale in store/android/listings; without
                                       --commit the edit is only validated and then thrown away

Service account JSON in env PLAY_SERVICE_ACCOUNT_JSON (same secret as the release workflow).
A locale file: {"title" (<=30), "shortDescription" (<=80), "fullDescription" (<=4000), "video",
"images": {"phoneScreenshots": [paths], "featureGraphic": [path], ...}}; "images" may be left out.
"""
import base64, glob, hashlib, json, os, sys, time, urllib.error, urllib.parse, urllib.request
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

PKG = "com.fxerkan.dhikrer"
API = f"https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{PKG}/edits"
UP = API.replace("/androidpublisher/v3", "/upload/androidpublisher/v3")
DIR = os.path.join(os.path.dirname(__file__), "../store/android/listings")
LIMIT = {"title": 30, "shortDescription": 80, "fullDescription": 4000}


def token():
    sa = json.loads(os.environ["PLAY_SERVICE_ACCOUNT_JSON"])
    b = lambda d: base64.urlsafe_b64encode(d).rstrip(b"=")
    now = int(time.time())
    msg = b(b'{"alg":"RS256","typ":"JWT"}') + b"." + b(json.dumps({
        "iss": sa["client_email"], "scope": "https://www.googleapis.com/auth/androidpublisher",
        "aud": sa["token_uri"], "iat": now, "exp": now + 3000}).encode())
    key = serialization.load_pem_private_key(sa["private_key"].encode(), None)
    jwt = msg + b"." + b(key.sign(msg, padding.PKCS1v15(), hashes.SHA256()))
    d = urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer", "assertion": jwt.decode()}).encode()
    return json.load(urllib.request.urlopen(sa["token_uri"], d))["access_token"]


def call(method, url, body=None, ctype="application/json"):
    data = body if isinstance(body, bytes) or body is None else json.dumps(body).encode()
    r = urllib.request.Request(url, data=data, method=method, headers={"Authorization": "Bearer " + TOKEN, "Content-Type": ctype})
    try:
        t = urllib.request.urlopen(r).read()
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {url.split('/edits')[-1]}: {e.code} {e.read().decode()[:800]}")
    return json.loads(t) if t else {}


def load():
    out = {}
    for p in sorted(glob.glob(DIR + "/*.json")):
        d = json.load(open(p, encoding="utf8"))
        for k, n in LIMIT.items():
            if not 0 < len(d[k]) <= n:
                sys.exit(f"{os.path.basename(p)}: {k} has {len(d[k])} characters, allowed 1-{n}")
        out[os.path.basename(p)[:-5]] = d
    return out


def main():
    global TOKEN
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "check":
        print("ok:", ", ".join(load())); return
    TOKEN = token()
    e = f"{API}/{call('POST', API, {})['id']}"
    try:
        if cmd == "pull":
            print(json.dumps(call("GET", e + "/details"), indent=1))
            for l in call("GET", e + "/listings").get("listings", []):
                n = {t: len(call("GET", f"{e}/listings/{l['language']}/{t}").get("images", []))
                     for t in ("phoneScreenshots", "featureGraphic", "sevenInchScreenshots", "tenInchScreenshots", "wearScreenshots", "icon")}
                print(json.dumps({**l, "images": n}, ensure_ascii=False, indent=1))
            ca = call("GET", e + "/countryAvailability/production")
            print("countries:", len(ca.get("countries", [])), "rest of world:", ca.get("restOfWorld"), " ".join(c["countryCode"] for c in ca.get("countries", [])))
        elif cmd == "push":
            for lang, d in load().items():
                call("PUT", f"{e}/listings/{lang}", {"language": lang, "video": d.get("video", ""), **{k: d[k] for k in LIMIT}})
                for typ, paths in (d.get("images") or {}).items():
                    have = [i["sha256"] for i in call("GET", f"{e}/listings/{lang}/{typ}").get("images", [])]
                    files = [open(os.path.join(DIR, "../../..", p), "rb").read() for p in paths]
                    if have == [hashlib.sha256(f).hexdigest() for f in files]:
                        continue
                    call("DELETE", f"{e}/listings/{lang}/{typ}")
                    for p, f in zip(paths, files):
                        call("POST", f"{UP}/{e.split('/')[-1]}/listings/{lang}/{typ}?uploadType=media", f, "image/png" if p.endswith("png") else "image/jpeg")
                print("set", lang)
            # languages without their own text or images see the default one, so it is English
            call("PATCH", e + "/details", {"defaultLanguage": "en-US", "contactWebsite": "https://dhikrer.fxerkan.com/"})
            call("POST", e + ":validate")
            print("Google validated the edit.")
            if "--commit" in sys.argv:
                call("POST", e + ":commit"); e = None
                print("Sent to Google.")
        else:
            sys.exit(__doc__)
    finally:
        if e:
            call("DELETE", e)


if __name__ == "__main__":
    main()
