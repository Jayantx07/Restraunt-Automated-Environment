import type { Metadata, Viewport } from "next";
import { geometricSans, jetbrainsMono } from "@/frontend/fonts";
import { MotionProvider } from "@/frontend/components/ui/MotionProvider";
import "@/frontend/styles/globals.css";

export const metadata: Metadata = {
  title: "Smart Dining OS",
  description:
    "Table QR ordering, waiter table confirmation, and counter KOT print system.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f7f7",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geometricSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#F7F7F7] font-sans text-[#1E1E1E] selection:bg-[#F55905]/15 selection:text-[#1E1E1E]">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
