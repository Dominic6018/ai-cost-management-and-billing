import { Instrument_Serif } from "next/font/google";

/** The landing page's display accent: a serif italic, for a word or two. */
export const serif = Instrument_Serif({
  variable: "--font-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});
