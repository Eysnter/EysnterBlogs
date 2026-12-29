"""Bounded self-uploaded avatars. Only decoded, static 256px raster data is stored."""
import base64, binascii, io, re, secrets, warnings
from PIL import Image, UnidentifiedImageError
from app.models.chat import ChatIdentity
from app.models.chat_profile_avatar import ChatProfileAvatar

# Below MySQL BLOB's 65535-byte limit, even in the no-migration preview schema.
MAX_BYTES = 60 * 1024
MAX_BASE64_LENGTH = ((MAX_BYTES + 2) // 3) * 4
REVISION = re.compile(r"[a-f0-9]{32}")
PREFIX = "/api/chat/profile/avatars/"


def public_profile_avatar(identity):
    if (identity and identity.source == "local" and identity.is_active
        and identity.role in ("guest", "member", "admin", "owner", "moderator")
        and isinstance(identity.avatar_url, str)):
        prefix = PREFIX + str(identity.id) + "/"
        tail = identity.avatar_url[len(prefix):]
        if identity.avatar_url.startswith(prefix) and REVISION.fullmatch(tail):
            return identity.avatar_url
    return None


def clean_avatar_image(value: str) -> bytes:
    from app.services.chat_service import ChatError
    def invalid():
        return ChatError("invalid_avatar_image", "请选择已裁剪的 256×256 静态图片（PNG、JPEG 或 WebP，最大 60 KB）", 422)
    if not isinstance(value, str) or not 1 <= len(value) <= MAX_BASE64_LENGTH or not value.isascii():
        raise invalid()
    try:
        raw = base64.b64decode(value, validate=True)
        if len(raw) > MAX_BYTES or base64.b64encode(raw).decode("ascii") != value:
            raise invalid()
        # Decode strictly with a header dimension check before touching pixel data.
        # Never trust the browser MIME type. Reject animations and non-raster formats.
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw)) as original:
                if original.format not in ("PNG", "JPEG", "WEBP") or original.size != (256, 256) or getattr(original, "n_frames", 1) != 1:
                    raise invalid()
                original.load()
                # Recreate from pixels to discard all source ICC/EXIF/XMP/other metadata.
                mode = "RGBA" if "A" in original.getbands() or "transparency" in original.info else "RGB"
                decoded = original.convert(mode)
                clean = Image.frombytes(mode, decoded.size, decoded.tobytes())
                for quality in (88, 75, 60, 42, 30):
                    out = io.BytesIO()
                    clean.save(out, format="WEBP", quality=quality, method=3)
                    if out.tell() <= MAX_BYTES:
                        return out.getvalue()
    except (ValueError, binascii.Error, OSError, UnidentifiedImageError,
            Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise invalid() from None
    raise invalid()


def new_revision():
    # A leading hexadecimal letter makes the route unambiguously a nonce, not
    # a numeric identity segment, while preserving 124 bits of entropy.
    return "a" + secrets.token_hex(16)[1:]


def save_avatar(db, identity, value):
    """Called by the authorized own-profile write; does not commit independently."""
    from app.services.chat_service import ChatError
    if identity.source != "local" or not identity.is_active or identity.role not in ("guest", "member", "admin", "owner", "moderator"):
        raise ChatError("invalid_avatar_owner", "此身份不可上传本地头像", 403)
    blob = clean_avatar_image(value)
    # Lock identity before replacing row so two simultaneous uploads cannot win
    # in a different order from the URL stored on the identity.
    locked = db.query(ChatIdentity).filter_by(id=identity.id).with_for_update().first()
    if not locked or not locked.is_active:
        raise ChatError("invalid_avatar_owner", "此身份不可上传本地头像", 403)
    row = db.query(ChatProfileAvatar).filter_by(identity_id=identity.id).with_for_update().first()
    if row is None:
        row = ChatProfileAvatar(identity_id=identity.id, revision=new_revision(), avatar_blob=blob)
        db.add(row)
    else:
        row.revision = new_revision()
        row.avatar_blob = blob
    locked.avatar_url = PREFIX + str(identity.id) + "/" + row.revision
    return locked.avatar_url


def remove_avatar(db, identity):
    """Delete inactive upload bytes when user explicitly chooses a different avatar."""
    if not public_profile_avatar(identity):
        return
    db.query(ChatProfileAvatar).filter_by(identity_id=identity.id).delete(synchronize_session=False)


def read_avatar(db, identity_id, revision):
    from app.services.chat_service import ChatError
    if not isinstance(revision, str) or not REVISION.fullmatch(revision):
        raise ChatError("avatar_not_found", "头像不存在", 404)
    identity = db.get(ChatIdentity, identity_id)
    if not identity or public_profile_avatar(identity) != PREFIX + str(identity_id) + "/" + revision:
        raise ChatError("avatar_not_found", "头像不存在", 404)
    row = db.query(ChatProfileAvatar).filter_by(identity_id=identity_id, revision=revision).first()
    if not row or not row.avatar_blob:
        raise ChatError("avatar_not_found", "头像不存在", 404)
    return row.avatar_blob