import { countryName, COUNTRY_CURRENCY } from "./countries";
import { parseDate } from "./dates";
import { tripDays } from "./trip";
import type { ChecklistItem, TripBundle } from "./types";
import { LIST_ICONS, type LucideIcon } from "./icons";

export type ListKey = ChecklistItem["list"];

export const LISTS: Record<ListKey, { label: string; short: string; icon: LucideIcon; description: string; color: string; gradient: string }> = {
  departure: {
    label: "Antes de salir",
    short: "Salida",
    icon: LIST_ICONS.departure,
    description: "Lo último antes de cerrar la puerta: casa, celular, documentos a la mano.",
    color: "#f95d35",
    gradient: "linear-gradient(135deg,#ff7a55,#e3441c)",
  },
  packing: {
    label: "Equipaje",
    short: "Maleta",
    icon: LIST_ICONS.packing,
    description: "Todo lo que va en la maleta, por secciones y por persona.",
    color: "#2563eb",
    gradient: "linear-gradient(135deg,#38bdf8,#2563eb)",
  },
  todo: {
    label: "Pendientes",
    short: "Pendientes",
    icon: LIST_ICONS.todo,
    description: "Reservas, trámites y cosas por organizar antes del viaje.",
    color: "#0d9488",
    gradient: "linear-gradient(135deg,#5eead4,#0d9488)",
  },
};

export const LIST_ORDER: ListKey[] = ["departure", "packing", "todo"];

export interface TemplateSection {
  section: string;
  items: string[];
}

/** Enchufes por país (los de México son A/B) */
const PLUGS: Record<string, string> = {
  KR: "C/F", CN: "A/C/I", ES: "C/F", FR: "C/E", IT: "C/F/L", DE: "C/F", PT: "C/F", NL: "C/F", GR: "C/F", AT: "C/F", BE: "C/E",
  CH: "C/J", GB: "G", IE: "G", HK: "G", SG: "G", MY: "G", AE: "C/D/G", AU: "I", NZ: "I", AR: "C/I", CL: "C/L", BR: "C/N",
  IN: "C/D/M", ZA: "C/D/M/N", TR: "C/F", MA: "C/E", EG: "C/F", ID: "C/F", IS: "C/F", CZ: "C/E", HU: "C/F", PL: "C/E",
  SE: "C/F", NO: "C/F", DK: "C/F/K", HR: "C/F", IL: "C/H", RU: "C/F", UY: "C/F/I/L",
};
const TEMPERATE_NORTH = ["JP", "KR", "CN", "US", "CA", "ES", "FR", "IT", "DE", "GB", "IE", "NL", "BE", "AT", "CH", "PT", "GR", "CZ", "HU", "PL", "SE", "NO", "DK", "IS", "TR", "HR", "RU"];
const TEMPERATE_SOUTH = ["AR", "CL", "AU", "NZ", "ZA", "UY"];
const WARM = ["TH", "ID", "PH", "VN", "DO", "CR", "CU", "MY", "SG", "EG", "AE", "BR", "CO", "PE", "PR", "JM", "MV"];

function tripFacts(b: TripBundle) {
  const countries = Array.from(new Set(b.destinations.map((d) => d.country_code)));
  const days = Math.max(1, tripDays(b).length || 7);
  const months = new Set(tripDays(b).map((d) => parseDate(d).getMonth() + 1));
  const cold = countries.some(
    (c) => (TEMPERATE_NORTH.includes(c) && [11, 12, 1, 2, 3].some((m) => months.has(m))) || (TEMPERATE_SOUTH.includes(c) && [5, 6, 7, 8, 9].some((m) => months.has(m)))
  );
  const warm = countries.some((c) => WARM.includes(c));
  const currencies = Array.from(new Set(countries.map((c) => COUNTRY_CURRENCY[c]).filter((c) => c && c !== b.trip.currency)));
  const adapters = countries.filter((c) => PLUGS[c]).map((c) => `Adaptador de corriente tipo ${PLUGS[c]} (${countryName(c)})`);
  return { countries, days, cold, warm, currencies, adapters };
}

