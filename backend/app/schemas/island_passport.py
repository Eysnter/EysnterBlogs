"""Keep deterministic animals and validated public links independent of credentials."""
from typing import Literal
from pydantic import BaseModel,ConfigDict,Field,StrictInt,field_validator
from app.services.chat_profile import normalize_website_url
import re

Animal=Literal["rabbit","cat","dog","hamster","hedgehog","bear","fox","raccoon","otter","penguin","frog","sparrow"]
class PassportEdit(BaseModel):
    model_config=ConfigDict(extra="forbid")
    nickname:str|None=Field(None,max_length=40)
    website_name:str|None=Field(None,max_length=80)
    website_url:str|None=Field(None,max_length=512)
    status:str|None=Field(None,max_length=20)
    bio:str|None=Field(None,max_length=160)
    avatar_animal:Animal|None=None

    @field_validator("website_url")
    @classmethod
    def website(cls,value):
        return normalize_website_url(value)

class PassportComment(BaseModel):
    model_config=ConfigDict(extra="forbid")
    path:str=Field(max_length=255)
    comment:str=Field(min_length=1,max_length=1000)
    pid:StrictInt|None=Field(None,gt=0,lt=2147483648)
    rid:StrictInt|None=Field(None,gt=0,lt=2147483648)
    turnstile:str|None=Field(None,max_length=2048)
    recaptchaV3:str|None=Field(None,max_length=2048)

    @field_validator("path")
    @classmethod
    def allowed_path(cls,value):
        if value not in ("/guestbook/","/friends/") and not re.fullmatch(r"/posts/[a-zA-Z0-9_-]{1,120}/",value):
            raise ValueError("invalid comment page")
        return value
    @field_validator("comment")
    @classmethod
    def nonempty(cls,value):
        if not value.strip() or "\x00" in value:raise ValueError("invalid comment")
        return value.strip()
