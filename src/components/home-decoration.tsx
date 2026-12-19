import { useFestiveTheme, type FestiveTheme } from "@/lib/festive-theme";

type Motif = "lashes" | "nail" | "polish" | "heart" | "sparkle" | "particle" | "snow" | "star" | "bow" | "ornament" | "gift" | "candy";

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
  gift: "M5 14 H27 V28 H5 Z M3 10 H29 V15 H3 Z M14 10 H18 V28 H14 Z M16 10 C2 10 7 0 13 5 Z M16 10 C30 10 25 0 19 5 Z",
  candy: "M12 28 V10 C12 0 27 0 27 10 V13 H22 V10 C22 6 17 6 17 10 V28 Z M12 14 L17 17 M12 21 L17 24 M15 5 L19 8 M23 4 L23 8",
};

const motifs: Motif[] = ["lashes", "heart", "polish", "sparkle", "nail", "sparkle", "heart", "lashes", "particle", "polish", "heart", "particle"];
const christmasMotifs: Motif[] = ["ornament", "gift", "star", "candy", "snow", "sparkle", "snow", "bow", "particle", "star", "ornament", "particle"];

export function ChristmasHat() {
  return <svg className="christmas-hat" viewBox="0 0 64 48" aria-hidden="true" focusable="false">
    <path className="christmas-hat__cloth" d="M10 31 Q14 10 32 5 Q49 0 55 20 L48 22 Q44 12 37 15 Q38 23 45 31 Z" />
    <path className="christmas-hat__fold" d="M32 10 Q25 18 25 27" fill="none" />
    <path className="christmas-hat__trim" d="M9 29 Q27 25 46 29 Q50 33 46 37 Q27 33 9 37 Q5 33 9 29 Z" />
    <circle className="christmas-hat__trim" cx="53" cy="24" r="6" />
  </svg>;
}

export function ChristmasLights() {
  return <svg className="home-decoration__lights" viewBox="0 0 1200 45" preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false">
    <path d="M0 5 Q150 40 300 5 Q450 40 600 5 Q750 40 900 5 Q1050 40 1200 5" />
    {[75, 150, 225, 375, 450, 525, 675, 750, 825, 975, 1050, 1125].map((x, index) => <ellipse key={x} cx={x} cy={index % 3 === 1 ? 26 : 22} rx="3" ry="5" style={{ animationDelay: `${index * -0.7}s` }} />)}
  </svg>;
}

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
          {theme === "christmas" && motif === "gift" && <path d="M14 10 H18 V28 H14 Z M3 12 H29 M16 10 C2 10 7 0 13 5 Z M16 10 C30 10 25 0 19 5 Z" className="home-decoration__ribbon" />}
          {theme === "christmas" && motif === "ornament" && <path d="M11 13 Q8 17 10 20" className="home-decoration__shine" fill="none" />}
        </svg>
      ))}
      <svg className="home-decoration__line home-decoration__line--top" viewBox="0 0 400 120" fill="none" focusable="false">
        <path d="M0 0 Q190 95 400 120" />
      </svg>
      <svg className="home-decoration__line home-decoration__line--bottom" viewBox="0 0 400 120" fill="none" focusable="false">
        <path d="M0 0 Q210 15 400 120" />
      </svg>
      {theme === "christmas" && ["left", "right"].map(side => <svg key={side} className={`home-decoration__pine home-decoration__pine--${side}`} viewBox="0 0 160 110" fill="none" focusable="false">
        <g className="home-decoration__pine-needles" strokeLinecap="round">
          <path className="home-decoration__pine-stem" d="M-5 6 Q55 12 141 50 M-4 8 Q20 43 36 96" />
          {Array.from({ length: 16 }, (_, i) => {
            const x = 7 + i * 8;
            const y = 9 + i * 2.5;
            const length = 18 - i * 0.55;
            return <path key={i} d={`M${x} ${y} q-6 -5 -10 -${length} M${x} ${y} q-7 8 -${length} 10 M${x + 3} ${y + 1} q0 -9 -4 -${length - 2} M${x + 3} ${y + 1} q-3 10 -${length - 3} 15`} />;
          })}
          {Array.from({ length: 9 }, (_, i) => <path key={i} d={`M${4 + i * 3.5} ${20 + i * 8} q-9 0 -18 -6 m18 6 q8 -3 11 -14`} />)}
        </g>
        <g className="home-decoration__pine-berries"><circle cx="28" cy="24" r="3.5" /><circle cx="35" cy="27" r="3" /><circle cx="29" cy="31" r="3" /></g>
      </svg>)}
    </div>
  );
}