/**
 * Íconos de la app (lucide). Sustituyen a los emojis: se ven igual en todos los
 * sistemas, toman el color de cada categoría y escalan sin pixelarse.
 */
import {
  AlarmClock,
  Backpack,
  BedDouble,
  Building2,
  Camera,
  Car,
  Castle,
  Coins,
  Compass,
  CreditCard,
  Croissant,
  DoorOpen,
  Earth,
  FerrisWheel,
  Flower2,
  Gem,
  Heart,
  House,
  IdCard,
  Landmark,
  ListTodo,
  Luggage,
  type LucideIcon,
  Mountain,
  MountainSnow,
  Pill,
  Pin,
  Plane,
  PlugZap,
  Receipt,
  Sailboat,
  Shirt,
  Smartphone,
  Soup,
  SprayCan,
  Sun,
  Tent,
  Ticket,
  TrainFront,
  TreePalm,
  Waves,
  Wine,
} from "lucide-react";

export type { LucideIcon };

/* ---------------------------- Ícono del viaje ---------------------------- */

export const TRIP_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  plane: { icon: Plane, label: "Avión" },
  earth: { icon: Earth, label: "Mundo" },
  palm: { icon: TreePalm, label: "Playa" },
  waves: { icon: Waves, label: "Mar" },
  landmark: { icon: Landmark, label: "Monumentos" },
  castle: { icon: Castle, label: "Castillo" },
  building: { icon: Building2, label: "Ciudad" },
  mountain: { icon: Mountain, label: "Montaña" },
  snow: { icon: MountainSnow, label: "Nieve" },
  sun: { icon: Sun, label: "Sol" },
  tent: { icon: Tent, label: "Aventura" },
  ferris: { icon: FerrisWheel, label: "Diversión" },
  ship: { icon: Sailboat, label: "Crucero" },
  train: { icon: TrainFront, label: "Tren" },
  car: { icon: Car, label: "Carretera" },
  food: { icon: Soup, label: "Comida" },
  croissant: { icon: Croissant, label: "Café" },
  wine: { icon: Wine, label: "Vino" },
  backpack: { icon: Backpack, label: "Mochila" },
  camera: { icon: Camera, label: "Fotos" },
  heart: { icon: Heart, label: "Romántico" },
  gem: { icon: Gem, label: "Luna de miel" },
  flower: { icon: Flower2, label: "Primavera" },
  compass: { icon: Compass, label: "Explorar" },
};

export const TRIP_ICON_KEYS = Object.keys(TRIP_ICONS);

/** Los viajes creados antes guardaban un emoji: se traduce a su ícono. */
const LEGACY_TRIP_EMOJI: Record<string, string> = {
  "✈️": "plane",
  "✈": "plane",
  "🌍": "earth",
  "🌎": "earth",
  "🌏": "earth",
  "🏝️": "palm",
  "🏖️": "palm",
  "🗼": "landmark",
  "🗽": "landmark",
  "🏛️": "landmark",
  "🏯": "castle",
  "🏰": "castle",
  "🏔️": "snow",
  "🌋": "mountain",
  "⛰️": "mountain",
  "🏜️": "sun",
  "🎡": "ferris",
  "🍜": "food",
  "🌮": "food",
  "🥐": "croissant",
  "🍷": "wine",
  "🎒": "backpack",
  "💍": "gem",
  "🌸": "flower",
  "🐘": "compass",
  "🎄": "snow",
  "❄️": "snow",
  "⛷️": "snow",
  "🗺️": "compass",
  "🧭": "compass",
  "🚗": "car",
  "🚆": "train",
  "🛳️": "ship",
  "⛵": "ship",
  "📸": "camera",
  "❤️": "heart",
};

export function tripIconKey(value: string | null | undefined): string {
  const v = (value ?? "").trim();
  if (TRIP_ICONS[v]) return v;
  return LEGACY_TRIP_EMOJI[v] ?? LEGACY_TRIP_EMOJI[v.replace(/️/g, "")] ?? "plane";
}

export const tripIcon = (value: string | null | undefined): LucideIcon => TRIP_ICONS[tripIconKey(value)].icon;

/* ------------------------- Secciones del checklist ----------------------- */

const SECTION_ICONS: [RegExp, LucideIcon][] = [
  [/casa|hogar/, House],
  [/celular|apps|tel/, Smartphone],
  [/tr[aá]mite|banco/, Receipt],
  [/document|pasaporte|visa/, IdCard],
  [/[uú]ltimo|salida/, AlarmClock],
  [/cambio|moneda/, Coins],
  [/dinero|efectivo|pago|tarjeta/, CreditCard],
  [/electr|cargador/, PlugZap],
  [/ropa|zapato/, Shirt],
  [/higiene|aseo/, SprayCan],
  [/salud|medic|botiqu/, Pill],
  [/vuelo|avi[oó]n/, Plane],
  [/reserva|hotel|hospedaje/, BedDouble],
  [/entrada|boleto/, Ticket],
  [/actividad|playa|nieve|deporte/, Backpack],
];

export function sectionIcon(section: string | null | undefined): LucideIcon {
  const s = (section ?? "").toLowerCase();
  return SECTION_ICONS.find(([re]) => re.test(s))?.[1] ?? Pin;
}

export const LIST_ICONS = { departure: DoorOpen, packing: Luggage, todo: ListTodo } as const;
