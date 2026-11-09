import {useState} from 'react';
import {Camera,Gift,Globe,Leaf} from 'lucide-react';

const screens=[
 {title:'The Power to Clean the World Is in Your Hands!',description:'Every small step creates a big change. Clean your surroundings, contribute to nature, and take action for a more sustainable future.',Icon:Globe},
 {title:'Every Cleanup Makes a Difference!',description:'Take photos of waste around you, complete the cleanup process, and earn Temizpuan through our AI-powered verification system!',Icon:Camera},
 {title:'See Your Impact, Discover Your Rewards!',description:'Explore the Cleaning Marketplace with your earned Temizpuan, track your achievements, join communities, and see the positive impact you create for nature!',Icon:Gift}
] as const;

export function Onboarding({onComplete}:{onComplete:()=>void}){
 const [step,setStep]=useState(0);
 const active=screens[step];
 const Icon=active.Icon;
 return <div className="onboarding-overlay" role="dialog" aria-modal="true" aria-label="TEMİZ İZ introduction">
  <section className="onboarding-card">
   <div className="onboarding-brand"><span><Leaf size={19}/></span>TEMİZ İZ</div>
   <div className="onboarding-art" aria-hidden="true"><div className="onboarding-orbit orbit-one"/><div className="onboarding-orbit orbit-two"/><div className="onboarding-icon"><Icon size={58} strokeWidth={1.55}/></div><span className="onboarding-leaf leaf-one"><Leaf size={20}/></span><span className="onboarding-leaf leaf-two"><Leaf size={15}/></span></div>
   <div className="onboarding-count">0{step+1} <span>/ 03</span></div>
   <h1>{active.title}</h1>
   <p>{active.description}</p>
   <div className="onboarding-progress" aria-label={`Screen ${step+1} of 3`}>{screens.map((_,i)=><span key={i} className={i===step?'active':''}/>)}</div>
   <button autoFocus type="button" className="onboarding-next" onClick={()=>step===2?onComplete():setStep(current=>current+1)}>{step===2?'Get Started →':'Continue →'}</button>
  </section>
 </div>;
}
