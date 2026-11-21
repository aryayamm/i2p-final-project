export function CampusIllustration() {
  return (
    <svg className="campus-illustration" viewBox="0 0 560 380" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="campus-grid" width="32" height="32" patternUnits="userSpaceOnUse">
          <path d="M32 0H0V32" stroke="var(--primary-tint)" opacity=".15" />
        </pattern>
        <g id="bicycle-wheel">
          <circle r="62" fill="var(--surface)" stroke="var(--text)" strokeWidth="9" />
          <g stroke="var(--primary)" strokeWidth="2">
            <path d="M0-57V57M-57 0H57M-40-40l80 80M-40 40l80-80M-22-53l44 106M-53-22l106 44M-53 22L53-22M-22 53L22-53" />
          </g>
          <circle r="8" fill="var(--text)" />
        </g>
      </defs>
      <rect width="560" height="380" fill="var(--primary-dark)" />
      <rect width="560" height="380" fill="url(#campus-grid)" />
      <circle cx="393" cy="116" r="82" fill="var(--star)" />
      <path d="M0 276l91-47 62 27 80-70 53 30 71-71 69 58 86-46 48 25v198H0Z" fill="var(--primary)" />
      <path d="M0 326h560" stroke="var(--primary-tint)" strokeWidth="2" />
      <use href="#bicycle-wheel" x="159" y="255" />
      <use href="#bicycle-wheel" x="392" y="255" />
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d="m159 255 53-96 44 96Zm53-96 116 12-72 84m72-84 64 84" stroke="var(--text)" strokeWidth="15" />
        <path d="m159 255 53-96 44 96Zm53-96 116 12-72 84m72-84 64 84" stroke="var(--accent)" strokeWidth="9" />
        <path d="m212 159-10-25m126 37-13-51h28" stroke="var(--surface)" strokeWidth="7" />
        <path d="M182 132h36m118-13h13" stroke="var(--text)" strokeWidth="11" />
        <circle cx="256" cy="255" r="11" fill="var(--primary-dark)" stroke="var(--surface)" strokeWidth="3" />
        <path d="m256 255 15 16h11" stroke="var(--text)" strokeWidth="5" />
      </g>
      <g transform="rotate(-5 393 156)">
        <path d="m351 116-9-25 58-8 8 32" fill="var(--accent)" stroke="var(--text)" strokeWidth="3" />
        <path d="m367 119 3-36 51 4-3 36" fill="var(--primary-tint)" stroke="var(--text)" strokeWidth="3" />
        <path d="m338 112 11 60h75l16-60Z" fill="var(--background)" stroke="var(--text)" strokeWidth="4" />
        <image href="/logo-navbar.png" x="356" y="115" width="62" height="54" />
      </g>
    </svg>
  );
}
