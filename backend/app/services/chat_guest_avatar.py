"""Explicit verified-email avatar lookup. Fixed public endpoint, image-only cache."""
import hashlib,io,ipaddress,socket,threading
from concurrent.futures import ThreadPoolExecutor
import httpx
from PIL import Image
_HOST="secure.gravatar.com"
_LIMIT=threading.BoundedSemaphore(2)
_DNS_LIMIT=threading.BoundedSemaphore(2)
_DNS_POOL=ThreadPoolExecutor(max_workers=2,thread_name_prefix="chat-avatar-dns")

def _addresses():
    result=list(dict.fromkeys(info[4][0] for info in socket.getaddrinfo(_HOST,443,type=socket.SOCK_STREAM)))
    if not result or any(not ipaddress.ip_address(address).is_global or ipaddress.ip_address(address).is_multicast or ipaddress.ip_address(address).is_unspecified for address in result):return []
    return result[:2]

def fetch(email):
    if not _LIMIT.acquire(blocking=False):return None
    try:
        digest=hashlib.sha256(email.strip().lower().encode("utf8")).hexdigest()
        url=httpx.URL("https://"+_HOST+"/avatar/"+digest+"?d=404&s=128")
        if not _DNS_LIMIT.acquire(blocking=False):return None
        future=_DNS_POOL.submit(_addresses)
        future.add_done_callback(lambda _:_DNS_LIMIT.release())
        addresses=future.result(timeout=1.5)
        with httpx.Client(timeout=httpx.Timeout(4.0,connect=2.0),follow_redirects=False,trust_env=False) as client:
            for address in addresses:
                with client.stream("GET",url.copy_with(host=address),headers={"Host":_HOST,"Accept":"image/jpeg,image/png,image/webp","Accept-Encoding":"identity","Connection":"close"},extensions={"sni_hostname":_HOST}) as response:
                    if response.status_code!=200 or response.headers.get("Content-Type","").split(";",1)[0].lower() not in {"image/jpeg","image/png","image/webp"} or response.headers.get("Content-Encoding","identity").lower()!="identity":return None
                    raw=bytearray()
                    for data in response.iter_raw():
                        raw.extend(data)
                        if len(raw)>256*1024:return None
                    with Image.open(io.BytesIO(raw)) as im:
                        if im.format not in {"JPEG","PNG","WEBP"} or im.width*im.height>1024*1024:return None
                        im.load();im=im.convert("RGB");im.thumbnail((128,128))
                        out=io.BytesIO();im.save(out,format="WEBP",quality=85)
                        return out.getvalue() if out.tell()<=64*1024 else None
    except Exception:return None
    finally:_LIMIT.release()
    return None

