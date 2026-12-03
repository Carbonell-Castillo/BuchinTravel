"use client";

import { MotionConfig } from "motion/react";
import { AuthProvider } from "@/lib/auth";
import { ToastProvider } from "./ui/Toast";
import { ConfirmProvider } from "./ui/Confirm";
import { AppBanner } from "./AppBanner";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <ToastProvider>
          <ConfirmProvider>
            <AppBanner />
            {children}
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
    </MotionConfig>
  );
}
