/** The Mafia game's name and saved-game key (kept in their own module so screens can use them without loading the game). */
export const MAFIA_NAME = 'Midnight Mafia';

export const MAFIA_SAVE_KEY = 'betcha_mafia_host_state';

/** Clears the host's saved game (after leaving it for good). */
export function forgetMafiaGame() {
  try {
    localStorage.removeItem(MAFIA_SAVE_KEY);
  } catch {
    /* storage unavailable */
  }
}
