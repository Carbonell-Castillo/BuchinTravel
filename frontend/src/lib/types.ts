export type Role = "owner" | "editor" | "viewer";

export interface User {
  id: number;
  name: string;
  email: string;
  color: string;
}

export interface Member extends User {
  role: Role;
  joined_at: string;
}

export interface Trip {
  id: number;
  owner_id: number;
  name: string;
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  cover: string | null;
  /** null = foto automática del destino · "none" = solo color · URL = foto elegida */
  cover_photo: string | null;
  emoji: string | null;
  currency: string;
  /** Presupuesto total en la moneda principal (MySQL DECIMAL llega como texto) */
  budget?: number | string | null;
  /** Presupuesto por día en la moneda principal */
  daily_budget?: number | string | null;
  /** Presupuesto por persona (JSON {"7":{"total":500,"daily":50}}); null = presupuesto del grupo */
  member_budgets?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TripSummary extends Trip {
  role: Role;
  members: Member[];
  destinations: { country_code: string; city: string | null }[];
  counts: { flights: number; places: number; activities: number };
}

interface Row {
  id: number;
  trip_id: number;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface Destination extends Row {
  country_code: string;
  city: string | null;
  start_date: string | null;
  end_date: string | null;
  color: string | null;
  notes: string | null;
  sort_order: number;
}

export interface Flight extends Row {
  airline: string | null;
  flight_number: string | null;
  from_code: string;
  from_city: string | null;
  to_code: string;
  to_city: string | null;
  depart_at: string;
  arrive_at: string | null;
  terminal: string | null;
  gate: string | null;
  seats: string | null;
  booking_ref: string | null;
  baggage: string | null;
  notes: string | null;
}

export type TrainMode = "train" | "highspeed" | "bus" | "ferry" | "other";

/** Tren, bus o ferry entre ciudades (o a un lugar) */
export interface Train extends Row {
  mode: TrainMode;
  operator: string | null;
  number: string | null;
  from_station: string;
  from_city: string | null;
  from_lat: number | null;
  from_lng: number | null;
  to_station: string;
  to_city: string | null;
  to_lat: number | null;
  to_lng: number | null;
  depart_at: string;
  arrive_at: string | null;
  platform: string | null;
  car: string | null;
  seats: string | null;
  seat_class: string | null;
  booking_ref: string | null;
  notes: string | null;
}

export interface Lodging extends Row {
  destination_id: number | null;
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  check_in: string | null;
  check_out: string | null;
  confirmation: string | null;
  phone: string | null;
  url: string | null;
  cost: number | null;
  notes: string | null;
}

export type Category =
  | "food"
  | "cafe"
  | "bar"
  | "sight"
  | "museum"
  | "nature"
  | "shopping"
  | "tour"
  | "transport"
  | "luggage"
  | "restroom"
  | "other";

export interface Place extends Row {
  destination_id: number | null;
  name: string;
  category: Category;
  address: string | null;
  lat: number | null;
  lng: number | null;
  url: string | null;
  price_level: number | null;
  must_go: boolean;
  visited: boolean;
  rating: number | null;
  notes: string | null;
}

export interface Activity extends Row {
  day: string;
  start_time: string | null;
  end_time: string | null;
  title: string;
  category: Category;
  place_id: number | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  cost: number | null;
  done: boolean;
  notes: string | null;
  /** Guía de cómo llegar (JSON de RouteGuide, ver lib/route.ts) */
  route?: string | null;
}

/** Boleto de una persona en un vuelo o tren (asiento, coche y su propio archivo) */
export interface Pass extends Row {
  flight_id: number | null;
  train_id: number | null;
  member_id: number | null;
  name: string | null;
  seat: string | null;
  car: string | null;
  seat_class: string | null;
  ticket_number: string | null;
  booking_ref: string | null;
  notes: string | null;
}

export type TravelDocKind = "passport" | "visa" | "id_card" | "insurance" | "license" | "vaccine" | "other";

/** Documento importante de una persona (o de todos): pasaporte, visa, seguro… */
export interface TravelDoc extends Row {
  member_id: number | null;
  kind: TravelDocKind;
  title: string | null;
  number: string | null;
  issuer: string | null;
  valid_from: string | null;
  expires_on: string | null;
  phone: string | null;
  notes: string | null;
}

export type DocCategory = "flight" | "lodging" | "entry" | "transport" | "insurance" | "id" | "other";
export type EntityType = "flights" | "trains" | "passes" | "travel_docs" | "lodgings" | "places" | "activities" | "destinations";

export interface TripDocument {
  id: number;
  trip_id: number;
  category: DocCategory;
  label: string;
  entity_type: EntityType | null;
  entity_id: number | null;
  original_name: string;
  mime: string;
  size_bytes: number;
  uploaded_by: number | null;
  created_at: string;
}

export interface Note extends Row {
  title: string | null;
  content: string | null;
  color: string | null;
  pinned: boolean;
}

export interface ChecklistItem extends Row {
  list: "departure" | "packing" | "todo";
  section: string | null;
  /** Pendiente para un día concreto del viaje (YYYY-MM-DD) */
  day?: string | null;
  text: string;
  done: boolean;
  assigned_to: number | null;
  sort_order: number;
}

export type ExpenseCategory = "food" | "lodging" | "transport" | "flights" | "activities" | "shopping" | "souvenirs" | "other";

export interface Expense extends Row {
  title: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  spent_on: string | null;
  paid_by: number | null;
  shared: boolean;
  /** Cómo se divide (JSON, ver lib/expenses.ts); null = partes iguales entre todos */
  split?: string | null;
  notes: string | null;
}

export interface LogEntry {
  id: number;
  user_id: number | null;
  user_name: string | null;
  user_color: string | null;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  summary: string;
  created_at: string;
}

export interface Invite {
  id: number;
  code: string;
  role: "editor" | "viewer";
  created_at: string;
  expires_at: string;
}

export interface TripBundle {
  trip: Trip;
  role: Role;
  members: Member[];
  max_members: number;
  destinations: Destination[];
  flights: Flight[];
  /** Puede faltar si la API aún no se actualiza */
  trains: Train[];
  /** Boletos por persona (puede faltar si la API aún no se actualiza) */
  passes: Pass[];
  /** Documentos importantes (puede faltar si la API aún no se actualiza) */
  travel_docs: TravelDoc[];
  lodgings: Lodging[];
  places: Place[];
  activities: Activity[];
  notes: Note[];
  checklist: ChecklistItem[];
  expenses: Expense[];
  documents: TripDocument[];
  activity: LogEntry[];
  invites: Invite[];
}

/** Nombre del recurso en la API genérica (resource.php?type=) */
export type ResourceType =
  | "destinations"
  | "flights"
  | "trains"
  | "passes"
  | "travel_docs"
  | "lodgings"
  | "places"
  | "activities"
  | "notes"
  | "checklist"
  | "expenses";
