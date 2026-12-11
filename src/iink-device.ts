import type {App} from 'obsidian';
import {IINK_OFF,iinkEndpoint,type IinkAuth,type IinkDevice,type IinkPrefs,type IinkRuntime} from './iink-core';
/** Nonsecret endpoint/settings stay in this vault's device-local WebView storage. */
export const LOCAL_IINK='penbook-iink-v1';
const secretId=(v:unknown):string=>typeof v==='string'&&v.length<=128&&/^[a-z0-9-]+$/.test(v)?v:'';
const get=(v:unknown,k:string):unknown=>typeof v==='object'&&v!==null&&!Array.isArray(v)?(v as Record<string,unknown>)[k]:undefined;
function authFrom(v:unknown):IinkAuth|undefined{
 const method=get(v,'method');
 if(method==='none')return {method};
 if(method==='bearer'){const tokenRef=secretId(get(v,'tokenRef'));if(tokenRef)return {method,tokenRef};}
 if(method==='myscript'){
  const appRef=secretId(get(v,'appRef')),hmacRef=secretId(get(v,'hmacRef'));
  if(appRef&&hmacRef&&appRef!==hmacRef)return {method,appRef,hmacRef};
 }
}
export function normalizeDeviceIink(v:unknown):IinkPrefs{
 const auth=authFrom(get(v,'auth')),source=get(v,'url'),l=get(v,'language');
 const mode=get(v,'mode')==='legacy'?'legacy':'recognizer';
 let url='';
 if(typeof source==='string')try{iinkEndpoint(source,mode);url=source.trim();}catch{ /* Never persist malformed or credential-bearing URL. */ }
 const language=typeof l==='string'&&/^[a-z]{2}_[A-Z]{2}$/.test(l)?l:IINK_OFF.language;
 return {enabled:get(v,'enabled')===true&&!!url&&!!auth,allowIOS:get(v,'allowIOS')===true,externalScratch:mode==='recognizer'&&!!url&&!!auth&&get(v,'externalScratch')===true,url,mode,auth:auth??{method:'unset'},language};
}
export function loadIinkPrefs(app:Pick<App,'loadLocalStorage'>):IinkPrefs{return normalizeDeviceIink(app.loadLocalStorage(LOCAL_IINK) as unknown);}
export function saveIinkPrefs(app:Pick<App,'saveLocalStorage'>,prefs:unknown):IinkPrefs{
 const clean=normalizeDeviceIink(prefs);app.saveLocalStorage(LOCAL_IINK,clean);return clean;
}
export function iinkDevice(p:{isDesktopApp:boolean;isAndroidApp:boolean;isIosApp:boolean}):IinkDevice{
 if(p.isIosApp)return 'ios';
 if(p.isAndroidApp)return 'android';
 return p.isDesktopApp?'desktop':'other';
}
export function browserIinkRuntime(app:Pick<App,'secretStorage'>,win:Window):IinkRuntime{
 return {fetch:win.fetch.bind(win),crypto:win.crypto,getSecret:id=>app.secretStorage.getSecret(id),timers:{setTimeout:win.setTimeout.bind(win) as typeof setTimeout,clearTimeout:win.clearTimeout.bind(win) as typeof clearTimeout}};
}
