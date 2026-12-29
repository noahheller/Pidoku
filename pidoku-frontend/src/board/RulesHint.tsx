import { PI_DIGITS, type Rules } from '../game/rules';

/** The rules in a line: which digits every row, column and box holds, and which appear twice. */
export function RulesHint({ rules }: { rules: Rules }) {
  const repeated = rules.digits.filter((d) => rules.frequency[d] > 1);
  return (
    <p className="text-sm text-base-content/60">
      Every row, column and box holds the first {rules.size} digits of π: {PI_DIGITS.slice(0, rules.size).join(' ')}.
      {repeated.length > 0 && (
        <>
          {' '}
          <strong>{repeated.join(' and ')}</strong> appear{repeated.length === 1 ? 's' : ''} twice.
        </>
      )}
    </p>
  );
}
