"""Only canonical public image URLs from known avatar CDNs; no server fetching."""
import re

_PATTERNS = (
    r"https://(?:thirdqq|q)\.qlogo\.cn/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{1,128}/(?:0|30|40|50|100|140|160|640)",
    r"https://avatars\.githubusercontent\.com/u/[1-9][0-9]{0,15}(?:\?v=4)?",
    r"https://lh3\.googleusercontent\.com/(?:a|a-)/[A-Za-z0-9_-]{1,240}(?:=s[0-9]{1,4}(?:-c)?)?",
    r"https://(?:thirdqq|q)\.qlogo\.cn/qqapp/[0-9]{1,20}/(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{8,128}/(?:40|100|140)",
    r"https://qzapp\.qlogo\.cn/qzapp/[0-9]{1,20}/(?=[A-Fa-f0-9]{0,31}[A-Fa-f])[A-Fa-f0-9]{32}/(?:30|50|100)",
)

def _canonical_qq_g(value):
    match = re.fullmatch(r"https://(thirdqq|q)\.qlogo\.cn/g\?([A-Za-z0-9_&=-]+)", value)
    if not match:
        return None
    fields = {}
    for pair in match.group(2).split("&"):
        part = re.fullmatch(r"(b|k|s|t)=([A-Za-z0-9_-]+)", pair)
        if not part or part.group(1) in fields:
            return None
        fields[part.group(1)] = part.group(2)
    mode, key, size, timestamp = (fields.get(k) for k in ("b", "k", "s", "t"))
    if mode != "oidb" and not (mode == "sdk" and match.group(1) == "thirdqq"):
        return None
    minimum = 16 if mode == "sdk" else 8
    if not key or not re.fullmatch(r"(?=[A-Za-z0-9_-]{0,127}[A-Za-z])[A-Za-z0-9_-]{%d,128}" % minimum, key):
        return None
    sizes = ("40", "100", "140", "640") if mode == "sdk" else ("40", "100", "140")
    if size not in sizes or (timestamp is not None and not re.fullmatch(r"[0-9]{1,13}", timestamp)):
        return None
    return "https://" + match.group(1) + ".qlogo.cn/g?b=" + mode + "&k=" + key + "&s=" + size + ("" if timestamp is None else "&t=" + timestamp)



def provider_avatar(value):
    if not isinstance(value,str) or len(value)>300:
        return None
    return value if any(re.fullmatch(pattern,value) for pattern in _PATTERNS) else _canonical_qq_g(value)
