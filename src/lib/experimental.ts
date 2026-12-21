export const EXPERIMENTAL_PREFERENCE_KEY = 'experimental';

export type ExperimentalFeatures = {
  diecastBoard: boolean;
};

export const DEFAULT_EXPERIMENTAL_FEATURES: ExperimentalFeatures = {
  diecastBoard: false
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Safely parse the JSON value stored in `user_preferences` under key `experimental`.
 * Unknown keys and invalid shapes fall back to all features disabled.
 */
export function parseExperimentalPreferences(raw: unknown): ExperimentalFeatures {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_EXPERIMENTAL_FEATURES };
  }
  return {
    diecastBoard: raw.diecastBoard === true
  };
}

/**
 * Validate a partial PUT payload for `/api/preferences/experimental`.
 * Returns `null` if the payload is not a plain object or lacks a valid boolean flag.
 */
export function parseExperimentalPatch(raw: unknown): Partial<ExperimentalFeatures> | null {
  if (!isPlainObject(raw)) {
    return null;
  }
  const patch: Partial<ExperimentalFeatures> = {};
  if ('diecastBoard' in raw) {
    if (typeof raw.diecastBoard !== 'boolean') {
      return null;
    }
    patch.diecastBoard = raw.diecastBoard;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export function mergeExperimentalFeatures(
  current: ExperimentalFeatures,
  patch: Partial<ExperimentalFeatures>
): ExperimentalFeatures {
  return {
    diecastBoard: typeof patch.diecastBoard === 'boolean' ? patch.diecastBoard : current.diecastBoard
  };
}
