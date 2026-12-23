import type { Metadata } from "next";
import "@fontsource/im-fell-english/400.css";
import "@fontsource/im-fell-english/400-italic.css";
import "@fontsource/im-fell-english-sc/400.css";
import "@fontsource/unifrakturmaguntia/400.css";
import "./globals.css";
import { ProjectProvider } from "@/lib/project/ProjectStore";
import { ThemeProvider } from "@/lib/ui/ThemeContext";
import UnsavedNotice from "@/components/UnsavedNotice";

export const metadata: Metadata = {
  title: "ShakesScriptScissors",
  description: "Interactively cut Shakespeare scripts for production",
  icons: {
    icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>✂</text></svg>",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen font-sans bg-white dark:bg-stone-950 dark:text-stone-100">
        <ThemeProvider>
          <ProjectProvider>
            {children}
            <UnsavedNotice />
          </ProjectProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
