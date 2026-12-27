/** Something's on its way: `xs` in place of a button's icon, `sm` beside text. */
export function Spinner({ size = 'xs' }: { size?: 'xs' | 'sm' }) {
  return <span className={`loading loading-spinner ${size === 'sm' ? 'loading-sm' : 'loading-xs'}`} aria-hidden="true" />;
}
