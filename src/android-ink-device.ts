import type {App} from 'obsidian';
import {ANDROID_INK_OFF,normalizeAndroidInk,type AndroidInkDevice,type AndroidInkPrefs,type AndroidInkRuntime} from './android-ink';
export type AndroidDeviceInkPrefs=AndroidInkPrefs&{externalScratch:boolean;recognitionLocale:string;gestureLocale?:string};
export const ANDROID_INK_DEVICE_KEY='penbook-android-ink-v1';
export const ANDROID_DEVICE_INK_OFF:AndroidDeviceInkPrefs={...ANDROID_INK_OFF,externalScratch:false,recognitionLocale:'zh-Hani-CN'};
const model=/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+){0,8}$/;
const value=(o:unknown,k:string)=>o!==null&&typeof o==='object'&&!Array.isArray(o)?(o as Record<string,unknown>)[k]:undefined;
export function isAndroidInkModel(candidate:unknown,gesture=false):candidate is string{
 return typeof candidate==='string'&&candidate.length<=70&&model.test(candidate)&&candidate.endsWith('-x-gesture')===gesture;
}
export function normalizeAndroidDevicePrefs(raw:unknown):AndroidDeviceInkPrefs{
 const secure=normalizeAndroidInk(raw);
 const text=value(raw,'recognitionLocale'),gesture=value(raw,'gestureLocale');
 return {...secure,externalScratch:secure.enabled&&value(raw,'externalScratch')===true,recognitionLocale:isAndroidInkModel(text)?text:ANDROID_DEVICE_INK_OFF.recognitionLocale,
  ...(isAndroidInkModel(gesture,true)?{gestureLocale:gesture}:{})};
}
export function loadAndroidInkPrefs(app:Pick<App,'loadLocalStorage'>):AndroidDeviceInkPrefs{
 return normalizeAndroidDevicePrefs(app.loadLocalStorage(ANDROID_INK_DEVICE_KEY) as unknown);
}
export function saveAndroidInkPrefs(app:Pick<App,'saveLocalStorage'>,prefs:AndroidDeviceInkPrefs):AndroidDeviceInkPrefs{
 const next=normalizeAndroidDevicePrefs(prefs);
 app.saveLocalStorage(ANDROID_INK_DEVICE_KEY,next);return next;
}
export function androidInkDevice(p:{isDesktopApp:boolean;isAndroidApp:boolean;isIosApp:boolean}):AndroidInkDevice{
 if(p.isIosApp)return 'ios';
 if(p.isAndroidApp)return 'android';
 return p.isDesktopApp?'desktop':'other';
}
export function browserAndroidInkRuntime(app:Pick<App,'secretStorage'>,win:Window):AndroidInkRuntime{
 return {fetch:win.fetch.bind(win),crypto:win.crypto,timers:win,now:()=>Date.now(),getSecret:ref=>app.secretStorage.getSecret(ref)};
}
