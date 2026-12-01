import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const renderer=fs.readFileSync(new URL('../src/renderer/renderer.js',import.meta.url),'utf8'),operations=fs.readFileSync(new URL('../src/renderer/operations.js',import.meta.url),'utf8');
const home=renderer.slice(renderer.indexOf('function homeIsPreseason()'),renderer.indexOf('function toolHeader('));
const projections=operations.slice(operations.indexOf('function seasonLinesSaveIdentity('));
function fixture(weekType,active=true){
 const state={activeSave:active?{exists:true,path:'test-save',fingerprint:'current-save',schema:{supported:true}}:null,homeContext:{season:{weekType,week:0}},page:'home'};
 const context=vm.createContext({state,homeHero:()=>'<hero/>',homeWorkflow:()=>'<workflow/>',homeQuickTools:()=>'<quick/>',homeRecentActivity:()=>'<recent/>',homeMatchupLines:()=>'<lines/>'});vm.runInContext(home,context);return {state,context};
}
test('Home offers the preseason workflow through disclosure and omits matchup lines in preseason',()=>{
 const {context}=fixture('PreSeason'),html=vm.runInContext('homePage()',context);assert.match(html,/<details[^>]*>[\s\S]*?<workflow\/>[\s\S]*?<\/details>/);assert.ok(!html.includes('<recent/>'));assert.ok(!html.includes('<lines/>'));
});
test('Home keeps matchup lines outside preseason and omits quick tools and recent activity',()=>{
 for(const weekType of ['RegularSeason','PostSeason',null]){const {context}=fixture(weekType),html=vm.runInContext('homePage()',context);assert.ok(!html.includes('<workflow/>'));assert.ok(html.includes('<lines/>'));assert.ok(!html.includes('<quick/>'));assert.ok(!html.includes('<recent/>'));}
 const {context}=fixture('PreSeason',false);assert.ok(!vm.runInContext('homePage()',context).includes('<workflow/>'),'No-save Home does not claim preseason');
});
test('Preseason and Play Now rosters do not request unavailable matchup projections',async()=>{
 for (const [weekType,fileKind] of [['PreSeason','dynasty'],['RegularSeason','roster']]) {
  const {context,state}=fixture(weekType);let requests=0;
  state.homeContext.fileKind=fileKind;
  context.window={cfbToolkit:{homeLines:async()=>{requests++;return {};}}};
  vm.runInContext(projections,context);
  await vm.runInContext('ensureHomeLines()',context);
  assert.equal(requests,0);
 }
});

function pendingLines(){
 let resolve,reject,draws=0;
 const state={activeSave:{path:'same',fingerprint:'first-version',schema:{supported:true}},homeContext:{fileKind:'dynasty',season:{weekType:'RegularSeason',week:1}},page:'home',seasonLinesRequest:1};
 const panel={set innerHTML(_value){draws++;}};
 const content={querySelector:()=>panel,innerHTML:'loading pane'};
 const context=vm.createContext({state,content,saveSettingsNeedRefresh:null,homeIsPreseason:()=>false,
  readableError:error=>error,notableWeekMatchups:()=>[],bindTeamLogoFallbacks:()=>{},window:{cfbToolkit:{homeLines:()=>new Promise((yes,no)=>{resolve=yes;reject=no;})}}});
 vm.runInContext(projections,context);
 return {state,content,pending:vm.runInContext('ensureHomeLines()',context),resolve:()=>resolve({rows:['old']}),reject:()=>reject(Error('old error')),draws:()=>draws,context};
}
test('old matchup success or failure cannot affect a replacement save at the same path',async()=>{
 for(const failure of [false,true]){
  const f=pendingLines();
  f.state.activeSave.fingerprint='second-version';
  vm.runInContext('resetSeasonLinesState()',f.context);
  f.state.homeLinesLoading=true;
  failure?f.reject():f.resolve();
  await f.pending;
  assert.equal(f.state.seasonLines,null);
  assert.equal(f.state.seasonLinesError,null);
  assert.equal(f.state.homeLinesLoading,true);
  assert.equal(f.draws(),1);
 }
});
test('matchup completion cannot replace the save-loading pane',async()=>{
 const f=pendingLines();f.state.saveLoading=true;f.resolve();await f.pending;assert.equal(f.content.innerHTML,'loading pane');assert.equal(f.draws(),1);
});

test('cached projections belong to the verified contents and are cleared when the save refreshes',async()=>{
 const f=pendingLines();f.resolve();await f.pending;
 assert.equal(f.state.seasonLines.rows[0],'old');
 assert.ok(vm.runInContext('currentSeasonLines()',f.context));
 f.state.activeSave.fingerprint='second-version';
 assert.equal(vm.runInContext('currentSeasonLines()',f.context),null);
 vm.runInContext('resetSeasonLinesState()',f.context);
 assert.equal(f.state.seasonLines,null);
 assert.equal(f.state.seasonLinesSave,null);
});
