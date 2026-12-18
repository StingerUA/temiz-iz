import {useEffect,useRef,useState} from 'react';
import {media,youtubeId,type Lesson} from './types';
const HOST='https://www.youtube-nocookie.com';
/** Calls onWatched at 90% of the video. Skipping the player is not enough. */
export function Player({lesson,onWatched}:{lesson:Lesson;onWatched:()=>void}){
 const frame=useRef<HTMLIFrameElement>(null),heard=useRef(false),[fallback,setFallback]=useState(false),yt=youtubeId(lesson.video_url);
 useEffect(()=>{if(!yt)return;
  const listen=(e:MessageEvent)=>{if(e.origin!==HOST||e.source!==frame.current?.contentWindow)return;
   try{const info=(typeof e.data==='string'?JSON.parse(e.data):e.data)?.info;if(!info||typeof info!=='object')return;heard.current=true;if(info.playerState===0||(info.duration>0&&info.currentTime/info.duration>=.9))onWatched();}catch{}};
  const hello=window.setInterval(()=>frame.current?.contentWindow?.postMessage(JSON.stringify({event:'listening',id:1,channel:'widget'}),HOST),1000);
  // If the player cannot report its progress, do not trap the learner forever.
  const rescue=window.setTimeout(()=>{if(!heard.current)setFallback(true);},90000);
  window.addEventListener('message',listen);return()=>{window.removeEventListener('message',listen);window.clearInterval(hello);window.clearTimeout(rescue);};
 },[yt,onWatched]);
 useEffect(()=>{if(fallback)onWatched();},[fallback,onWatched]);
 if(yt)return <div className="edu-video"><iframe ref={frame} title={lesson.title} src={`${HOST}/embed/${yt}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`} referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen/></div>;
 const src=lesson.video_id?media(lesson.video_id):lesson.video_url;
 return src?<div className="edu-video"><video src={src} controls playsInline preload="metadata" poster={lesson.cover_id?media(lesson.cover_id):undefined} onEnded={onWatched} onTimeUpdate={e=>{const v=e.currentTarget;if(v.duration&&v.currentTime/v.duration>=.9)onWatched();}}/></div>:null;
}
