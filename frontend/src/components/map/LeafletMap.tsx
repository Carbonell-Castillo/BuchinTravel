"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef } from "react";
import { Circle, CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { ArrowUpRight, LocateFixed, MapPin, Scan, type LucideIcon } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MapMarker } from "./types";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** SVG de cada ícono, generado una sola vez */
const svgCache = new Map<LucideIcon, string>();
function iconSvg(icon: LucideIcon) {
  let svg = svgCache.get(icon);
  if (!svg) {
    svg = renderToStaticMarkup(createElement(icon, { size: 18, color: "#fff", strokeWidth: 2.3 }));
    svgCache.set(icon, svg);
  }
  return svg;
}

function pinIcon(m: Pick<MapMarker, "icon" | "color" | "num">, active = false) {
  return L.divIcon({
    className: `bt-pin${active ? " is-active" : ""}`,
    html: `<div style="background:${escapeHtml(m.color)}"><span>${iconSvg(m.icon)}</span>${
      m.num != null ? `<b class="bt-pin-num">${m.num}</b>` : ""
    }</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 46],
    popupAnchor: [0, -42],
  });
}

/** Encuadra todos los puntos (o centra en el único que haya) */
function fitAll(map: L.Map, markers: MapMarker[], extra?: [number, number][]) {
  const pts: [number, number][] = [...markers.map((m) => [m.lat, m.lng] as [number, number]), ...(extra ?? [])];
  if (pts.length === 0) return;
  if (pts.length === 1) map.setView(pts[0], 14, { animate: true });
  else map.fitBounds(L.latLngBounds(pts), { padding: [48, 48], maxZoom: 15, animate: true });
}

function FitBounds({ markers, extra }: { markers: MapMarker[]; extra?: [number, number][] }) {
  const map = useMap();
  const key = markers.map((m) => `${m.id}:${m.lat}:${m.lng}`).join("|");
  useEffect(() => {
    fitAll(map, markers, extra);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

/** Botones sobre el mapa: "Centrar" (vuelve a encuadrar todo) y, si se pide, "Mi ubicación" */
function MapButtons({ markers, extra, me, showMe, className }: { markers: MapMarker[]; extra?: [number, number][]; me?: MeOnMap | null; showMe: boolean; className: string }) {
  const map = useMap();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Que tocar los botones no arrastre ni haga zoom en el mapa
    if (box.current) {
      L.DomEvent.disableClickPropagation(box.current);
      L.DomEvent.disableScrollPropagation(box.current);
    }
  }, []);
  if (!markers.length && !(extra?.length) && !(showMe && me)) return null;
  const btn = "grid h-10 w-10 place-items-center rounded-2xl bg-white text-ink-700 shadow-soft ring-1 ring-ink-900/10 transition hover:bg-sand-50 hover:text-brand-600 active:scale-95";
  return (
    <div ref={box} className={`absolute z-[500] flex flex-col gap-2 ${className}`}>
      {showMe && me ? (
        <button type="button" className={btn} onClick={() => map.flyTo([me.lat, me.lng], Math.max(map.getZoom(), 16), { duration: 0.8 })} aria-label="Ir a mi ubicación" title="Mi ubicación">
          <LocateFixed className="h-4.5 w-4.5" />
        </button>
      ) : null}
      {markers.length || extra?.length ? (
        <button type="button" className={btn} onClick={() => fitAll(map, markers, extra)} aria-label="Centrar el mapa" title="Centrar el mapa">
          <Scan className="h-4.5 w-4.5" />
        </button>
      ) : null}
    </div>
  );
}

/** Recalcula el tamaño cuando el contenedor cambia (tabs, paneles) */
function AutoResize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  return null;
}

function FocusMarker({ focusId, markers, refs }: { focusId?: string | null; markers: MapMarker[]; refs: React.RefObject<Record<string, L.Marker | null>> }) {
  const map = useMap();
  useEffect(() => {
    if (!focusId) return;
    const m = markers.find((x) => x.id === focusId);
    if (!m) return;
    map.flyTo([m.lat, m.lng], Math.max(map.getZoom(), 16), { duration: 0.8 });
    const t = window.setTimeout(() => refs.current?.[focusId]?.openPopup(), 850);
    return () => window.clearTimeout(t);
  }, [focusId, markers, map, refs]);
  return null;
}

/** Centra el mapa en mi ubicación cada vez que cambia `trigger` (y en cuanto haya posición) */
function FlyToMe({ me, trigger }: { me?: MeOnMap | null; trigger?: number }) {
  const map = useMap();
  const done = useRef(0);
  useEffect(() => {
    if (!trigger || !me || done.current === trigger) return;
    done.current = trigger;
    map.flyTo([me.lat, me.lng], Math.max(map.getZoom(), 16), { duration: 0.8 });
  }, [trigger, me, map]);
  return null;
}

export interface MeOnMap {
  lat: number;
  lng: number;
  accuracy: number;
}

export function TripMap({
  markers,
  route,
  focusId,
  onSelect,
  className,
  me,
  locateTrigger,
  buttonsClassName = "bottom-24 right-2.5",
}: {
  markers: MapMarker[];
  route?: [number, number][];
  focusId?: string | null;
  onSelect?: (id: string) => void;
  className?: string;
  /** Mi ubicación (punto azul) */
  me?: MeOnMap | null;
  locateTrigger?: number;
  /** Dónde van los botones "Centrar" / "Mi ubicación" (encima del zoom, por defecto) */
  buttonsClassName?: string;
}) {
  const refs = useRef<Record<string, L.Marker | null>>({});
  const center: [number, number] = markers.length ? [markers[0].lat, markers[0].lng] : [20, 0];
  return (
    <div className={`isolate overflow-hidden ${className ?? ""}`}>
      <MapContainer center={center} zoom={markers.length ? 12 : 2} scrollWheelZoom className="h-full w-full" zoomControl={false} worldCopyJump>
        <TileLayer url={TILE_URL} attribution={ATTRIBUTION} maxZoom={19} />
        <ZoomControl />
        <AutoResize />
        <FitBounds markers={markers} extra={route} />
        <FocusMarker focusId={focusId} markers={markers} refs={refs} />
        <FlyToMe me={me} trigger={locateTrigger} />
        {/* Si la pantalla ya tiene su propio botón de ubicación (locateTrigger), aquí solo va "Centrar" */}
        <MapButtons markers={markers} extra={route} me={me} showMe={locateTrigger === undefined} className={buttonsClassName} />
        {me ? (
          <>
            {me.accuracy < 1500 ? <Circle center={[me.lat, me.lng]} radius={me.accuracy} pathOptions={{ color: "#0ea5e9", weight: 1, opacity: 0.4, fillColor: "#0ea5e9", fillOpacity: 0.1 }} /> : null}
            <CircleMarker center={[me.lat, me.lng]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#0284c7", fillOpacity: 1 }}>
              <Popup>
                <p className="text-sm font-bold text-ink-900">Estás aquí</p>
                <p className="text-xs text-ink-500">Precisión de ±{Math.round(me.accuracy)} m</p>
              </Popup>
            </CircleMarker>
          </>
        ) : null}
        {route && route.length > 1 ? (
          <Polyline positions={route} pathOptions={{ color: "#f95d35", weight: 4, opacity: 0.8, dashArray: "2 10", lineCap: "round" }} />
        ) : null}
        {markers.map((m) => (
          <Marker
            key={m.id}
            position={[m.lat, m.lng]}
            icon={pinIcon(m, m.id === focusId)}
            ref={(r) => {
              refs.current[m.id] = r;
            }}
            eventHandlers={{ click: () => onSelect?.(m.id) }}
          >
            <Popup>
              <div className="min-w-44">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{m.kindLabel}</p>
                <p className="mt-0.5 text-sm font-bold text-ink-900">{m.title}</p>
                {m.subtitle ? <p className="mt-0.5 text-xs text-ink-500">{m.subtitle}</p> : null}
                {m.details?.length ? (
                  <ul className="mt-1.5 flex flex-col gap-0.5 rounded-lg bg-sand-50 px-2 py-1.5">
                    {m.details.map((d) => (
                      <li key={d} className="text-xs font-semibold text-ink-700">
                        🎫 {d}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-2 flex flex-col items-start gap-1.5">
                  {(m.links?.length ? m.links : [{ label: "Cómo llegar", href: `https://www.google.com/maps/dir/?api=1&destination=${m.lat},${m.lng}` }]).map((l, i) => (
                    <a
                      key={l.href}
                      href={l.href}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex max-w-full items-center whitespace-normal rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold ${i === 0 ? "bg-brand-500 !text-white" : "bg-sand-100 !text-ink-700"}`}
                    >
                      {l.label} <ArrowUpRight className="ml-0.5 h-3.5 w-3.5" />
                    </a>
                  ))}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}

function ZoomControl() {
  const map = useMap();
  useEffect(() => {
    const c = L.control.zoom({ position: "bottomright" });
    c.addTo(map);
    return () => {
      c.remove();
    };
  }, [map]);
  return null;
}

/* ------------------------- Selector de ubicación ------------------------- */

function ClickToPick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function Recenter({ lat, lng }: { lat: number | null; lng: number | null }) {
  const map = useMap();
  useEffect(() => {
    if (lat != null && lng != null) map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: true });
  }, [lat, lng, map]);
  return null;
}

export function PickerMap({
  lat,
  lng,
  onPick,
  fallbackCenter,
  icon = MapPin,
  color = "#f95d35",
}: {
  lat: number | null;
  lng: number | null;
  onPick: (lat: number, lng: number) => void;
  fallbackCenter?: [number, number];
  icon?: LucideIcon;
  color?: string;
}) {
  const pin = useMemo(() => pinIcon({ icon, color }), [icon, color]);
  const has = lat != null && lng != null;
  const center: [number, number] = has ? [lat!, lng!] : fallbackCenter ?? [20, 0];
  return (
    <div className="isolate h-48 overflow-hidden rounded-2xl ring-1 ring-ink-100">
      <MapContainer center={center} zoom={has ? 15 : fallbackCenter ? 11 : 2} className="h-full w-full" zoomControl={false} attributionControl={false}>
        <TileLayer url={TILE_URL} maxZoom={19} />
        <AutoResize />
        <ClickToPick onPick={onPick} />
        <Recenter lat={lat} lng={lng} />
        {has ? (
          <Marker
            position={[lat!, lng!]}
            icon={pin}
            draggable
            eventHandlers={{
              dragend: (e) => {
                const p = (e.target as L.Marker).getLatLng();
                onPick(p.lat, p.lng);
              },
            }}
          />
        ) : null}
      </MapContainer>
    </div>
  );
}
