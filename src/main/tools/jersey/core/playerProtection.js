import {isOriginalEaPlayer} from '../../../services/originalEaPlayers.js';
export function isProtectedPlayer(player) {
    return Boolean(player?.userNumberLocked || player?.historicalJerseyLocked) || isOriginalEaPlayer(player) && !player?.eaRenumberAllowed;
}

