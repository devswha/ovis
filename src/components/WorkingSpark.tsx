const PRIMARY_ANGLES = [0, 72, 144, 216, 288] as const;
const SECONDARY_ANGLES = [36, 108, 180, 252, 324] as const;

const PRIMARY_RAY = "M 11.15 10.2 Q 11.42 6.8 10.96 2.4 A 1.04 1.04 0 0 1 13.04 2.4 Q 12.58 6.8 12.85 10.2 Z";
const SECONDARY_RAY = "M 11.25 10.2 Q 11.46 7.5 11.10 4.45 A 0.90 0.90 0 0 1 12.90 4.45 Q 12.54 7.5 12.75 10.2 Z";

const WOOL_FRONT_PUFFS: readonly (readonly [number, number])[] = [
  [12, 6.1],
  [17.11, 9.05],
  [17.11, 14.95],
  [12, 17.9],
  [6.89, 14.95],
  [6.89, 9.05],
];

const WOOL_BACK_PUFFS: readonly (readonly [number, number])[] = [
  [15.15, 6.54],
  [18.3, 12],
  [15.15, 17.46],
  [8.85, 17.46],
  [5.7, 12],
  [8.85, 6.54],
];

/**
 * Fluffy Ovis sheep-wool puff with two offset 6-fold scalloped fleece layers (60 deg symmetry)
 * that softly counter-turn and counter-breathe on the GPU compositor without loop jumps.
 */
export function WorkingWool({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <g className="work-wool-back">
        {WOOL_BACK_PUFFS.map(([cx, cy], index) => (
          <circle key={`b-${index}`} cx={cx} cy={cy} r="3.75" />
        ))}
      </g>
      <g className="work-wool-front">
        {WOOL_FRONT_PUFFS.map(([cx, cy], index) => (
          <circle key={`f-${index}`} cx={cx} cy={cy} r="3.85" opacity="0.9" />
        ))}
        <circle cx="12" cy="12" r="5.1" />
      </g>
    </svg>
  );
}

/**
 * Sculpted 10-ray organic sunburst with 5-fold rotational symmetry (72 deg),
 * allowing seamless GPU-compositor turn-and-breathe motion without loop jumps.
 */
export function WorkingSpark({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="2.75" />
      {PRIMARY_ANGLES.map((angle) => (
        <path key={`p-${angle}`} d={PRIMARY_RAY} transform={angle === 0 ? undefined : `rotate(${angle} 12 12)`} />
      ))}
      {SECONDARY_ANGLES.map((angle) => (
        <path key={`s-${angle}`} d={SECONDARY_RAY} transform={`rotate(${angle} 12 12)`} />
      ))}
    </svg>
  );
}

/** Renders the CSS-selected working indicator glyph (Wool by default, Spark on the spark preset). */
export function WorkingMark({ prefix }: { prefix: "work-block" | "chat-activity" }) {
  return (
    <>
      <WorkingWool className={`${prefix}-wool`} />
      <WorkingSpark className={`${prefix}-spark`} />
    </>
  );
}
