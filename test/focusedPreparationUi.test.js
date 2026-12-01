import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/renderer/refinements.js',import.meta.url),'utf8');
const functionStart = source.indexOf('async function prepareBoostPlayerFilters(');
const nextFunction = source.indexOf('\nfunction ',functionStart);
const prepare = source.slice(functionStart,nextFunction);

test('Team Boost mounts its player filters without animation frames and ignores a detached view', async () => {
  for (const changeView of [false,true]) {
    const parent = {};
    const scope = {isConnected:true,closest:()=>parent};
    const preview = {disabled:false};
    const settings = {players:[{value:'19',label:'Jordan Jones'}]};
    let release;
    let removed = false;
    const mounted = [];
    const state = {page:'team-boost',activeSave:{path:'DYNASTY-TEST'}};
    const context = vm.createContext({
      state,
      document:{getElementById:id=>id==='boost-positions'?scope:preview},
      showPlayerFilterLoading:()=>({remove(){removed=true;}}),
      setTimeout:callback=>{release=callback;},
      installExtraScope:(id,prepared)=>mounted.push([id,prepared]),
    });
    vm.runInContext(prepare,context);
    const operation = context.prepareBoostPlayerFilters(settings);
    assert.equal(preview.disabled,true);
    if (changeView) {
      state.page='home';
      scope.isConnected=false;
    }
    release();
    await operation;
    if (changeView) assert.deepEqual(mounted,[]);
    else {
      assert.deepEqual(mounted,[['boost',settings]]);
      assert.equal(removed,true);
      assert.equal(preview.disabled,false);
    }
  }
});
