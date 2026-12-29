/** Colour intensity and color source are independent. Existing palettes remain valid. */
export const ISLAND_COLOR_INTENSITIES = ["calm", "journal", "vivid"] as const;
export type IslandColorIntensity = typeof ISLAND_COLOR_INTENSITIES[number];
export const DEFAULT_ISLAND_COLOR_INTENSITY: IslandColorIntensity = "calm";
export function normalizeIslandColorIntensity(value: unknown): IslandColorIntensity {
 return (ISLAND_COLOR_INTENSITIES as readonly unknown[]).includes(value) ? value as IslandColorIntensity : DEFAULT_ISLAND_COLOR_INTENSITY;
}
