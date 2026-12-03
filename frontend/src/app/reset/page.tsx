import type { Metadata } from "next";
import { ResetScreen } from "@/components/auth/PasswordScreens";

export const metadata: Metadata = { title: "Nueva contraseña" };

export default function ResetPage() {
  return <ResetScreen />;
}
