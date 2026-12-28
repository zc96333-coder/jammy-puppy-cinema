const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require.resolve('./life.js'),'utf8');
function definition(name){
 const start=source.indexOf('function '+name+'(');
 assert.ok(start>=0);
 return source.slice(start,source.indexOf('\n}',start)+2);
}

test('board transitions interrupt in place and respect reduced motion and unchanged columns',()=>{
 let starts=0,cancels=0;
 const grid={dataset:{layout:'1'}};
 const card={get offsetWidth(){return grid.dataset.layout==='1'?300:150;},
  animate(){starts++;return {cancel(){cancels++;}};}};
 grid.firstElementChild=card;
 grid.children=[card];
 const context={boardMotions:new WeakMap(),creationEase:'ease',reducedMotion:()=>false};
 vm.runInNewContext(definition('changeBoardLayout'),context);
 context.changeBoardLayout(grid,'2');
 context.changeBoardLayout(grid,'1');
 assert.equal(starts,2);
 assert.equal(cancels,1);
 context.reducedMotion=()=>true;
 context.changeBoardLayout(grid,'2');
 context.reducedMotion=()=>false;
 context.changeBoardLayout(grid,'auto');
 assert.equal(starts,2);
 assert.equal(grid.firstElementChild,card);
});

test('library filters preserve scroll and draft, typing skips animation',()=>{
 let starts=0,table={scrollTop:40,scrollLeft:23};
 const results={querySelector:()=>table,set innerHTML(value){
  table={querySelector:()=>({animate(){starts++;}})};
 }};
 const toggle={};
 const nodes={'#library-results':results,'#library-refinement-toggle':toggle};
 const context={$:key=>nodes[key],page:'movie',creationEase:'ease',libraryRows:()=>({entries:[],col:[]}),
  libraryResults:()=>'',libraryFilterLabel:()=>'筛选',librarySearch:'星',reducedMotion:()=>false};
 vm.runInNewContext(definition('refreshLibraryResults')+definition('searchLibrary'),context);
 context.refreshLibraryResults();
 assert.equal(context.librarySearch,'星');
 assert.equal(toggle.innerHTML,'筛选');
 context.searchLibrary({value:'星海'});
 assert.equal(context.librarySearch,'星海');
 assert.equal(starts,1);
 assert.equal(table.scrollTop,40);
 assert.equal(table.scrollLeft,23);
});
