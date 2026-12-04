import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import pages from '../src/shared/previewPages.cjs';
import review from '../src/shared/realPlayersReview.cjs';
import { ReviewSnapshots } from '../src/main/services/reviewSnapshots.js';

test('Real Players selects every eligible slot by default and preserves manually chosen alternatives', () => {
  const rows = [
    {id:'higher',slot:'replacement-1',available:true,action:'replace',overall:90},
    {id:'recommended',slot:'replacement-1',available:true,action:'replace',overall:88,recommended:true},
    {id:'unavailable',slot:'replacement-2',available:false,overall:95},
    {id:'ratings',slot:'ratings-1',available:true,action:'ratings'},
    {id:'protect',slot:'protect-1',available:true,action:'protect'}
  ];
  const lookup = new Map(rows.map(row => [row.id,row]));
  const additions = chosen => review.eligibleAdditions(rows,new Set(chosen),lookup).map(row => row.id);
  assert.deepEqual(additions([]),['recommended','ratings','protect']);
  assert.deepEqual(additions(['higher']),['ratings','protect']);
  assert.deepEqual(additions(['higher','ratings','protect']),[]);
});

test('History passes every Real Players row to the same search, team filter and Overall sort as Live Preview', t => {
  const root = path.resolve(os.tmpdir());
  const directory = fs.mkdtempSync(path.join(root, 'toolkit-review-parity-'));
  t.after(() => {
    if (path.dirname(path.resolve(directory)) !== root || !path.basename(directory).startsWith('toolkit-review-parity-')) throw Error('Unexpected test path');
    fs.rmSync(directory,{recursive:true,force:true});
  });
  const rows = Array.from({length:1500}, (_, i) => ({id:String(i), slot:String(i), player:`Player ${i}`,
    team:i%2?'Texas':'LSU', position:'WR', action:'ratings', available:true, overall:50+i%30}));
  rows[1397]={...rows[1397],player:'Arch Manning',position:'QB',overall:89,previousOverall:91,
    ratingChanges:[{field:'PlayerType',before:'QB_FieldGeneral',after:'QB_Scrambler'}]};
  const snapshots = new ReviewSnapshots(directory), id = randomUUID();
  snapshots.save(id,{resultKind:'real-players',mode:'preview',details:{totalPreviewRows:rows.length}},rows);
  const loaded=snapshots.get(id);
  assert.equal(loaded.result.details.changes.length,1000);
  const reopened=pages.savedReviewRows('real-players',loaded.rows);
  assert.equal(reopened.changes.length,1500);
  assert.equal(reopened.previewPage,null);
  const filters={query:'Arch Manning',team:'Texas',sort:'overall-desc',action:'ratings'};
  const live=review.filterRows(rows,filters);
  assert.equal(live[0].id,'1397');
  assert.deepEqual(review.filterRows(reopened.changes,filters),live);
  const texas={...filters,query:''};
  assert.deepEqual(review.filterRows(reopened.changes,texas).slice(100,150),review.filterRows(rows,texas).slice(100,150));
  assert.equal(pages.savedReviewRows('automatic-force-win',rows).changes.length,1500);
  assert.equal(pages.savedReviewRows('commentary-id',rows,{query:'Arch Manning'}).changes[0].id,'1397');
});

test('Real Players bulk actions use the matching set across pages and preserve unrelated selections', () => {
  const texas=Array.from({length:72},(_,i)=>({id:`texas-${i}`,slot:`texas-${i}`,team:'Texas',player:`Texas player ${i}`,action:'ratings',available:true}));
  const lsu={id:'lsu',slot:'lsu',team:'LSU',player:'LSU player',action:'ratings',available:true};
  const manual={id:'manual',slot:'occupied',team:'LSU',action:'replace',available:true};
  const collision={id:'recommended-collision',slot:'occupied',team:'LSU',action:'replace',available:true,recommended:true};
  const recommended={id:'recommended',slot:'free',team:'Texas',action:'replace',available:true,recommended:true};
  const outside={id:'outside',slot:'another',team:'LSU',action:'replace',available:true,recommended:true};
  const rows=[...texas,lsu,manual,collision,recommended,outside];
  const byId=new Map(rows.map(row=>[row.id,row])), chosen=new Set([lsu.id,manual.id]);
  const matches=review.filterRows(rows,{team:'Texas'});
  const ratings=review.ratingScope(matches);
  assert.equal(ratings.length,72);
  review.toggleRatings(chosen,ratings);
  assert.equal(chosen.size,74);
  assert.ok(chosen.has(texas[71].id));
  review.toggleRatings(chosen,ratings);
  assert.deepEqual([...chosen],[lsu.id,manual.id]);
  assert.deepEqual(review.recommendedAdditions(matches,chosen,byId),[recommended]);
  assert.deepEqual(review.recommendedAdditions(rows,chosen,byId),[recommended,outside]);
  for(const row of review.recommendedAdditions(matches,chosen,byId)) chosen.add(row.id);
  assert.deepEqual(review.selectedCounts(chosen,byId),{replace:2,ratings:1,protect:0});
  review.toggleRatings(chosen,review.ratingScope(rows));
  assert.deepEqual(review.selectedCounts(chosen,byId),{replace:2,ratings:73,protect:0});
});

test('real-player replacements stay out of automatic selection and can replace a colliding rating choice', () => {
  const replacement = {id:'real',slot:'10',available:true,action:'replace',replacementKind:'real-player',recommended:true};
  const rating = {id:'rating',slot:'10',available:true,action:'ratings'};
  const fictional = {id:'fictional',slot:'11',available:true,action:'replace',replacementKind:'out-of-position',recommended:true};
  const rows = [replacement,rating,fictional], byId = new Map(rows.map(row=>[row.id,row]));
  const chosen = new Set();
  assert.deepEqual(review.filterRows(rows,{action:'real-replace'}),[replacement]);
  assert.deepEqual(review.filterRows(rows,{action:'replace'}),[replacement,fictional]);
  assert.deepEqual(review.eligibleAdditions(rows,chosen,byId),[fictional,rating]);
  assert.deepEqual(review.recommendedAdditions(rows,chosen,byId),[fictional]);
  chosen.add(rating.id);
  review.selectRow(chosen,byId,replacement,true);
  assert.deepEqual([...chosen],['real']);
  review.toggleRatings(chosen,[rating.id],byId);
  assert.deepEqual([...chosen],['real']);
  review.selectRow(chosen,byId,replacement,false);
  assert.equal(chosen.size,0);
});
