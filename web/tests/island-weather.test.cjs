const {test}=require('node:test'),assert=require('node:assert/strict');
const weather=require('../src/components/island-journal/island-weather.ts');
const {normalizeWeather,normalizeWttrWeather,loadIslandWeather}=weather;
const raw={city:'武汉市',district:'武昌区',temperature:21,weather:'多云',wind_direction:'东北',wind_power:'3级',humidity:65,feels_like:20,visibility:8,pressure:1008,aqi:42,aqi_category:'优',cloud:45,uv:2,precipitation:0,forecast:[{date:'2026-12-27',temp_max:24,temp_min:16,weather_day:'多云',pop:0,sunrise:'07:15',sunset:'17:25'},{date:'2026-12-28',temp_max:25,temp_min:18,weather:'晴'}]};
test('existing UAPI returns actual region, temperature, forecast and zero metrics',()=>{
 const d=normalizeWeather(raw);assert.equal(d.location,'武汉市 · 武昌区');assert.equal(d.temperature,'21°C');assert.equal(d.condition,'多云');assert.equal(d.forecast[0].high,'24°C');assert.equal(d.forecast[1].low,'18°C');assert.equal(d.metrics.find(m=>m.label==='降水量').value,'0 mm');assert.equal(d.metrics.find(m=>m.label==='空气质量').value,'42 · 优');
});
test('no actual region never shows any temperature or guesses from missing data',()=>{assert.equal(normalizeWeather({temperature:22,weather:'晴'}),null);assert.equal(normalizeWeather({city:'未知',temperature:22}),null);assert.equal(normalizeWttrWeather({current_condition:[{temp_C:'22'}]}),null);assert.equal(normalizeWeather({city:'北京',temperature:null}).temperature,'');});
test('WTTR fallback keeps actual nearest area, forecast and sparse values without fake AQI',()=>{
 const d=normalizeWttrWeather({nearest_area:[{areaName:[{value:'Tokyo'}],region:[{value:'Tokyo'}],country:[{value:'Japan'}]}],current_condition:[{temp_C:'12',weatherDesc:[{value:'Light rain'}],humidity:'0',FeelsLikeC:'10',windspeedKmph:'5'}],weather:[{date:'2026-12-27',maxtempC:'15',mintempC:'9',hourly:[{weatherDesc:[{value:'Rainy'}],chanceofrain:'55'}],astronomy:[{sunrise:'07:00 AM'}]}]});
 assert.equal(d.location,'Tokyo · 日本');assert.equal(d.temperature,'12°C');assert.equal(d.forecast[0].high,'15°C');assert.equal(d.metrics.find(m=>m.label==='湿度').value,'0%');assert.equal(d.metrics.some(m=>m.label==='空气质量'),false);
});
test('primary requests existing public API only; fallback used strictly when no real data',async()=>{
 let urls=[];const io=async url=>{urls.push(String(url));return {ok:true,json:async()=>raw}};
 assert.equal((await loadIslandWeather(io)).location,'武汉市 · 武昌区');assert.equal(urls.length,1);assert.match(urls[0],/uapis\.cn\/api\/v1\/misc\/weather\?extended=true&forecast=true$/);
 urls=[];const fallback=async url=>{urls.push(String(url));return {ok:true,json:async()=>urls.length===1?{temperature:20}:{nearest_area:[{areaName:[{value:'Actual City'}]}],current_condition:[{temp_C:'19',weatherDesc:[{value:'Cloudy'}]}]}}};
 assert.equal((await loadIslandWeather(fallback)).location,'Actual City');assert.equal(urls.length,2);assert.match(urls[1],/^https:\/\/wttr\.in\/\?format=j1&lang=zh$/);
});
test('provider failure leaves no location and does not manufacture sample values',async()=>{assert.equal(await loadIslandWeather(async()=>{throw Error('offline')}),null);});

test('Chinese location and live weather localize WTTR legacy and new response formats',()=>{
 const d=normalizeWttrWeather({nearest_area:[{areaName:[{value:'Maojianqu'}],region:[{value:'Hubei'}],country:[{value:'China'}]}],current_condition:[{temp_C:'2',weatherDesc:[{value:'Smoky haze'}],winddir16Point:'SW',windspeedKmph:'4'}],weather:[{date:'2026-12-27',maxtempC:'9',mintempC:'-3',hourly:[{weatherDesc:[{value:'Sunny'}],chanceofrain:'1'}],astronomy:[{sunrise:'07:37 AM',sunset:'05:39 PM'}]},{date:'2026-12-28',hourly:[{weatherCode:'296',lang_xx:[{value:'小雨'}]}]}]});
 assert.equal(d.location,'十堰市 · 茅箭区');assert.equal(d.condition,'烟霾');assert.equal(d.forecast[0].condition,'晴');assert.equal(d.forecast[1].condition,'小雨');assert.equal(d.metrics.find(x=>x.label==='风力').value,'西南 4 km/h');assert.equal(d.forecast[0].sunrise,'07:37');assert.equal(d.forecast[0].sunset,'17:39');
});
test('province context disambiguates names and foreign or unknown locations are not fabricated',()=>{
 const loc=(city,region,country='China')=>normalizeWttrWeather({nearest_area:[{areaName:[{value:city}],region:[{value:region}],country:[{value:country}]}],current_condition:[{weatherCode:'113'}]}).location;
 assert.equal(loc('Wuchangqu','Hubei'),'武汉市 · 武昌区');assert.match(loc('Haidingqu','Beijing'),/Haidingqu/);assert.equal(loc('Paris','Île-de-France','France'),'Paris · Île-de-France · 法国');assert.match(loc('Never A Known Place','Hubei'),/Never A Known Place/);
});