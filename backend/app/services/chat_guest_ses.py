"""Tencent Cloud SES SendEmail using TC3-HMAC-SHA256. Single-recipient OTP only.

References: https://cloud.tencent.com/document/api/1288/51034
            https://cloud.tencent.com/document/api/1288/51057
"""
import hashlib,hmac,json,re,time
from datetime import datetime,timezone
import httpx

HOST="ses.tencentcloudapi.com"
URL="https://"+HOST+"/"
VERSION="2020-10-02"
SERVICE="ses"
ACTION="SendEmail"
CONTENT_TYPE="application/json; charset=utf-8"
SIGNING_HEADERS="content-type;host;x-tc-action"

def _hmac(key,value):return hmac.new(key,value.encode("utf8"),hashlib.sha256).digest()

def signed_headers(config,body,timestamp):
    date=datetime.fromtimestamp(timestamp,timezone.utc).strftime("%Y-%m-%d")
    canonical_headers="content-type:"+CONTENT_TYPE+"\nhost:"+HOST+"\nx-tc-action:"+ACTION.lower()+"\n"
    canonical="\n".join(("POST","/","",canonical_headers,SIGNING_HEADERS,hashlib.sha256(body).hexdigest()))
    scope=date+"/"+SERVICE+"/tc3_request"
    to_sign="\n".join(("TC3-HMAC-SHA256",str(timestamp),scope,hashlib.sha256(canonical.encode("utf8")).hexdigest()))
    secret_date=_hmac(("TC3"+config["secret_key"]).encode("utf8"),date)
    secret_service=_hmac(secret_date,SERVICE)
    secret_signing=_hmac(secret_service,"tc3_request")
    signature=_hmac(secret_signing,to_sign).hex()
    headers={"Authorization":"TC3-HMAC-SHA256 Credential="+config["secret_id"]+"/"+scope+", SignedHeaders="+SIGNING_HEADERS+", Signature="+signature,
      "Content-Type":CONTENT_TYPE,"Host":HOST,"X-TC-Action":ACTION,"X-TC-Version":VERSION,"X-TC-Region":config["region"],"X-TC-Timestamp":str(timestamp),"Accept":"application/json","Accept-Encoding":"identity"}
    if config.get("token"):headers["X-TC-Token"]=config["token"]
    return headers

def send(config,email,code):
    if not re.fullmatch(r"[0-9]{6}",code):raise ValueError("invalid verification code")
    payload={"FromEmailAddress":config["from"],"Destination":[email],"Subject":"岛屿聊天室邮箱验证码","Template":{"TemplateID":config["template_id"],"TemplateData":json.dumps({"code":code},separators=(",",":"))},"TriggerType":1}
    body=json.dumps(payload,separators=(",",":"),ensure_ascii=False).encode("utf8")
    headers=signed_headers(config,body,int(time.time()))
    # No redirects, no ambient proxy or retries. Only fixed Tencent endpoint.
    # Any uncertain outcome is left counted in the caller's committed budget.
    try:
        with httpx.Client(timeout=httpx.Timeout(8.0,connect=3.0),follow_redirects=False,trust_env=False) as client:
            with client.stream("POST",URL,headers=headers,content=body) as response:
                if response.status_code!=200 or response.headers.get("content-type","").split(";",1)[0].lower()!="application/json" or response.headers.get("content-encoding","identity").lower()!="identity":
                    raise RuntimeError("SES response rejected")
                raw=bytearray()
                for chunk in response.iter_bytes():
                    raw.extend(chunk)
                    if len(raw)>65536:raise RuntimeError("SES response too large")
        parsed=json.loads(raw)
        envelope=parsed.get("Response") if isinstance(parsed,dict) else None
        if not isinstance(envelope,dict) or "Error" in envelope or not all(isinstance(envelope.get(k),str) and 0<len(envelope[k])<=256 for k in ("MessageId","RequestId")):
            raise RuntimeError("SES response rejected")
    except (httpx.HTTPError,ValueError,UnicodeError,RuntimeError):
        # Never propagate provider diagnostics (may contain recipient or body).
        raise RuntimeError("SES delivery unconfirmed") from None
