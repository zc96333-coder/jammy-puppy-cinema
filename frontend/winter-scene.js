// The central 610 units stay in frame on phones. The forest extends into both
// margins so wider screens reveal more scenery without stretching the cabin.
window.winterScene = function winterScene(){
 const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
 const use=(name,x,y,scale=1)=>`<use href="#winter-${name}" transform="translate(${x} ${y}) scale(${scale})"/>`;
 const light=(x,y,r)=>`<circle cx="${x}" cy="${y}" r="${r*5}" fill="url(#winter-light)"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff4b0"/>`;
 const forest=(color,y,step,size)=>`<g fill="${color}">${repeat(Math.ceil(4100/step),i=>{
  const x=i*step-1310,h=Math.round(size*(1+.35*Math.sin(i*41)+.18*Math.cos(i*13)));
  const foot=Math.round(y+15*Math.sin(x*.011)+10*Math.cos(x*.006));
  return `<path d="M${x} ${foot-h}l${-step*.7} ${h*.64}h${step*.24}l${-step*.5} ${h*.36}v180h${step*2}v-180l${-step*.5} ${-h*.36}h${step*.24}Z"/>`;
 })}</g>`;
 const pines=locations=>locations.map(([x,y,s])=>use('fir',x,y,s)).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" class="winter-valley" viewBox="415 0 610 400" preserveAspectRatio="xMidYMax meet" width="100%" height="100%" style="display:block;overflow:hidden;pointer-events:none">
 <style>
 @media(prefers-reduced-motion:no-preference){
  .winter-valley .winter-smoke{animation:winter-drift 6s ease-in-out infinite alternate}
  .winter-valley .winter-lights{animation:winter-shimmer 2.6s ease-in-out infinite alternate}
  @keyframes winter-drift{from{transform:translate(-3px,2px);opacity:.26}to{transform:translate(5px,-6px);opacity:.55}}
  @keyframes winter-shimmer{from{opacity:.63}to{opacity:1}}
 }
 </style>
 <defs>
  <linearGradient id="winter-snow" x2="0" y2="1"><stop stop-color="#dcf4ff"/><stop offset="1" stop-color="#71a3c1"/></linearGradient>
  <linearGradient id="winter-slope" x2=".15" y2="1"><stop stop-color="#6894ad"/><stop offset="1" stop-color="#24516e"/></linearGradient>
  <linearGradient id="winter-wood" x2="0" y2="1"><stop stop-color="#482937"/><stop offset="1" stop-color="#963e2b"/></linearGradient>
  <linearGradient id="winter-glass" x2="0" y2="1"><stop stop-color="#fff8ba"/><stop offset="1" stop-color="#ff993d"/></linearGradient>
  <radialGradient id="winter-light"><stop stop-color="#ffd062" stop-opacity=".86"/><stop offset="1" stop-color="#ff9b46" stop-opacity="0"/></radialGradient>
  <g id="winter-fir">
   <path fill="#193950" d="M-4 -28h8V0h-8z"/>
   ${repeat(5,i=>{
    const w=10+i*6,h=25+i*5;
    return `<g transform="translate(0 ${-8-i*18}) scale(${(34-i*5)/w} ${(41-i*3)/h})">
     <path fill="currentColor" d="M0 -${h}Q${w*.45} -6 ${w} -1Q0 8 -${w} -1Q-${w*.45} -6 0 -${h}"/>
     <path fill="#87b2c8" d="M0 -${h}Q${w*.38} -10 ${w*.86} -6Q${w*.7} -3 ${w*.42} -7Q0 2 -${w*.4} -6Q-${w*.68} -3 -${w*.94} -5Q-${w*.48} -8 0 -${h}"/>
     <path fill="#e2f4fa" d="M0 -${h}Q-${w*.15} -8 -${w*.9} -5Q-${w*.46} -10 0 -${h}"/></g>`;
   })}
  </g>
  <g id="winter-pane">
   <rect x="-3" y="-3" width="26" height="33" rx="2" fill="#422536"/>
   <rect width="20" height="27" rx="1" fill="url(#winter-glass)"/>
   <path d="M10 0v27M0 12h20" stroke="#a95128" stroke-width="2"/>
   <path d="M-5 29q9 -4 30 0v3H-5" fill="#d7eff7"/>
   <ellipse cx="10" cy="13" rx="35" ry="39" fill="url(#winter-light)" opacity=".48"/>
  </g>
 </defs>
 <path fill="url(#winter-slope)" d="M-1350 104L-640 75 -340 149 -95 32 47 130 203 21 337 132 382 105 514 177 611 139 719 204 811 163 876 180 1015 81 1094 137 1238 26 1410 135 1550 46 1712 168 1920 25 2290 137 2510 70 2800 140V400H-1350Z"/>
 <path fill="#a3c3d4" opacity=".8" d="M47 130L203 21 306 106 238 69 251 89 206 60 163 103 172 76ZM514 177l97 -38 56 34 -51 -19 -16 13 1 -10ZM876 180l139 -99 79 56 -65 -32 7 16 -26 -14 -38 36 5 -17ZM1094 137l144 -111 134 85 -95 -45 7 14 -39 -22 -33 25 4 -15Z"/>
 <path fill="#315d78" d="M-1350 170L-210 113 14 132 112 92 327 194 442 153 608 212 750 182 875 210 1147 114 1355 169 1504 86 1730 191 1964 90 2800 165V400H-1350Z"/>
 ${forest('#254d66',239,15,38)}
 ${forest('#193e56',278,25,67)}
 <path fill="#7aabc4" d="M-1350 221Q-280 299 60 232T650 263Q852 222 1098 247T1554 216T2800 222V400H-1350Z"/>
 <g color="#19475b">${pines([[-64,232,1.8],[37,243,1.3],[88,265,1.75],[162,270,1.1],[277,265,1.3],[348,267,1.65],[412,291,1.1],[581,278,.88],[623,273,.57],[759,262,.61],[790,261,.79],[988,275,1.16],[1034,261,1.71],[1123,266,1.33],[1214,261,1.85],[1300,248,1.3],[1438,266,2]])}</g>
 <path fill="url(#winter-snow)" d="M-1350 230Q-150 289 165 248T658 277C728 273 876 245 1012 272S1390 223 1600 252T2800 250V400H-1350Z"/>
 <path fill="#759eb8" d="M-1350 287Q-105 227 268 277T785 289Q1108 258 1340 302T2800 258V400H-1350Z"/>
 <path fill="url(#winter-snow)" d="M-1350 308Q-180 248 135 309T604 309Q806 265 1070 287T1610 270T2800 280V400H-1350Z"/>
 <path fill="#6791ac" opacity=".75" d="M857 284Q713 305 843 329T774 400H579Q953 363 798 336T848 284Z"/>
 <ellipse cx="906" cy="285" rx="119" ry="8" fill="#709cb6"/>
 <g transform="translate(800 143)">
  <g class="winter-smoke" fill="#d7e9ec"><path d="M133 31c-14 -23 29 -27 9 -45S97 -41 123 -72c-10 32 31 34 35 58s-28 26 -20 45Z"/></g>
  <path fill="#633748" d="M121 23h21v50h-21z"/><path fill="#a15341" d="M121 23h9v50h-9z"/>
  <rect x="118" y="20" width="27" height="7" rx="2" fill="#382a3a"/><rect x="116" y="17" width="31" height="6" rx="3" fill="#edfafc"/>
  <path fill="#4a3040" d="M90 75H185V141H90Z"/>
  <path fill="url(#winter-wood)" d="M7 76L57 27 107 76V141H7Z"/>
  ${repeat(6,i=>`<path stroke="#301b31" opacity=".38" d="M7 ${88+9*i}H185"/>`)}
  <path fill="#202d43" d="M-6 83L56 19 153 32 198 91 113 95 57 37 0 92Z"/>
  <path fill="#6695b3" d="M56 22L148 31 192 85 113 85Z"/>
  <path fill="url(#winter-snow)" d="M-7 78L48 19Q55 12 67 16L147 23Q155 24 160 31L197 78Q202 88 189 86Q154 81 125 86Q113 88 107 82L56 34 0 86Q-14 91 -7 78Z"/>
  <path fill="#effbff" d="M-6 77L48 19Q55 12 67 16L147 23 65 23Q56 21 50 27Z"/>
  <path fill="#19364e" d="M42 95h29v46H42z"/><path fill="url(#winter-glass)" d="M46 99h21v42H46z"/>
  ${use('pane',14,99)}${use('pane',79,99)}${use('pane',119,100)}${use('pane',154,100)}
  <circle cx="56" cy="66" r="12" fill="#482838"/><circle cx="56" cy="66" r="9" fill="url(#winter-glass)"/>
  <path stroke="#ad5429" stroke-width="2" d="M47 66h18m-9 -9v18"/>
  <path stroke="#5b3c43" stroke-width="3" d="M37 143h39m-44 4h49"/>
  <path stroke="#e3f7ff" stroke-width="3" stroke-linecap="round" d="M3 139h34m40 0h110"/>
  <g class="winter-lights">${repeat(11,i=>light(6+i*10,86-49*(1-Math.abs(5-i)/5),1.55))}${repeat(8,i=>light(115+i*10,91+3*Math.sin(i*.4),1.6))}</g>
  <ellipse cx="56" cy="148" rx="54" ry="14" fill="url(#winter-light)"/>
 </g>
 <g color="#10364a">${pines([[386,316,1.91],[441,323,1.21],[516,313,2.03],[587,314,.89],[1020,333,1.49],[1087,314,1.91],[1130,329,1.14]])}</g>
 <g transform="translate(516 313)">
  <path fill="#ffda7e" d="M0 -244 4 -234 15 -234 6 -227 9 -216 0 -223 -9 -216 -6 -227 -15 -234 -4 -234Z"/>
  ${light(0,-230,5)}
  ${repeat(4,i=>{
   const w=23+i*12,y=-174+i*42;
   return `<path fill="none" stroke="#ffce7e" stroke-width="1.2" d="M-${w} ${y}q${w} 33 ${2*w} -6"/><g class="winter-lights">${repeat(6+i*3,j=>{
    const t=j/(5+i*3);
    return light(Math.round(w*(2*t-1)),Math.round(y+66*t*(1-t)-6*t*t),2.3);
   })}</g>`;
  })}
 </g>
 <ellipse cx="516" cy="318" rx="100" ry="20" fill="url(#winter-light)" opacity=".5"/>
 <path fill="#b7d6e4" d="M-1350 331Q56 298 295 336T621 329Q386 409 72 365L-1350 400ZM915 336Q1145 301 1432 312T2800 307V400H1270Z"/>
 <path fill="#173d55" d="M-1350 291Q-20 232 225 321T650 406H-1350ZM788 404Q1056 352 1217 312T1704 305T2800 284V400Z"/>
 <g color="#0b293c">${pines([[12,351,2.95],[114,335,2.26],[214,355,2.95],[293,357,1.8],[348,393,1.16],[1119,397,1.29],[1187,389,2.16],[1273,370,3.13],[1345,342,1.82],[1462,342,2.94]])}</g>
 </svg>`;
};
