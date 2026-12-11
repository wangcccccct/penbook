import {t} from './i18n';
import {Platform,type App} from 'obsidian';
import {androidInkGestureLabel,androidInkRecognizeText,canUseAndroidInk} from './android-ink';
import {androidInkDevice,browserAndroidInkRuntime,loadAndroidInkPrefs} from './android-ink-device';
import {browserIinkRuntime,iinkDevice,loadIinkPrefs} from './iink-device';
import {classifyLiveIinkGesture,eligibleDevice,recognizeLiveIinkText} from './iink-core';
import {normalizeLiveInk,type LiveInkStroke} from './live-ink';

export type ScribbleProvider='android'|'iink';
export type ScribbleRoute={key:string;label:string;id:ScribbleProvider;text:(s:readonly LiveInkStroke[],signal:AbortSignal)=>Promise<string>;gesture?:(s:LiveInkStroke,signal:AbortSignal)=>Promise<string|undefined>};
export function scribbleRoute(app:App,win:Window,id:ScribbleProvider):ScribbleRoute|undefined{
 if(typeof app.loadLocalStorage!=='function')return;
 if(id==='android'){
  const prefs=loadAndroidInkPrefs(app),device=androidInkDevice(Platform);
  if(!canUseAndroidInk(prefs,device))return;
  const rt=browserAndroidInkRuntime(app,win);
  return {id,key:id+JSON.stringify(prefs),label:t("Android 本机伴侣"),
   text:async(s,signal)=>(await androidInkRecognizeText({prefs,device,locale:prefs.recognitionLocale,strokes:normalizeLiveInk(s),signal},rt)).text,
   gesture:async(s,signal)=>{const stroke=normalizeLiveInk([s])[0];if(stroke)return await androidInkGestureLabel({prefs,device,locale:prefs.gestureLocale,stroke,signal},rt);}};
 }
 const prefs=loadIinkPrefs(app),device=iinkDevice(Platform);
 if(!eligibleDevice(prefs,device)||!prefs.url||prefs.auth.method==='unset')return;
 const rt=browserIinkRuntime(app,win);
 return {id,key:id+JSON.stringify(prefs),label:t("已配置的 iink 服务"),
  text:(strokes,signal)=>recognizeLiveIinkText({prefs,device,strokes,signal},rt),
  gesture:prefs.mode==='recognizer'?(stroke,signal)=>classifyLiveIinkGesture({prefs,device,stroke,signal},rt):undefined};
}
