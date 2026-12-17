/**
 * CardVibe's card listing fields (Console listing fields) that the app treats specially.
 */

export const CONDITION_KEY = 'condition';
export const CONDITION_GRADED = 'graded';
// Shown, and saved, only for a card whose condition is "Graded"
export const GRADED_FIELD_KEYS = ['grading_company', 'grade', 'certification_number'];

/**
 * Whether a listing field applies to a card with this condition.
 *
 * @param {string} key listing field key
 * @param {string} [condition] the card's condition option
 * @returns {boolean}
 */
export const isFieldForCondition = (key, condition) =>
  !GRADED_FIELD_KEYS.includes(key) || condition === CONDITION_GRADED;
