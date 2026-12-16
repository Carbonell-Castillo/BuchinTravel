import {
  BedDouble,
  Luggage,
  Toilet,
  Coffee,
  Palette,
  IdCard,
  Landmark,
  type LucideIcon,
  MapPin,
  Martini,
  Plane,
  ShieldCheck,
  ShoppingBag,
  CarTaxiFront,
  Ticket,
  TrainFront,
  Trees,
  UtensilsCrossed,
  FileText,
  Gift,
  Wallet,
} from "lucide-react";
import type { Category, DocCategory, ExpenseCategory } from "./types";

/* ------------------------- Colores de usuario ------------------------- */

export const USER_COLORS: Record<string, { bg: string; text: string; ring: string; hex: string }> = {
  coral: { bg: "bg-orange-500", text: "text-orange-600", ring: "ring-orange-200", hex: "#f97316" },
  ocean: { bg: "bg-blue-600", text: "text-blue-600", ring: "ring-blue-200", hex: "#2563eb" },
  lime: { bg: "bg-lime-600", text: "text-lime-700", ring: "ring-lime-200", hex: "#65a30d" },
  violet: { bg: "bg-violet-600", text: "text-violet-600", ring: "ring-violet-200", hex: "#7c3aed" },
  amber: { bg: "bg-amber-500", text: "text-amber-600", ring: "ring-amber-200", hex: "#f59e0b" },
  rose: { bg: "bg-rose-500", text: "text-rose-600", ring: "ring-rose-200", hex: "#f43f5e" },
  teal: { bg: "bg-teal-600", text: "text-teal-700", ring: "ring-teal-200", hex: "#0d9488" },
  sky: { bg: "bg-sky-500", text: "text-sky-600", ring: "ring-sky-200", hex: "#0ea5e9" },
};

export const userColor = (c: string | null | undefined) => USER_COLORS[c ?? ""] ?? USER_COLORS.coral;

/* --------------------------- Portadas de viaje -------------------------- */

export const COVERS: Record<string, { label: string; css: string }> = {
  sunset: { label: "Atardecer", css: "linear-gradient(135deg,#ff7a55 0%,#f95d35 35%,#c026d3 100%)" },
  ocean: { label: "Océano", css: "linear-gradient(135deg,#06b6d4 0%,#2563eb 55%,#1e1b4b 100%)" },
  jungle: { label: "Selva", css: "linear-gradient(135deg,#a3e635 0%,#16a34a 45%,#064e3b 100%)" },
  desert: { label: "Desierto", css: "linear-gradient(135deg,#fde68a 0%,#f59e0b 45%,#9a3412 100%)" },
  sakura: { label: "Sakura", css: "linear-gradient(135deg,#fbcfe8 0%,#f472b6 45%,#7e22ce 100%)" },
  aurora: { label: "Aurora", css: "linear-gradient(135deg,#5eead4 0%,#6366f1 55%,#0f172a 100%)" },
  night: { label: "Noche", css: "linear-gradient(135deg,#334155 0%,#1e293b 50%,#020617 100%)" },
  tropic: { label: "Trópico", css: "linear-gradient(135deg,#fef08a 0%,#2dd4bf 50%,#0e7490 100%)" },
};

export const coverCss = (c: string | null | undefined) => (COVERS[c ?? ""] ?? COVERS.sunset).css;

/* ------------------------------ Categorías ------------------------------ */

export const CATEGORIES: Record<Category, { label: string; icon: LucideIcon; color: string; soft: string }> = {
  food: { label: "Comida", icon: UtensilsCrossed, color: "#f97316", soft: "bg-orange-50 text-orange-700" },
  cafe: { label: "Café", icon: Coffee, color: "#a16207", soft: "bg-amber-50 text-amber-800" },
  bar: { label: "Bar y noche", icon: Martini, color: "#c026d3", soft: "bg-fuchsia-50 text-fuchsia-700" },
  sight: { label: "Atracción", icon: Landmark, color: "#2563eb", soft: "bg-blue-50 text-blue-700" },
  museum: { label: "Museo", icon: Palette, color: "#7c3aed", soft: "bg-violet-50 text-violet-700" },
  nature: { label: "Naturaleza", icon: Trees, color: "#16a34a", soft: "bg-green-50 text-green-700" },
  shopping: { label: "Compras", icon: ShoppingBag, color: "#db2777", soft: "bg-pink-50 text-pink-700" },
  tour: { label: "Tour / entrada", icon: Ticket, color: "#0d9488", soft: "bg-teal-50 text-teal-700" },
  transport: { label: "Transporte", icon: TrainFront, color: "#475569", soft: "bg-slate-100 text-slate-700" },
  luggage: { label: "Maletas", icon: Luggage, color: "#b45309", soft: "bg-amber-50 text-amber-800" },
  restroom: { label: "Baño", icon: Toilet, color: "#0891b2", soft: "bg-cyan-50 text-cyan-700" },
  other: { label: "Otro", icon: MapPin, color: "#64748b", soft: "bg-slate-100 text-slate-700" },
};

export const PLACE_CATEGORY_ORDER: Category[] = ["food", "cafe", "bar", "sight", "museum", "nature", "shopping", "tour", "transport", "luggage", "restroom", "other"];

export const DOC_CATEGORIES: Record<DocCategory, { label: string; icon: LucideIcon }> = {
  flight: { label: "Vuelo", icon: Plane },
  lodging: { label: "Hospedaje", icon: BedDouble },
  entry: { label: "Entrada", icon: Ticket },
  transport: { label: "Transporte", icon: TrainFront },
  insurance: { label: "Seguro", icon: ShieldCheck },
  id: { label: "Identificación", icon: IdCard },
  other: { label: "Otro", icon: FileText },
};

export const EXPENSE_CATEGORIES: Record<ExpenseCategory, { label: string; icon: LucideIcon; color: string }> = {
  food: { label: "Comida", icon: UtensilsCrossed, color: "#f47230" },
  lodging: { label: "Hospedaje", icon: BedDouble, color: "#257de0" },
  transport: { label: "Transporte", icon: CarTaxiFront, color: "#6a4ce2" },
  flights: { label: "Vuelos", icon: Plane, color: "#f2a600" },
  activities: { label: "Actividades", icon: Ticket, color: "#00b894" },
  shopping: { label: "Compras", icon: ShoppingBag, color: "#ee7fac" },
  souvenirs: { label: "Souvenirs", icon: Gift, color: "#c2410c" },
  other: { label: "Otro", icon: Wallet, color: "#8a8f98" },
};

export const NOTE_COLORS: Record<string, string> = {
  white: "bg-white",
  yellow: "bg-amber-50",
  pink: "bg-rose-50",
  blue: "bg-sky-50",
  green: "bg-emerald-50",
  purple: "bg-violet-50",
};

export const DEST_COLORS = ["#f95d35", "#2563eb", "#16a34a", "#c026d3", "#f59e0b", "#0d9488", "#db2777", "#7c3aed"];
