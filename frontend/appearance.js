/* Appearance only. Never render the application or touch shared business data. */
(()=>{
 'use strict';
 const themes=[['original','原版','原始布局与交互 · 切换页面'],['pixel','像素宇宙','暖暗 · 复古屏幕'],['paper','纸白极简','暖白 · 清晰留白'],['clay','奶油陶土','奶油 · 独立电影杂志'],['midnight','午夜蓝','深蓝 · 夜间影院'],['riso','双色印刷','蓝与玫红 · 套印纸感']];
 const key='cinema.appearance',valid=value=>themes.some(item=>item[0]===value),root=document.documentElement;
 const originalEntry=!/\/pixel-schedule\.html$/.test(window.location.pathname);
 const defaultTheme=originalEntry?'original':'pixel',accountHint=key+'.active';
 const isAccount=value=>value==='puppy'||value==='jammy',writes=new Map();
 const read=key=>{try{return localStorage.getItem(key);}catch{return null;}};
 function write(key,value){try{localStorage.setItem(key,value);}catch{}}
 let account=null,saveAccount=null,selectionRevision=0;
 let theme=originalEntry?'original':'pixel',panel=null,toggle=null,motion=null,opened=false,menuMotions=[],menuRevision=0,keyboardInput=false;
 let hintedAccount;
 try{hintedAccount=sessionStorage.getItem(accountHint);}catch{}
 const saved=read(isAccount(hintedAccount)?key+'.'+hintedAccount:key);
 if(!originalEntry&&valid(saved)&&saved!=='original')theme=saved;
 root.dataset.theme=theme;
 function sync(){
  if(!panel)return;
  panel.querySelectorAll('[data-theme-choice]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.themeChoice===theme)));
  toggle.setAttribute('title','外观：'+themes.find(item=>item[0]===theme)[1]);
 }
 function navigate(value,replace=false){
  const page=window.location.hash.slice(1),hash='#'+(['schedule','movie','movie/posters','movie/board','posters','daily','book','game','game/images','punishment','punishment/evidence','stats'].includes(page)?page:'schedule');
  const url=(value==='original'?'/':'/pixel-schedule.html')+hash;
  if(replace&&window.location.replace)window.location.replace(url);else window.location.assign(url);
 }
 function persistChoice(value){
  write(account?key+'.'+account:key,value);
  if(!account||!saveAccount)return null;
  const owner=account,save=saveAccount;
  const pending=(writes.get(owner)||Promise.resolve()).catch(()=>{}).then(()=>save(owner,value));
  writes.set(owner,pending);
  const clear=()=>{if(writes.get(owner)===pending)writes.delete(owner);};
  pending.then(clear,clear);
  return pending;
 }
 function setAccount(owner,remote,save){
  ++selectionRevision;
  account=isAccount(owner)?owner:null;
  saveAccount=account?save:null;
  try{
   if(account)sessionStorage.setItem(accountHint,account);else sessionStorage.removeItem(accountHint);
  }catch{}
  if(!account)return false;
  const accountKey=key+'.'+account,local=read(accountKey),legacy=read(key);
  const migrated=!valid(remote)&&!valid(local)&&!read(key+'.migrated')&&valid(legacy);
  if(valid(legacy)&&!read(key+'.migrated'))write(key+'.migrated',account);
  const saving=writes.has(account)&&valid(local);
  const value=!saving&&valid(remote)?remote:valid(local)?local:migrated?legacy:defaultTheme;
  if(!saving&&valid(remote))write(accountKey,remote);
  else if(!saving&&(valid(local)||migrated))persistChoice(value)?.catch(()=>{});
  if((value==='original')!==originalEntry){navigate(value,true);return true;}
  select(value,{persist:false,animate:false});
  return false;
 }
 function select(value,{persist=true,animate=true}={}){
  if(!valid(value))return false;
  const crossesEntry=(value==='original')!==originalEntry;
  if(crossesEntry&&!persist)return false;
  const revision=persist?++selectionRevision:selectionRevision;
  const pending=persist?persistChoice(value):null;
  if(crossesEntry){
   if(pending)pending.then(()=>{if(revision===selectionRevision)navigate(value);},()=>{});
   else navigate(value);
   return true;
  }
  const changed=theme!==value;theme=value;root.dataset.theme=theme;sync();
  pending?.catch(()=>{});
  if(changed&&animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   motion?.cancel();const main=document.querySelector('#main');
   motion=main?.animate?.([{opacity:.55},{opacity:1}],{duration:200,easing:'ease-out'});
  }
  return true;
 }
 function cancelMenuMotion(){menuMotions.forEach(animation=>animation.cancel());menuMotions=[];}
 function positionPanel(){
  const rect=toggle.getBoundingClientRect(),width=Math.min(700,Math.max(80,rect.left-24),window.innerWidth-24);
  panel.style.setProperty('--appearance-width',width+'px');
  panel.style.setProperty('--appearance-left',Math.max(12,rect.left-width-12)+'px');
  panel.style.setProperty('--appearance-top',Math.max(12,rect.top)+'px');
  panel.style.setProperty('--appearance-height',(rect.height||44)+'px');
 }
 function setOpen(open,{keyboard=false,focus=false}={}){
  if(!panel)return;
  if(opened===open&&(!keyboard||panel.hidden))return;
  const wasHidden=panel.hidden,revision=++menuRevision,targets=[panel,...panel.querySelectorAll('[data-theme-choice]')];
  const instant=keyboard||window.matchMedia('(prefers-reduced-motion: reduce)').matches||!panel.animate;
  // Capture every live pose before cancelling: rapid reversals continue from this exact frame.
  const poses=instant?[]:targets.map((node,index)=>wasHidden?{opacity:0,transform:index?'translateX(8px)':'translateX(14px) scale(.96)'}:{opacity:Number(window.getComputedStyle(node).opacity),transform:window.getComputedStyle(node).transform});
  cancelMenuMotion();opened=open;panel.inert=!open;toggle.setAttribute('aria-expanded',String(open));
  if(open){positionPanel();panel.hidden=false;}
  if(instant){panel.hidden=!open;}
  else{
   menuMotions=targets.map((node,index)=>{
    const to={opacity:open?1:0,transform:open?'translateX(0px) scale(1)':index?'translateX(8px)':'translateX(14px) scale(.96)'};
    const animation=node.animate([poses[index],to],{duration:Math.max(40,(open?180:120)*Math.abs(to.opacity-poses[index].opacity)),delay:open&&wasHidden&&index?(targets.length-1-index)*20:0,easing:'cubic-bezier(.23,1,.32,1)',fill:'both'});
    return animation;
   });
   menuMotions[0].finished.then(()=>{if(revision===menuRevision&&!opened){panel.hidden=true;cancelMenuMotion();}},()=>{});
  }
  if(open){
   const choice=panel.querySelector('[aria-pressed="true"]'),strip=panel.querySelector('.appearance-options');
   choice?.focus({preventScroll:true});
   if(choice&&strip?.clientWidth)strip.scrollLeft=Math.max(0,choice.offsetLeft-strip.clientWidth/2+choice.offsetWidth/2);
  }
  else if(focus)toggle.focus({preventScroll:true});
 }
 function close(focus=false,keyboard=false){setOpen(false,{focus,keyboard});}
 function mount(){
  const header=document.querySelector('.shell-header');if(!header)return;
  const control=document.createElement('div');control.className='appearance-control';
  control.innerHTML='<button type="button" id="appearance-toggle" class="appearance-toggle" aria-label="切换风格" aria-expanded="false" aria-controls="appearance-panel" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c2 0 3-1 3-2.5 0-1.3-1.5-1.8-1.5-3 0-1 .8-1.5 2-1.5h2C20 14 21 12 21 10c0-4-4-7-9-7Zm-5 7a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm5-2a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm5 3a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z" fill-rule="evenodd"/></svg><span>风格</span></button><div id="appearance-panel" class="appearance-panel" role="dialog" aria-labelledby="appearance-label" hidden><p id="appearance-label">选择外观</p><div class="appearance-options">'+themes.map(([id,name,description])=>'<button type="button" data-theme-choice="'+id+'" title="'+description+'" aria-pressed="false"><span class="appearance-preview preview-'+id+'" aria-hidden="true"><i></i><b></b></span><span>'+name+'</span><small>'+description+'</small></button>').join('')+'</div></div>';
  header.append(control);window.CinemaAppearance.placePicker=target=>{close(false,true);target.append(control);};toggle=control.querySelector('#appearance-toggle');panel=control.querySelector('#appearance-panel');sync();
  document.querySelector('.pixel-version a')?.addEventListener('click',event=>{
   if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   event.preventDefault();select('original');
  });
  const strip=panel.querySelector('.appearance-options');
  strip?.addEventListener('wheel',event=>{if(strip.scrollWidth<=strip.clientWidth||Math.abs(event.deltaX)>=Math.abs(event.deltaY))return;event.preventDefault();strip.scrollLeft+=event.deltaY;},{passive:false});
  toggle.addEventListener('click',event=>setOpen(!opened,{keyboard:event.detail===0}));
  panel.addEventListener('click',event=>{const button=event.target.closest('[data-theme-choice]');if(button){select(button.dataset.themeChoice,{animate:event.detail!==0});close(true,event.detail===0);}});
  document.addEventListener('pointerdown',()=>{keyboardInput=false;});
  document.addEventListener('click',event=>{if(!control.contains(event.target))close(false,event.detail===0);});
  document.addEventListener('keydown',event=>{keyboardInput=true;if(event.key==='Escape'&&!panel.hidden){event.preventDefault();close(true,true);}});
  document.addEventListener('focusin',event=>{if(!control.contains(event.target))close(false,keyboardInput);});
  window.addEventListener('resize',()=>{if(opened)positionPanel();});
  document.addEventListener('scroll',event=>{if(opened&&!panel.contains(event.target)){if(toggle.getBoundingClientRect().bottom<=0)close(false,true);else positionPanel();}},true);
 }
 window.CinemaAppearance={select,setAccount,getTheme:()=>theme};
 window.addEventListener('storage',event=>{
  if(event.key===(account?key+'.'+account:key))select(valid(event.newValue)?event.newValue:defaultTheme,{persist:false});
 });
 window.addEventListener('pagehide',()=>{motion?.cancel();++menuRevision;cancelMenuMotion();});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
