import type { Metadata } from "next";
import { ForgotScreen } from "@/components/auth/PasswordScreens";

export const metadata: Metadata = { title: "Recuperar contraseña" };

export default function ForgotPage() {
  return <ForgotScreen />;
}
