import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { SettingsStore, validateTeamAccent } from '../src/main/services/settings.js';
import { teamBackgroundColor } from '../src/main/services/teamColors.js';

test('team accent defaults on and retains an explicit choice separately from manual color', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-team-accent-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'settings.json');
  const settings = new SettingsStore(file);
  assert.equal(settings.load().useTeamAccent, true);
  settings.update({useTeamAccent:validateTeamAccent(false), accentColor:'#667788'});
  const reopened = new SettingsStore(file).load();
  assert.equal(reopened.useTeamAccent, false);
  assert.equal(reopened.accentColor, '#667788');
  assert.throws(() => validateTeamAccent('false'));
});

test('team colors gain 25% HSL saturation and leave gray and saturated colors intact', () => {
  const variables = new Map();
  let team = { name: 'Example', primaryColor:'#667788' };
  const context = vm.createContext({ activeArtworkTeam:() => team,
    document:{documentElement:{dataset:{theme:'light'},style:{
      setProperty:(key,value)=>variables.set(key,value), removeProperty:key=>variables.delete(key),
    }},getElementById:()=>null} });
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/accent.js', import.meta.url), 'utf8'), context);
  assert.equal(context.saturatedTeamColor('#667788'),'#62778c');
  assert.equal(context.saturatedTeamColor('#ff3300'),'#ff3300');
  assert.equal(context.saturatedTeamColor('#808080'),'#808080');
  assert.equal(context.teamAccentColor({}), '#62778c');
  context.applyAccentColor({accentColor:'#44bb44'});
  const active = variables.get('--action');
  context.applyAccentColor({useTeamAccent:false,accentColor:'#44bb44'});
  assert.notEqual(variables.get('--action'),active);
  team = null;
  assert.equal(context.teamAccentColor({}), null);
  assert.equal(teamBackgroundColor({TEAM_BACKGROUNDCOLORR:102,TEAM_BACKGROUNDCOLORG:119,TEAM_BACKGROUNDCOLORB:136}), '#667788');
  assert.equal(teamBackgroundColor({}), null);
});
