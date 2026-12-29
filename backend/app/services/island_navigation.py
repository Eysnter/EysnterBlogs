"""Validate optional Island navigation appearance fields independently of other settings."""
from urllib.parse import urlsplit
import re
from fastapi import HTTPException

SCOPES={"default","home","post","friends","circle","music","skills","anime","dashboard","archive"}
TOOLS={"passport","search","theme","appearance","language","messages","music","drawer"}
ICONS=set("home archive friends circle chat moments anime music compass albums more timeline projects guestbook dashboard skills about github rss search sun moon palette menu pin tag tags folder clock calendar book feather sailboat starfish sunflower coffee leaf fish flower tree sparkle star heart link bookmark notebook globe headphones code trophy wallet flag".split())
ENUMS={
 "style":{"island","glass","minimal","capsule"},"layout":{"center","left","right","compact"},"active":{"pill","line","text"},
 "behavior":{"inherit","flow","sticky","floating","hide"},"trigger":{"click","hover"},"drawerSide":{"left","right"},"mobileLayout":{"grid","list"}
}
NUMBERS={"maxWidth":(640,2400),"height":(44,112),"padding":(4,36),"gap":(0,30),"textSize":(11,20),"iconSize":(12,28),"radius":(0,60),"border":(0,4),"opacity":(0,100),"blur":(0,30)}
COLORS={"lightBackground","darkBackground","lightText","darkText","accent"}
BOOLEANS={"shadow","showLogo","showName","showIcons","heroTransparent","topBlur"}

def fail(message):
    raise HTTPException(422,detail="导航栏设置：" + message)

def is_text(value,max_len):
    return isinstance(value,str) and len(value)<=max_len and not re.search(r"[\x00-\x1f\x7f]",value)

def safe_url(value):
    if not is_text(value,500) or not value or re.search(r"[\\\x00-\x20\x7f]",value):return False
    if value.startswith("/") and not value.startswith("//") and not re.search(r"%(?:0[0-9a-f]|1[0-9a-f]|7f|5c|2f)",value,re.I):return True
    try:
        v=urlsplit(value)
        return v.scheme in ("http","https") and bool(v.hostname) and v.username is None and v.password is None
    except ValueError:return False

def enum(v,allowed):
    return isinstance(v,str) and v in allowed

def color(v):
    return isinstance(v,str) and bool(re.fullmatch(r"#[0-9a-fA-F]{6}",v))

def menu(rows,child=False,shortcuts=False,seen=None):
    if seen is None:seen=set()
    if rows is None and not child and not shortcuts:return
    if not isinstance(rows,list) or len(rows)>(6 if shortcuts else 16 if child else 18):fail("菜单数量超出限制")
    for row in rows:
        if not isinstance(row,dict) or not is_text(row.get("name"),40) or not row["name"].strip():fail("菜单名称无效")
        if "id" in row:
            if not isinstance(row["id"],str) or not re.fullmatch(r"nav-[a-zA-Z0-9_-]{1,64}",row["id"]) or row["id"] in seen:fail("菜单标识重复或无效")
            seen.add(row["id"])
        if "newTab" in row and type(row["newTab"]) is not bool:fail("打开方式无效")
        if "icon" in row and not enum(row["icon"],ICONS):fail("图标无效")
        if "badge" in row and not is_text(row["badge"],12):fail("徽标无效")
        if "badgeColor" in row and not color(row["badgeColor"]):fail("徽标颜色无效")
        if "visibility" in row and not enum(row["visibility"],{"all","member","admin","guest","hidden"}):fail("身份范围无效")
        if "device" in row and not enum(row["device"],{"all","desktop","mobile"}):fail("设备范围无效")
        if "separator" in row and type(row["separator"]) is not bool:fail("分隔线无效")
        if row.get("separator") is True:
            if shortcuts or "url" in row or "children" in row:fail("分隔线不可链接或用作快捷入口")
            continue
        if "children" in row:
            if child or shortcuts or "url" in row:fail("仅允许一层下拉分组")
            menu(row["children"],True,seen=seen)
            if not any(isinstance(c,dict) and c.get("separator") is not True for c in row["children"]):fail("分组至少需要一个链接")
            continue
        if not safe_url(row.get("url")):fail("链接地址无效")
        if "external" in row and type(row["external"]) is not bool:fail("打开方式无效")
        if "pageKey" in row and (not isinstance(row["pageKey"],str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,40}",row["pageKey"])):fail("页面标识无效")

def options(value):
    if not isinstance(value,dict):fail("外观必须为对象")
    for key,allowed in ENUMS.items():
        if key in value and not enum(value[key],allowed):fail(key+" 无效")
    for key,(low,high) in NUMBERS.items():
        if key in value and (type(value[key]) is not int or not low<=value[key]<=high):fail(key+" 超出范围")
    for key in BOOLEANS:
        if key in value and type(value[key]) is not bool:fail(key+" 无效")
    for key in COLORS:
        if key in value and not color(value[key]):fail(key+" 色值无效")
    if "tagline" in value and not is_text(value["tagline"],60):fail("标语过长或无效")
    for key,allowed,full in (("tools",TOOLS,False),("regionOrder",{"brand","menu","tools"},True)):
        if key in value:
            rows=value[key]
            if not isinstance(rows,list) or len(rows)>len(allowed) or any(not enum(x,allowed) for x in rows) or len(set(rows))!=len(rows) or full and set(rows)!=allowed:fail(key+" 顺序无效")
    if "shortcuts" in value:menu(value["shortcuts"],shortcuts=True)

def navigation_group(value):
    if "navigationWidth" in value and not enum(value["navigationWidth"],{"content","full","custom"}):fail("宽度类型无效")
    if "navigationLinks" in value:menu(value["navigationLinks"])
    if "navigationOptions" in value:options(value["navigationOptions"])

def validate_navigation(appearance):
    if not isinstance(appearance,dict) or not isinstance(appearance.get("island"),dict):return
    island=appearance["island"];navigation_group(island)
    if "navigationOverrides" in island:
        overrides=island["navigationOverrides"]
        if not isinstance(overrides,dict) or any(key not in SCOPES or not isinstance(value,dict) for key,value in overrides.items()):fail("页面覆盖无效")
        for value in overrides.values():navigation_group(value)
