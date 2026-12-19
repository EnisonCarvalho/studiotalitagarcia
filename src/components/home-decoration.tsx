import { useFestiveTheme, type FestiveTheme } from "@/lib/festive-theme";

type Motif = "lashes" | "nail" | "polish" | "heart" | "sparkle" | "particle" | "snow" | "star" | "bow" | "ornament";

const paths: Record<Motif, string> = {
  lashes: "M5 13 Q16 23 27 13 M7 15 L4 19 M11 18 L9 23 M16 19 L16 25 M21 18 L23 23 M25 15 L28 19",
  nail: "M11 26 L10 12 C10 3 22 3 22 12 L21 26 M10 14 Q16 17 22 14 M12 10 Q16 6 20 10",
  polish: "M12 3 H20 V12 H12 Z M11 12 H21 Q24 12 24 16 V26 Q24 29 21 29 H11 Q8 29 8 26 V16 Q8 12 11 12 Z M11 18 V25",
  heart: "M16 26 C12 22 5 18 5 12 C5 5 13 4 16 10 C19 4 27 5 27 12 C27 18 20 22 16 26 Z",
  sparkle: "M16 3 Q17 14 29 16 Q17 18 16 29 Q14 18 3 16 Q14 14 16 3 Z",
  particle: "M18 16 A2 2 0 1 1 14 16 A2 2 0 1 1 18 16 Z",
  snow: "M16 3 V29 M5 9 L27 23 M5 23 L27 9 M12 6 L16 10 L20 6 M12 26 L16 22 L20 26 M5 14 L11 13 L10 7 M22 25 L21 19 L27 18 M5 18 L11 19 L10 25 M22 7 L21 13 L27 14",
  star: "M16 3 L20 11 L29 12 L22 19 L24 28 L16 24 L8 28 L10 19 L3 12 L12 11 Z",
  bow: "M16 15 C6 1 1 8 6 17 Q10 21 16 15 C26 1 31 8 26 17 Q22 21 16 15 Z M14 17 L9 28 L14 25 L16 28 L18 17 M18 17 L23 28 L25 24 L29 25 L21 16",
  ornament: "M13 5 H19 V9 H13 Z M16 5 V2 M16 9 A10 10 0 1 1 16 29 A10 10 0 1 1 16 9 M7 17 Q16 23 25 17 M11 13 Q9 16 10 19",
};

const motifs: Motif[] = ["lashes", "heart", "polish", "sparkle", "nail", "sparkle", "heart", "lashes", "particle", "polish", "heart", "particle"];
const christmasMotifs: Motif[] = ["snow", "bow", "star", "ornament", "snow", "sparkle", "snow", "bow", "particle", "star", "ornament", "particle"];

export function ThemedHomeDecoration() {
  const { data } = useFestiveTheme();
  return <HomeDecoration theme={data ?? "original"} />;
}

/** Presentation only: no state, listeners, assets, or interaction. */
export function HomeDecoration({ theme = "original" }: { theme?: FestiveTheme }) {
  return (
    <div className={`home-decoration${theme === "christmas" ? " home-decoration--christmas" : ""}`} data-testid="home-decoration" data-theme={theme} aria-hidden="true">
      {(theme === "christmas" ? christmasMotifs : motifs).map((motif, index) => (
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
      {theme === "christmas" && <svg className="home-decoration__lights" viewBox="0 0 1200 45" preserveAspectRatio="none" fill="none" focusable="false">
        <path d="M0 5 Q150 40 300 5 Q450 40 600 5 Q750 40 900 5 Q1050 40 1200 5" />
        {[75, 150, 225, 375, 450, 525, 675, 750, 825, 975, 1050, 1125].map((x, index) => <ellipse key={x} cx={x} cy={index % 3 === 1 ? 26 : 22} rx="3" ry="5" style={{ animationDelay: `${index * -0.7}s` }} />)}
      </svg>}
    </div>
  );
}