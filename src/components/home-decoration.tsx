type Motif = "lashes" | "nail" | "polish" | "heart" | "sparkle" | "particle";

const paths: Record<Motif, string> = {
  lashes: "M5 13 Q16 23 27 13 M7 15 L4 19 M11 18 L9 23 M16 19 L16 25 M21 18 L23 23 M25 15 L28 19",
  nail: "M11 26 L10 12 C10 3 22 3 22 12 L21 26 M10 14 Q16 17 22 14 M12 10 Q16 6 20 10",
  polish: "M12 3 H20 V12 H12 Z M11 12 H21 Q24 12 24 16 V26 Q24 29 21 29 H11 Q8 29 8 26 V16 Q8 12 11 12 Z M11 18 V25",
  heart: "M16 26 C12 22 5 18 5 12 C5 5 13 4 16 10 C19 4 27 5 27 12 C27 18 20 22 16 26 Z",
  sparkle: "M16 3 Q17 14 29 16 Q17 18 16 29 Q14 18 3 16 Q14 14 16 3 Z",
  particle: "M18 16 A2 2 0 1 1 14 16 A2 2 0 1 1 18 16 Z",
};

const motifs: Motif[] = ["lashes", "heart", "polish", "sparkle", "nail", "sparkle", "heart", "lashes", "particle", "polish", "heart", "particle"];

/** Presentation only: no state, listeners, assets, or interaction. */
export function HomeDecoration() {
  return (
    <div className="home-decoration" aria-hidden="true">
      {motifs.map((motif, index) => (
        <svg key={`${motif}-${index}`} className={`home-decoration__motif home-decoration__motif--${motif}`} viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round" focusable="false">
          <path d={paths[motif]} />
        </svg>
      ))}
      <svg className="home-decoration__line home-decoration__line--top" viewBox="0 0 400 120" fill="none" focusable="false">
        <path d="M0 0 Q190 95 400 120" />
      </svg>
      <svg className="home-decoration__line home-decoration__line--bottom" viewBox="0 0 400 120" fill="none" focusable="false">
        <path d="M0 0 Q210 15 400 120" />
      </svg>
    </div>
  );
}