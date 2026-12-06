const PRIMARY_ANGLES = [0, 72, 144, 216, 288] as const;
const SECONDARY_ANGLES = [36, 108, 180, 252, 324] as const;

const PRIMARY_RAY = "M 11.15 10.2 Q 11.42 6.8 10.96 2.4 A 1.04 1.04 0 0 1 13.04 2.4 Q 12.58 6.8 12.85 10.2 Z";
const SECONDARY_RAY = "M 11.25 10.2 Q 11.46 7.5 11.10 4.45 A 0.90 0.90 0 0 1 12.90 4.45 Q 12.54 7.5 12.75 10.2 Z";

/**
 * Fluffy cloud-like Ovis sheep-wool tuft with a plush front fleece layer and a trailing
 * translucent back layer that bounce and billow elastically on the GPU compositor.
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
        <circle cx="6.4" cy="14.3" r="3.9" />
        <circle cx="10.2" cy="8.9" r="4.5" />
        <circle cx="15.8" cy="9.7" r="4.1" />
        <circle cx="18.0" cy="14.3" r="3.6" />
      </g>
      <g className="work-wool-front">
        <circle cx="7.3" cy="14.5" r="3.7" opacity="0.94" />
        <circle cx="10.6" cy="10.1" r="4.3" />
        <circle cx="15.3" cy="10.8" r="3.85" opacity="0.96" />
        <circle cx="17.3" cy="14.6" r="3.4" opacity="0.92" />
        <circle cx="12.4" cy="15.2" r="3.9" />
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
