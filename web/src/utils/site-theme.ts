import type { AstroCookies } from "astro";
import type { AppearanceSettings, SiteThemeId } from "@utils/appearance";

export const SITE_THEME_COOKIE = "eysnter_site_theme";
export const SITE_THEME_VERSION_COOKIE = "eysnter_site_theme_ver";

export function normalizeSiteTheme(raw: unknown): SiteThemeId | null {
	if (raw === "shirone" || raw === "island-journal") return raw;
	return null;
}

/** Effective presentation only. Historical values remain readable and unchanged.
 * The old renderer and identifiers are retained for rollback, not public selection. */
export function resolveSiteTheme(
 _cookies: AstroCookies | undefined,
 _url: URL,
 _appearance: AppearanceSettings,
): SiteThemeId {
 return "island-journal";
}
