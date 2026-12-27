const test=require('node:test'),assert=require('node:assert/strict');
const {recapData}=require('./recap.js');
const base={works:[{id:'a',kind:'movie',title:'剧集'},{id:'b',deleted:true}],person:'puppy',demands:[],personPoster:(_,p,n)=>({url:p+n})};
const event={state:'done',kind:'movie',date:'2026-03-01',title:'剧集',workId:'a',episode:1,participants:3};
test('recap selects completed records by year, excludes removed items and uses per-episode art',()=>{
 const events=[event,{...event,episode:2},{...event,deleted:true},{...event,state:'plan'},{...event,date:'2025-03-01'},{...event,workId:'b'}];
 const d=recapData({...base,events},'2026');
 assert.equal(d.days,1);assert.equal(d.months[2].length,2);
 assert.equal(d.together,2);assert.equal(d.ranked.length,1);assert.equal(d.ranked[0].art,'puppy2');
 assert.equal(recapData({...base,events},'2024').done.length,0);
});
test('recap respects blind reviews and keeps visible unscored notes',()=>{
 const reviews={puppy:{note:'只写了感想'},jammy:{hidden:true,note:'私密',score:10}};
 const d=recapData({...base,events:[{...event,reviews}]},'2026');
 assert.deepEqual(d.grades,[[],[]]);assert.equal(d.paired.length,0);
 assert.equal(d.reviews[0].pair[0].note,'只写了感想');assert.deepEqual(d.reviews[0].pair[1],{});
});
test('recap compares only visible scores on the same viewing and keeps zero scores',()=>{
 const events=[[0,7],[9,9],[10,null]].map(([a,b],i)=>({...event,episode:i+1,reviews:{puppy:{score:a},jammy:{score:b}}}));
 const d=recapData({...base,events},'2026');
 assert.equal(d.paired.length,2);assert.equal(d.best.pair[0].score,9);assert.equal(d.split.pair[0].score,0);
});
