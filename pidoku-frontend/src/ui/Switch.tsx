/** A row of tabs choosing one of a few options. */
export function Switch<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="tablist" aria-label={label} className="tabs tabs-box tabs-sm">
      {options.map(([option, text]) => (
        <button key={option} type="button" role="tab" aria-selected={value === option} className={`tab ${value === option ? 'tab-active' : ''}`} onClick={() => onChange(option)}>
          {text}
        </button>
      ))}
    </div>
  );
}
