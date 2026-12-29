import React from "react";
import { isIslandWideNativeId, type IslandCenterItem } from "@utils/island-center-layout";
import {widgetItemHostAttrs} from "@utils/widget-card-bg";
import {IslandSideWidgets} from "./IslandSideWidgets";
import {islandDataForItem} from "./island-sidebar-plan";
import type {IslandSidebarData,IslandWidgetPlacement} from "./types";
import "./island-wide-native.css";

/** Reuse the native data, controls, locale and styles, with a container-responsive wide layout. */
export function IslandWideNativeWidget({item,data,preview=false,initialNow}:{item:IslandCenterItem;data:IslandSidebarData;preview?:boolean;initialNow?:number}):React.ReactElement|null{
 if(!isIslandWideNativeId(item.id))return null;
 const placement=item as IslandWidgetPlacement;
 const {style,...attrs}=widgetItemHostAttrs(item);
 const css=Object.fromEntries((style||"").split(";").filter(Boolean).map(pair=>{const index=pair.indexOf(":");return [pair.slice(0,index),pair.slice(index+1)]})) as React.CSSProperties;
 return <div className="ij-widget-host ij-center-native-host" data-island-center-module={item.id} data-center-card={item.id} data-island-wide-native={item.id} {...attrs} style={css} data-widget-collapsed={item.defaultCollapsed?"true":undefined}>
  <IslandSideWidgets item={placement} data={islandDataForItem(data,placement)} isPreview={preview} initialNow={initialNow}/>
 </div>;
}
