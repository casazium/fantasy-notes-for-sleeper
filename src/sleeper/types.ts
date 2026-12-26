/**
 * Sleeper API responses, as far as the plugin reads them. Every field is optional: responses are
 * untrusted JSON. Fields marked * in PROPOSAL.md are undocumented and may be missing even when Sleeper
 * is working normally; the others are checked by tests/live.test.ts.
 */

/** `GET /state/nfl`. Seasons are strings such as "2026". */
export interface NflState {
  season?: string;
  league_season?: string;
  league_create_season?: string;
  week?: number;
  season_type?: string;
}

/** `GET /user/{username}`. */
export interface SleeperUser {
  user_id?: string;
  username?: string;
  display_name?: string;
}

/** `GET /league/{league_id}` and each entry of the user's leagues list. */
export interface League {
  league_id?: string;
  name?: string;
  season?: string;
  /** "nfl", or another sport Sleeper runs leagues for, which the plugin doesn't support. */
  sport?: string;
  previous_league_id?: string | null;
  roster_positions?: string[] | null;
  scoring_settings?: { rec?: number | null } | null;
  /**
   * All undocumented (*): `playoff_week_start` and `playoff_teams`; `type` (2 is dynasty) and
   * `draft_rounds` (rounds in future drafts), used for future picks.
   */
  settings?: {
    playoff_week_start?: number | null;
    playoff_teams?: number | null;
    type?: number | null;
    draft_rounds?: number | null;
  } | null;
}

export interface RosterSettings {
  wins?: number | null;
  losses?: number | null;
  ties?: number | null;
  fpts?: number | null;
  fpts_decimal?: number | null;
  /** Undocumented in practice (*): missing until the league has scored games. */
  fpts_against?: number | null;
  fpts_against_decimal?: number | null;
}

/** `GET /league/{league_id}/rosters`. `co_owners` and `taxi` are undocumented (*). */
export interface Roster {
  roster_id?: number;
  owner_id?: string | null;
  co_owners?: string[] | null;
  players?: string[] | null;
  starters?: string[] | null;
  reserve?: string[] | null;
  taxi?: string[] | null;
  settings?: RosterSettings | null;
}

/** `GET /league/{league_id}/users`. `metadata.team_name` is missing when the manager set none (*). */
export interface LeagueUser {
  user_id?: string;
  display_name?: string;
  metadata?: { team_name?: string | null } | null;
}

/** `GET /league/{league_id}/matchups/{week}`. */
export interface Matchup {
  roster_id?: number;
  matchup_id?: number | null;
  points?: number | null;
  starters?: string[] | null;
}

/**
 * A pick as a tradeable asset: in a transaction's `draft_picks` and in `GET /league/{league_id}/traded_picks`.
 * `roster_id`, `previous_owner_id` and `owner_id` are all roster IDs.
 */
export interface DraftPick {
  season?: string;
  round?: number;
  /** The roster whose pick it originally was. */
  roster_id?: number;
  previous_owner_id?: number;
  owner_id?: number;
}

export interface BudgetTransfer {
  sender?: number;
  receiver?: number;
  amount?: number;
}

/** `GET /league/{league_id}/transactions/{round}`. `adds` and `drops` map player ID to roster ID. */
export interface Transaction {
  type?: string;
  status?: string;
  created?: number;
  roster_ids?: number[] | null;
  adds?: Record<string, number> | null;
  drops?: Record<string, number> | null;
  draft_picks?: DraftPick[] | null;
  waiver_budget?: BudgetTransfer[] | null;
  settings?: { waiver_bid?: number | null } | null;
}

/** One entry of `GET /players/nfl`, keyed by player ID. */
export interface Player {
  first_name?: string | null;
  last_name?: string | null;
  position?: string | null;
  team?: string | null;
  injury_status?: string | null;
}

/** Each entry of `GET /league/{league_id}/drafts`, most recent first. */
export interface Draft {
  draft_id?: string;
  season?: string;
  /** `snake`, `linear` or `auction`. */
  type?: string;
  /** `pre_draft`, `drafting` or `complete`. */
  status?: string;
  created?: number;
  settings?: { rounds?: number | null; teams?: number | null } | null;
}

/** One entry of `GET /draft/{draft_id}/picks`: a player chosen in a draft. */
export interface DraftSelection {
  player_id?: string;
  /** The roster that made the pick. A string in Sleeper's docs, a number in live responses. */
  roster_id?: number | string | null;
  round?: number;
  draft_slot?: number;
  pick_no?: number;
  is_keeper?: boolean | null;
  /** `amount` is the auction price, undocumented (*). */
  metadata?: {
    first_name?: string | null;
    last_name?: string | null;
    position?: string | null;
    amount?: number | string | null;
  } | null;
}
