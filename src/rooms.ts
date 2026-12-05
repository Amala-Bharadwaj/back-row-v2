import { type Room, parseAcuity } from "./geometry";

export interface Preset extends Room {
  id: string;
  label: string;
}

export const PRESETS: Preset[] = [
  { id: "classroom", label: "Classroom, 30 seats", screenWidth: 2.0, firstRow: 2.0, rowSpacing: 0.9, rows: 6 },
  { id: "hall", label: "Lecture hall, 200 seats", screenWidth: 3.6, firstRow: 3.5, rowSpacing: 1.0, rows: 16 },
];

export interface Settings {
  preset: string;
  room: Room;
  ambient: number;
  acuity: string;
}

const CUSTOM_KEYS: [keyof Room, string][] = [
  ["screenWidth", "screen"],
  ["firstRow", "first"],
  ["rowSpacing", "spacing"],
  ["rows", "rows"],
];

export function toQuery(settings: Settings): string {
  const params = new URLSearchParams({ room: settings.preset });
  if (settings.preset === "custom") for (const [key, name] of CUSTOM_KEYS) params.set(name, String(settings.room[key]));
  params.set("light", String(Math.round(settings.ambient * 100)));
  params.set("eyes", settings.acuity);
  return params.toString().replaceAll("%2F", "/");
}

export function fromQuery(query: string, fallback: Settings): Settings {
  const params = new URLSearchParams(query);
  const settings = { ...fallback, room: { ...fallback.room } };
  const preset = PRESETS.find((p) => p.id === params.get("room"));
  if (preset) Object.assign(settings, { preset: preset.id, room: { ...preset } });
  if (params.get("room") === "custom") {
    const values = CUSTOM_KEYS.map(([key, name]) => [key, Number(params.get(name))] as const);
    if (values.every(([, value]) => Number.isFinite(value) && value > 0)) {
      const room = Object.fromEntries(values) as unknown as Room;
      room.rows = Math.min(60, Math.round(room.rows));
      Object.assign(settings, { preset: "custom", room });
    }
  }
  const light = Number(params.get("light") ?? NaN);
  if (Number.isFinite(light) && light >= 0 && light <= 50) settings.ambient = light / 100;
  const eyes = params.get("eyes");
  if (eyes && parseAcuity(eyes) !== null) settings.acuity = eyes.replace(/\s/g, "");
  return settings;
}
