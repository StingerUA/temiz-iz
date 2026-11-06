import {useEffect,useRef,useState} from 'react';

type Lang='tr'|'ru'|'en';
export function EcoWorld({kind,items,lang}:{kind:'tree'|'world';items:number;lang:Lang}){
 const canvas=useRef<HTMLCanvasElement>(null),[failed,setFailed]=useState(false);const angle=useRef(0),drawAngle=useRef<(n:number)=>void>(()=>{});
 const drag=useRef<{x:number,start:number}|null>(null);
 useEffect(()=>{let dispose=()=>{};let cancelled=false;
  (async()=>{try{
   const THREE=await import('three');if(cancelled||!canvas.current)return;
   const renderer=new THREE.WebGLRenderer({canvas:canvas.current,antialias:true,alpha:true,powerPreference:'low-power'});
   renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.setSize(320,240,false);
   const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(32,320/240,.1,100);camera.position.set(0,2.5,8);camera.lookAt(0,.6,0);
   scene.add(new THREE.HemisphereLight(0xe8fff2,0x385b3d,2));const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(4,7,5);scene.add(sun);
   const assembly=new THREE.Group();assembly.rotation.y=angle.current;scene.add(assembly);
   const mat=(c:number)=>new THREE.MeshStandardMaterial({color:c,roughness:.7});
   const add=(geometry:any,material:any,x:number,y:number,z:number)=>{const mesh=new THREE.Mesh(geometry,material);mesh.position.set(x,y,z);assembly.add(mesh);return mesh;};
   const soil=add(new THREE.CylinderGeometry(1.48,1.65,.22,48),mat(0x77c75a),0,-.45,0);soil.rotation.y=.2;
   if(kind==='tree'){
    const stage=items>=100?4:items>=30?3:items>=10?2:items>=1?1:0;
    if(stage===0){add(new THREE.SphereGeometry(.20,20,16),mat(0x9a6739),0,-.15,0);const leaf=add(new THREE.SphereGeometry(.24,24,16),mat(0x5acc5c),0,.08,0);leaf.scale.set(.35,1,.45);}
    else {const trunk=add(new THREE.CylinderGeometry(.14,.22,1.3,14),mat(0x8a5733),0,.22,0);trunk.scale.y=.75+stage*.09;
     const size=.45+stage*.13;[[0,1.2,0],[-.46,1.0,.03],[.46,1,.03],[0,1,.42],[0,1,-.42]].slice(0,stage+1).forEach(([x,y,z],i)=>{const leaf=add(new THREE.SphereGeometry(size,24,18),mat(i%2?0x39a83d:0x76cb46),x,y,z);leaf.scale.set(1,.8,1);});}
   } else {
    add(new THREE.SphereGeometry(1.18,48,32),mat(0x238ed9),0,.9,0);
    const patch=mat(0x52bf4c);[[10,8,.40],[-40,35,.37],[80,-5,.25],[145,20,.35],[175,-28,.3],[-105,-20,.35],[-80,45,.28]].forEach(([lon,lat,size])=>{
      const a=lon*Math.PI/180,b=lat*Math.PI/180,r=1.17;const m=add(new THREE.SphereGeometry(size,16,12),patch,r*Math.cos(b)*Math.sin(a),.9+r*Math.sin(b),r*Math.cos(b)*Math.cos(a));m.scale.set(1,.45,.35);m.lookAt(0,.9,0);
    });
    const green=Math.min(7,Math.floor(items/5));for(let i=0;i<green;i++){const angle=i*Math.PI*2/7;const x=1.17*Math.sin(angle),z=1.17*Math.cos(angle);add(new THREE.ConeGeometry(.12,.38,7),mat(0x87dc3e),x,.93,z);}
   }
   drawAngle.current=(value:number)=>{angle.current=value;assembly.rotation.y=value;renderer.render(scene,camera);};renderer.render(scene,camera);dispose=()=>{drawAngle.current=()=>{};scene.traverse((o:any)=>{o.geometry?.dispose?.();if(Array.isArray(o.material))o.material.forEach((m:any)=>m.dispose());else o.material?.dispose?.();});renderer.dispose();};
  }catch{if(!cancelled)setFailed(true);}})();return()=>{cancelled=true;dispose();};
 },[kind,items]);
 const rotate=(v:number)=>drawAngle.current(angle.current+v);const t={tr:{rotate:'Döndür',fail:'3D görüntü bu cihazda kullanılamıyor'},ru:{rotate:'Повернуть',fail:'3D недоступно на этом устройстве'},en:{rotate:'Rotate',fail:'3D is unavailable on this device'}}[lang];
 return <div className="eco-world-frame">{failed?<div className="eco-world-fallback"><span aria-hidden="true">{kind==='tree'?(items>=10?'🌳':items>0?'🌱':'🌰'):'🌍'}</span><small>{t.fail}</small></div>:<canvas ref={canvas} width="320" height="240" aria-label={kind==='tree'?'3D tree':'3D planet'} onPointerDown={e=>{drag.current={x:e.clientX,start:angle.current};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(drag.current)drawAngle.current(drag.current.start+(e.clientX-drag.current.x)/100);}} onPointerUp={()=>{drag.current=null;}}/>}{!failed&&<div className="eco-world-controls"><button type="button" aria-label={t.rotate+' ←'} onClick={()=>rotate(-.4)}>←</button><span>360°</span><button type="button" aria-label={t.rotate+' →'} onClick={()=>rotate(.4)}>→</button></div>}</div>;
}
