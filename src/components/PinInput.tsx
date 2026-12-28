interface PinInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}

export function PinInput({
  label,
  value,
  onChange,
  placeholder,
  hint,
  autoFocus,
  disabled,
}: PinInputProps) {
  return (
    <label className="ui-field">
      <span className="ui-label">{label}</span>
      <input
        className="ui-input ui-input--mono"
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={autoFocus}
        inputMode="numeric"
        maxLength={63}
        disabled={disabled}
      />
      {hint && <span className="ui-hint">{hint}</span>}
    </label>
  );
}
