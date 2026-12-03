/**
 * Cliente de la API PHP.
 * En producción la API vive en el mismo dominio (/api). Para desarrollo con
 * `next dev` define NEXT_PUBLIC_API_URL=http://localhost:8080/api
 */
export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "/api").replace(/\/$/, "");

const TOKEN_KEY = "bt_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* modo privado: la sesión solo dura esta pestaña */
  }
}

export class ApiError extends Error {
  status: number;
  field?: string;
  constructor(message: string, status: number, field?: string) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

interface Options {
  method?: Method;
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = getToken();
  if (token) headers["X-Auth-Token"] = token;

  // Hosting compartido: algunos bloquean PUT/DELETE, así que viajan como POST
  let httpMethod: string = method;
  if (method === "PUT" || method === "DELETE") {
    headers["X-HTTP-Method-Override"] = method;
    httpMethod = "POST";
  }

  let body: BodyInit | undefined;
  if (opts.form) {
    body = opts.form;
  } else if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.body);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/${path.replace(/^\//, "")}`, {
      method: httpMethod,
      headers,
      body,
      signal: opts.signal,
      cache: "no-store",
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError("Sin conexión con el servidor. Revisa tu internet.", 0);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; field?: string };
    if (res.status === 401) {
      setToken(null);
      window.dispatchEvent(new Event("bt:unauthorized"));
    }
    throw new ApiError(d.error || `Error ${res.status}`, res.status, d.field);
  }
  return data as T;
}

/** Sube un archivo reportando progreso (XHR, porque fetch no da progreso de subida). */
export function uploadFile<T>(path: string, form: FormData, onProgress?: (pct: number) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/${path}`);
    const token = getToken();
    if (token) xhr.setRequestHeader("X-Auth-Token", token);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new ApiError("Sin conexión con el servidor", 0));
    xhr.onload = () => {
      let data: { error?: string } | null = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data as T);
      else if (xhr.status === 413) reject(new ApiError(data?.error || "El archivo es demasiado grande", 413));
      else reject(new ApiError(data?.error || `Error ${xhr.status}`, xhr.status));
    };
    xhr.send(form);
  });
}

/** Devuelve una URL firmada (15 min) para abrir un documento en otra pestaña. */
export async function documentUrl(id: number, download = false): Promise<string> {
  const r = await api<{ path: string }>(`files.php?action=link&id=${id}`);
  const base = API_BASE.startsWith("http") ? API_BASE : `${window.location.origin}${API_BASE}`;
  return `${base}/${r.path}${download ? "&dl=1" : ""}`;
}
