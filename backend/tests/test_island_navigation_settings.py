from unittest import TestCase
from fastapi import HTTPException
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path
# The service is pure input validation; load it without starting unrelated
# database/auth service initializers. HTTPException is the real FastAPI type.
_spec=spec_from_file_location("navigation_validation",Path(__file__).parents[1]/"app/services/island_navigation.py")
_mod=module_from_spec(_spec)
_spec.loader.exec_module(_mod)
validate_navigation=_mod.validate_navigation

class NavigationSettingsTest(TestCase):
    def test_valid_and_legacy_navigation(self):
        valid={"island":{"navigationWidth":"custom","navigationOptions":{"style":"glass","height":72,"maxWidth":1000,"tools":["music","search"],"regionOrder":["menu","brand","tools"],"accent":"#aabbcc","shortcuts":[{"name":"Home","url":"/"}]},"navigationLinks":[{"name":"group","children":[{"name":"separator","separator":True},{"name":"Home","id":"nav-test","newTab":False,"url":"/","icon":"home","visibility":"member","device":"mobile","badge":"NEW"}]}],"navigationOverrides":{"home":{"navigationLinks":[],"navigationOptions":{"style":"minimal"}}}}}
        for item in ({}, {"island":{"navigationLinks":None,"navigationWidth":"content"}},valid):
            validate_navigation(item)

    def test_reject_malformed_or_injected_configuration(self):
        samples=[
            {"navigationWidth":"mirror"},{"navigationOptions":{"height":True}},{"navigationOptions":{"maxWidth":64000}},
            {"navigationOptions":{"lightBackground":"url(https://x)"}},{"navigationOptions":{"tools":["search","search"]}},
            {"navigationOptions":{"regionOrder":["brand"]}},{"navigationOptions":{"drawerSide":"top"}},
            {"navigationLinks":[{"name":"bad","url":"//site.test"}]},{"navigationLinks":[{"name":"bad","url":"javascript:alert(1)"}]},
            {"navigationLinks":[{"name":"bad","url":"https://u:p@site.test"}]},{"navigationLinks":[{"name":"bad","url":"/%2fsite.test"}]},
            {"navigationLinks":[{"name":"bad","url":"/","newTab":"false"}]},{"navigationLinks":[{"name":"bad","url":"/","id":"not-valid"}]},{"navigationLinks":[{"name":"bad","url":"/","visibility":"superuser"}]},{"navigationLinks":[{"name":"bad","url":"/","badgeColor":"red"}]},
            {"navigationLinks":[{"name":"bad","separator":True,"url":"/"}]},
            {"navigationLinks":[{"name":"a","children":[{"name":"b","children":[]}]}]},
            {"navigationLinks":[{"name":"a","children":[]}]},{"navigationLinks":[{"name":"a","children":[{"name":"—","separator":True}]}]},
            {"navigationLinks":[{"name":"a","id":"nav-a","url":"/"},{"name":"b","children":[{"name":"b1","id":"nav-a","url":"/"}]}]},
            {"navigationLinks":[{"name":"a","id":"nav-a","url":"/"},{"name":"b","id":"nav-a","url":"/archive/"}]},
            {"navigationOptions":{"shortcuts":[{"name":"group","children":[]}]}},
            {"navigationOverrides":{"evil":{"navigationWidth":"full"}}},{"navigationOverrides":{"home":None}}
        ]
        for item in samples:
            with self.subTest(item=item),self.assertRaises(HTTPException) as ctx:
                validate_navigation({"island":item})
            self.assertEqual(ctx.exception.status_code,422)
