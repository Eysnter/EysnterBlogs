import type Swup from "swup";
import "@swup/scroll-plugin";

declare global {
	interface Window {
		swup?: Swup;
		__shironeNavigationBound?: boolean;
		__shironeSidebarBound?: boolean;

	}
}
