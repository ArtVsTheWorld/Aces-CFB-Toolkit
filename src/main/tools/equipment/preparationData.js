import {memoForPreparation} from '../../services/preparationSession.js';
import {buildFcsTeamIndexes,buildRosterPlayerApparel,buildRosterPlayerRows,buildTeamApparel,buildTeamNames} from './shared.js';
import {collectEquipmentDonors} from './core/patcher.js';

export function equipmentSettingsDonors(loaded) {
  return memoForPreparation(loaded.franchise,'equipment-settings-donors',()=>{
    const {players,visuals,teams,rosters,userProtection}=loaded;
    return collectEquipmentDonors(players.records,visuals.records,visuals.header.tableId,{
      excludedPlayerRows:userProtection.blockedPlayerRows,
      rosterRows:buildRosterPlayerRows(players,teams,rosters),
      fcsTeamIndexes:buildFcsTeamIndexes(teams.records),teamNames:buildTeamNames(teams.records),
      teamApparel:buildTeamApparel(teams.records),playerApparel:buildRosterPlayerApparel(players,teams,rosters)
    }).map(({record,visuals,...summary})=>summary);
  });
}
