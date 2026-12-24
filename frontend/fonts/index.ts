import localFont from "next/font/local";

export const geometricSans = localFont({
  src: "./dm-sans-latin.woff2",
  weight: "300 700",
  style: "normal",
  display: "swap",
  variable: "--font-geometric-sans",
});

export const jetbrainsMono = localFont({
  src: "./jetbrains-mono-latin.woff2",
  weight: "400 700",
  style: "normal",
  display: "swap",
  variable: "--font-jetbrains-mono",
});
