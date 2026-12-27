"use client";

import { AuthProvider } from "@redshirt-sports/auth/provider";
import { Toaster } from "@redshirt-sports/ui/components/toast";
import { ThemeProvider } from "next-themes";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import type { ComponentProps, ReactNode } from "react";

type ThemesProviderProps = ComponentProps<typeof ThemeProvider> & {
  children: ReactNode;
};

function ThemesProvider({ children, ...props }: ThemesProviderProps) {
  return <ThemeProvider {...props}>{children}</ThemeProvider>;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      enableColorScheme
    >
      <AuthProvider>
        <NuqsAdapter>{children}</NuqsAdapter>
        <Toaster />
      </AuthProvider>
    </ThemesProvider>
  );
}
