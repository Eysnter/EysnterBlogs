// HKO Government Open Data Gregorian-Lunar calendar month boundaries, 2023–2028.
// https://data.gov.hk/en-data/dataset/hk-hko-rss-gregorian-lunar-calendar-conversion-table
// Each tuple: zero-based Gregorian day offset from Jan 1, lunar month number, leap flag.
export const LUNAR_MONTH_STARTS:Record<number,readonly (readonly [number,number,boolean])[]>={
 2023:[[-9,12,false],[21,1,false],[50,2,false],[80,2,true],[109,3,false],[138,4,false],[168,5,false],[198,6,false],[227,7,false],[257,8,false],[287,9,false],[316,10,false],[346,11,false]],
 2024:[[-19,11,false],[10,12,false],[40,1,false],[69,2,false],[99,3,false],[128,4,false],[157,5,false],[187,6,false],[216,7,false],[246,8,false],[276,9,false],[305,10,false],[335,11,false],[365,12,false]],
 2025:[[-1,12,false],[28,1,false],[58,2,false],[87,3,false],[117,4,false],[146,5,false],[175,6,false],[205,6,true],[234,7,false],[264,8,false],[293,9,false],[323,10,false],[353,11,false]],
 2026:[[-12,11,false],[18,12,false],[47,1,false],[77,2,false],[106,3,false],[136,4,false],[165,5,false],[194,6,false],[224,7,false],[253,8,false],[282,9,false],[312,10,false],[342,11,false]],
 2027:[[-23,11,false],[7,12,false],[36,1,false],[66,2,false],[96,3,false],[125,4,false],[155,5,false],[184,6,false],[213,7,false],[243,8,false],[272,9,false],[301,10,false],[331,11,false],[361,12,false]],
 2028:[[-4,12,false],[25,1,false],[55,2,false],[85,3,false],[115,4,false],[144,5,false],[174,5,true],[203,6,false],[232,7,false],[262,8,false],[291,9,false],[320,10,false],[350,11,false]],
};
