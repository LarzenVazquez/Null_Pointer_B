import { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError";
import { env } from "../config/env";

interface Intento {
  fallos: number;
  bloqueadoHasta?: number;
}

const intentos = new Map<string, Intento>();

function clave(req: Request): string {
  const email = String(req.body?.email ?? "desconocido").toLowerCase();
  return `${req.ip}:${email}`;
}

export function loginRateLimiter(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const k = clave(req);
  const registro = intentos.get(k);

  if (registro?.bloqueadoHasta && registro.bloqueadoHasta > Date.now()) {
    const segundosRestantes = Math.ceil(
      (registro.bloqueadoHasta - Date.now()) / 1000
    );
    return next(
      ApiError.demasiadosIntentos(
        `Demasiados intentos fallidos. Intenta de nuevo en ${segundosRestantes} segundos.`
      )
    );
  }

  next();
}

export function registrarLoginFallido(req: Request): void {
  const k = clave(req);
  const registro = intentos.get(k) ?? { fallos: 0 };
  registro.fallos += 1;

  if (registro.fallos >= env.LOGIN_MAX_INTENTOS) {
    registro.bloqueadoHasta =
      Date.now() + env.LOGIN_BLOQUEO_MINUTOS * 60 * 1000;
    registro.fallos = 0;
  }

  intentos.set(k, registro);
}

export function limpiarIntentosLogin(req: Request): void {
  intentos.delete(clave(req));
}

// ─────────────────────── Límite general por IP ───────────────────────

interface Ventana {
  conteo: number;
  reiniciaEn: number;
}

/**
 * Limita cuántas veces una misma IP puede llamar a una ruta pública en una ventana de tiempo
 * (registro, formulario de contacto, solicitar código del reloj). Evita que un script llene la
 * base de datos o cree cuentas en masa.
 *
 * Se guarda en memoria: basta para una sola instancia de Render. Las ventanas vencidas se
 * limpian cada minuto para que el mapa no crezca sin control.
 */
export function limitePorIp(opciones: {
  nombre: string;
  max: number;
  ventanaMinutos: number;
  mensaje?: string;
}) {
  const ventanas = new Map<string, Ventana>();
  const ventanaMs = opciones.ventanaMinutos * 60 * 1000;

  const limpieza = setInterval(() => {
    const ahora = Date.now();
    for (const [ip, v] of ventanas) if (v.reiniciaEn <= ahora) ventanas.delete(ip);
  }, 60_000);
  limpieza.unref(); // no impide que el proceso termine (pruebas, apagado)

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip ?? "desconocida";
    const ahora = Date.now();
    let v = ventanas.get(ip);
    if (!v || v.reiniciaEn <= ahora) {
      v = { conteo: 0, reiniciaEn: ahora + ventanaMs };
      ventanas.set(ip, v);
    }
    v.conteo += 1;

    const restantes = Math.max(0, opciones.max - v.conteo);
    res.setHeader("RateLimit-Limit", String(opciones.max));
    res.setHeader("RateLimit-Remaining", String(restantes));

    if (v.conteo > opciones.max) {
      const segundos = Math.ceil((v.reiniciaEn - ahora) / 1000);
      res.setHeader("Retry-After", String(segundos));
      return next(
        ApiError.demasiadosIntentos(
          opciones.mensaje ??
            `Demasiadas solicitudes (${opciones.nombre}). Intenta de nuevo en ${segundos} segundos.`,
        ),
      );
    }
    next();
  };
}

// Limpieza periódica de los bloqueos de login ya vencidos.
setInterval(() => {
  const ahora = Date.now();
  for (const [k, r] of intentos) {
    if (r.bloqueadoHasta && r.bloqueadoHasta <= ahora && r.fallos === 0) intentos.delete(k);
  }
}, 10 * 60_000).unref();
