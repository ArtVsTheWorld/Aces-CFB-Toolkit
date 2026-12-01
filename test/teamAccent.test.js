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

test('new profiles start in Dark and an existing Light choice persists', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfb-theme-default-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'settings.json');
  const settings = new SettingsStore(file);
  assert.equal(settings.load().theme, 'dark');
  fs.writeFileSync(file, JSON.stringify({textSize:'large'}));
  assert.equal(settings.load().theme, 'dark');
  settings.update({theme:'light'});
  assert.equal(new SettingsStore(file).load().theme, 'light');
});

test('team colors gain up to 50% HSL saturation and leave gray and saturated colors intact', () => {
  const variables = new Map();
  let team = { name: 'Example', primaryColor:'#667788' };
  const context = vm.createContext({ activeArtworkTeam:() => team,
    document:{documentElement:{dataset:{theme:'light'},style:{
      setProperty:(key,value)=>variables.set(key,value), removeProperty:key=>variables.delete(key),
    }},getElementById:()=>null} });
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/accent.js', import.meta.url), 'utf8'), context);
  assert.equal(context.saturatedTeamColor('#667788'),'#5e7791');
  assert.equal(context.saturatedTeamColor('#ff3300'),'#ff3300');
  assert.equal(context.saturatedTeamColor('#808080'),'#808080');
  assert.equal(context.teamAccentColor({}), '#5e7791');
  context.applyAccentColor({accentColor:'#44bb44'});
  const active = variables.get('--action');
  context.applyAccentColor({useTeamAccent:false,accentColor:'#44bb44'});
  assert.notEqual(variables.get('--action'),active);
  team = null;
  assert.equal(context.teamAccentColor({}), null);
  assert.equal(teamBackgroundColor({TEAM_BACKGROUNDCOLORR:102,TEAM_BACKGROUNDCOLORG:119,TEAM_BACKGROUNDCOLORB:136}), '#667788');
  assert.equal(teamBackgroundColor({}), null);
});

test('team contrast adjustments keep saturation and readable labels in both themes', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(new URL('../src/renderer/accent.js', import.meta.url), 'utf8'), context);
  const channels = css => css.match(/\d+/g).map(Number);
  const hex = color => [1,3,5].map(index => parseInt(color.slice(index,index+2),16));
  const saturation = rgb => (Math.max(...rgb)-Math.min(...rgb)) /
    (255-Math.abs(Math.max(...rgb)+Math.min(...rgb)-255));
  const teamPurple = context.saturatedTeamColor('#592d82');
  const darkPurple = context.accentPalette(teamPurple,true,null,true);
  assert.ok(saturation(channels(darkPurple['--action'])) >= saturation(hex(teamPurple)) - .015);
  assert.ok(saturation(channels(darkPurple['--action'])) > saturation([161,129,190]) + .2);
  for (const dark of [false,true]) for (const base of [null,'#888080']) {
    const background = channels(context.mainPalette(base,dark)['--surface-3']);
    for (const primary of ['#592d82','#bb0000','#ffca08','#17582c','#13274f','#818181','#ffffff','#000000']) {
      const palette = context.accentPalette(context.saturatedTeamColor(primary),dark,base,true);
      const action = channels(palette['--action']), hover = channels(palette['--action-2']);
      const ink = hex(palette['--action-ink']);
      assert.ok(context.accentContrast(action,background) >= 4.5, primary);
      assert.ok(context.accentContrast(action,ink) >= 4.5, primary);
      assert.ok(context.accentContrast(hover,ink) >= 4.5, primary);
    }
  }
});
