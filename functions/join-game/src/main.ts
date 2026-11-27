import { sanitizeName, type JoinGameResponse } from '@shared/index.js';
import { fail } from '../../lib/errors.js';
import { defineFunction } from '../../lib/runtime.js';
import {
  boardsRevealed,
  gamePermissions,
  inTransaction,
  loadGame,
  requireGameId,
  revealBoards,
  slotOf,
  stageGameUpdate,
  withRetries,
} from '../../lib/store.js';

/**
 * `{ gameId, name?, preview? }`
 * - appelant déjà joueur → renvoie sa place (rechargement, autre onglet) ;
 * - `preview: true` → infos publiques minimales d'une partie en attente (pseudo de l'hôte), sans la rejoindre ;
 * - sinon → devient joueur 2 si la place est libre, `GAME_FULL` sinon.
 */
export default defineFunction<JoinGameResponse>('join-game', async ({ userId, body, db, log }) => {
  const gameId = requireGameId(body);
  const preview = body.preview === true;

  return withRetries(async () => {
    const game = await loadGame(db, gameId);
    const slot = slotOf(game, userId);

    if (slot) {
      // Filet de sécurité : si la révélation de fin de partie a échoué, on la rejoue ici.
      if ((game.status === 'finished' || game.status === 'abandoned') && !(await boardsRevealed(db, game))) {
        await revealBoards(db, game, log);
      }
      return { joined: true, gameId, slot, status: game.status };
    }

    // Un tiers n'apprend rien d'une partie qui n'est plus en attente.
    if (game.player2Id || game.status !== 'waiting') fail('GAME_FULL', 'Cette partie est complète');

    if (preview) return { joined: false, gameId, hostName: game.player1Name, status: 'waiting' };

    const name = sanitizeName(body.name) ?? fail('INVALID_NAME', 'Pseudo invalide (2 à 20 caractères)');
    await inTransaction(db, (tx) =>
      stageGameUpdate(
        db,
        tx,
        game,
        { player2Id: userId, player2Name: name, status: 'placing' },
        gamePermissions(game.player1Id, userId),
      ),
    );
    log(`${userId} a rejoint ${gameId}`);
    return { joined: true, gameId, slot: 2, status: 'placing' };
  });
});
