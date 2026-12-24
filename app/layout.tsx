import type { Metadata } from "next";
import "@fontsource/im-fell-english/400.css";
import "@fontsource/im-fell-english/400-italic.css";
import "@fontsource/im-fell-english-sc/400.css";
import "@fontsource/unifrakturmaguntia/400.css";
import "./globals.css";
import { ProjectProvider } from "@/lib/project/ProjectStore";
import { ThemeProvider } from "@/lib/ui/ThemeContext";
import { PageMessages } from "@/components/Messages";

export const metadata: Metadata = {
  title: "ShakesScriptScissors",
  description: "Interactively cut Shakespeare scripts for production",
  icons: {
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>✂</text></svg>",
  },
};

/** Sets the saved theme before the first picture, or a dark page would start white. The same rule as in ThemeContext.tsx. */
const SET_THEME = `(() => {
  let theme = null;
  try { theme = localStorage.getItem("sss_theme"); } catch {}
  const isAuto = theme !== "light" && theme !== "dark" && theme !== "1602";
  const { classList } = document.documentElement;
  classList.toggle("dark", theme === "dark" || (isAuto && matchMedia("(prefers-color-scheme: dark)").matches));
  classList.toggle("renaissance", theme === "1602");
})()`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SET_THEME }} />
      </head>
      <body className="min-h-screen font-sans bg-white dark:bg-stone-950 dark:text-stone-100">
        <ThemeProvider>
          <ProjectProvider>
            {children}
            <PageMessages />
          </ProjectProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
