const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('./life.js'),'utf8');

test('switching day and plans interrupts only the previous fade and respects motion preferences',()=>{
 const motions=[];
 const context={planDrag:null,reducedMotion:()=>false};
 vm.runInNewContext(source.slice(source.indexOf('let schedulePaneMotion;'),source.indexOf('function returnToSchedulePlans')),context);
 function panel(){
  return {animate(frames){
   assert.ok(frames.every(frame=>Object.keys(frame).join()==='opacity'));
   const motion={cancel(){this.cancelled=true;}};
   motions.push(motion);
   return motion;
  }};
 }
 const day=panel(),plans=panel();
 context.revealSchedulePane(day);
 context.revealSchedulePane(plans);
 assert.equal(motions[0].cancelled,true);
 motions[0].onfinish();
 context.revealSchedulePane(day);
 assert.equal(motions[1].cancelled,true);
 context.reducedMotion=()=>true;
 context.revealSchedulePane(plans);
 assert.equal(motions[2].cancelled,true);
 context.reducedMotion=()=>false;
 context.planDrag={};
 context.revealSchedulePane(day);
 assert.equal(motions.length,3);
});
