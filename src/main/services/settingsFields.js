// Read-only settings catalogs. Preview/Apply loaders retain full records.
export const PLAYER_PICKER_FIELDS=Object.freeze(['FirstName','LastName','TeamIndex','Position','SchoolYear','RedshirtStatus','OverallRating','IsNIL','PLYR_ASSETNAME','CharacterVisuals','PresentationId']);
export const ACTIVE_PLAYER_SETTINGS_FIELDS=Object.freeze([...PLAYER_PICKER_FIELDS,
  'JerseyNum','CharacterBodyType','Age','RecruitingDealbreaker','IdealRecruitingPitch','PLYR_COMMENT','PlayerType','SpeedRating']);