export function templatesFor(list: ListKey, b: TripBundle): TemplateSection[] {
  const f = tripFacts(b);
  if (list === "departure") {
    return [
      {
        section: "Casa",
        items: [
          "Cerrar llaves del gas y del agua",
          "Desconectar aparatos eléctricos",
          "Sacar la basura",
          "Vaciar el refrigerador de perecederos",
          "Regar las plantas o encargarlas",
          "Dejar listo el cuidado de las mascotas",
          "Cerrar ventanas y puertas con llave",
          "Dejar una llave con alguien de confianza",
        ],
      },
      {
        section: "Celular y apps",
        items: ["Activar roaming o instalar la eSIM", "Descargar mapas sin conexión", "Guardar boletos y reservas en el celular", "Cargar celular y power bank"],
      },
      {
        section: "Trámites",
        items: ["Hacer check-in en línea", "Avisar al banco que vas a viajar", "Confirmar el transporte al aeropuerto"],
      },
      {
        section: "Documentos a la mano",
        items: ["Pasaporte (¡revisa que vaya en la mochila!)", "Pases de abordar", "Tarjetas y algo de efectivo", "Llaves de la casa"],
      },
      {
        section: "Último minuto",
        items: ["Pesar las maletas", "Revisar cajones, cargadores y baño", "Salir con tiempo (3 h antes si es internacional)"],
      },
    ];
  }
  if (list === "packing") {
    return [
      {
        section: "Documentos",
        items: ["Pasaporte", "Copias de documentos (impresas y en el celular)", "Póliza del seguro de viaje", "Licencia de conducir"],
      },
      {
        section: "Dinero",
        items: ["Tarjetas de crédito y débito", f.currencies.length ? `Efectivo en ${f.currencies.join(" y ")}` : "Efectivo", "Cartera"],
      },
      {
        section: "Electrónicos",
        items: ["Cargador del celular", "Power bank", ...f.adapters, "Audífonos", "Cámara y cargador"],
      },
      {
        section: "Ropa",
        items: [
          `Ropa para ${f.days} ${f.days === 1 ? "día" : "días"}`,
          "Ropa interior y calcetines",
          "Pijama",
          "Zapatos cómodos para caminar",
          ...(f.cold ? ["Abrigo, gorro y guantes", "Ropa térmica"] : ["Suéter o chamarra ligera"]),
          ...(f.warm ? ["Traje de baño y sandalias", "Gorra o sombrero"] : []),
        ],
      },
      {
        section: "Higiene",
        items: ["Cepillo y pasta de dientes", "Desodorante", "Shampoo (tamaño viaje)", "Bloqueador solar"],
      },
      {
        section: "Salud",
        items: ["Medicinas personales", "Botiquín básico", "Gel antibacterial", ...(f.warm ? ["Repelente de mosquitos"] : []), "Lentes o lentes de contacto"],
      },
      {
        section: "Para el vuelo",
        items: ["Almohada de viaje", "Botella de agua vacía", "Bolsa transparente para líquidos (100 ml)", "Snacks"],
      },
    ];
  }
  return [
    { section: "Reservas", items: ["Confirmar hospedaje de todas las noches", "Reservar traslado del aeropuerto", "Reservar restaurantes populares"] },
    { section: "Documentos", items: ["Revisar vigencia del pasaporte (6 meses)", "Revisar si se necesita visa o ETA", "Contratar seguro de viaje"] },
    { section: "Dinero", items: ["Cambiar algo de moneda local", "Revisar comisiones de la tarjeta en el extranjero"] },
    { section: "Entradas", items: ["Comprar entradas que se agotan", "Comprar pases de transporte"] },
  ];
}


export const normalizeText = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, "")
    .trim();
