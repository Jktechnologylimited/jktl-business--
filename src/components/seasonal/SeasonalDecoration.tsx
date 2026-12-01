import type { Season } from "@/lib/seasonal-appearance";
import styles from "./SeasonalDecoration.module.css";

/** Original decorative SVG artwork; the existing logo and accessible name stay intact. */
export function SeasonalDecoration({ season }: { season: Season }) {
  if (season === "off") return null;
  return (
    <svg viewBox="0 0 64 48" className={`${styles.decoration} ${styles[season]}`} aria-hidden="true" focusable="false" data-seasonal-decoration={season}>
      {season === "christmas" ? <>
        <path d="M10 35C15 25 17 9 31 7c10-1 18 6 21 16l-7 3c-3-7-6-10-9-9 1 6 5 13 8 19Z" fill="#b92735" stroke="#8f1b2b" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M18 30c3-11 6-17 12-19-4 7-5 14-5 21" fill="#dd4750" opacity=".75" />
        <path d="M10 32c9-2 24-2 34 2 2 1 1 9-1 10-9-4-24-4-34-2-2-1-1-9 1-10Z" fill="#fff7e8" stroke="#ddcfb7" strokeWidth="1.2" />
        <path d="M11 38c9-2 22-1 31 2" fill="none" stroke="#e9dcc7" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="51" cy="25" r="6.5" fill="#fff7e8" stroke="#ddcfb7" strokeWidth="1.2" />
        <circle cx="49" cy="23" r="2" fill="#fffdf7" />
      </> : <>
        <path d="M27 31c-1 8-7 12-13 9C8 38 8 31 12 23c4-7 8-9 11-6 3 2 5 8 4 14Z" fill="#c8dfce" stroke="#567b69" strokeWidth="1.2" />
        <path d="m11 28 5 2 4-3 6 3M11 34l5 2 4-3 6 3" fill="none" stroke="#fdf8ea" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M45 26c1 8-3 14-10 14s-10-6-9-14c1-9 5-16 10-16 4 0 8 7 9 16Z" fill="#efc4c9" stroke="#aa707a" strokeWidth="1.2" />
        <path d="M28 26c5 3 11 3 15 0M28 32c5 3 10 3 15 0" fill="none" stroke="#fff7e8" strokeWidth="2.5" />
        <circle cx="35" cy="20" r="1.7" fill="#fff7e8" />
        <path d="m48 9 1.5 3.5L53 14l-3.5 1.5L48 19l-1.5-3.5L43 14l3.5-1.5Z" fill="#c9a84c" />
      </>}
    </svg>
  );
}
