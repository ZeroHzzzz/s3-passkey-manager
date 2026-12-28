export function DeviceIllustration() {
  return (
    <svg
      className="device-art"
      viewBox="0 0 160 210"
      role="img"
      aria-label="ESP32-S3 SuperMini 安全密钥示意图"
    >
      <ellipse className="device-art__shadow" cx="80" cy="194" rx="44" ry="8" />
      <rect className="device-art__body" x="46" y="26" width="68" height="150" rx="13" />
      <rect className="device-art__cutout" x="64" y="14" width="32" height="15" rx="5" />
      <rect className="device-art__plate" x="56" y="38" width="48" height="126" rx="8" />

      <circle className="device-art__accent" cx="80" cy="86" r="12" />
      <circle className="device-art__cutout" cx="80" cy="86" r="5" />
      <path className="device-art__accent" d="M80 91v18l-4 4h8l-4-4z" />

      <line className="device-art__line" x1="62" y1="124" x2="98" y2="124" />
      <line className="device-art__line" x1="62" y1="131" x2="88" y2="131" />
      <line className="device-art__line" x1="62" y1="138" x2="94" y2="138" />

      <circle className="device-art__cutout" cx="80" cy="160" r="4" />
      <text className="device-art__text" x="80" y="46" textAnchor="middle">
        S3
      </text>
      <text className="device-art__text" x="80" y="150" textAnchor="middle">
        PICO FIDO
      </text>
    </svg>
  );
}
