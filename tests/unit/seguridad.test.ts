import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";

/**
 * Pruebas unitarias de las correcciones de seguridad y consistencia de la entrega final:
 * - Límite de solicitudes por IP en rutas públicas (registro, contacto, vinculación).
 * - Un Administrador no puede darse de baja, borrarse ni quitarse el rol a sí mismo.
 * - Dar de baja con PUT /usuarios/:id también cierra las sesiones.
 * - La temporada activa se calcula con la hora de Querétaro, no con la UTC del servidor.
 */

const prismaMock = vi.hoisted(() => ({
  usuario: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
  sesion: { updateMany: vi.fn() },
  configuracion: { findUnique: vi.fn(), upsert: vi.fn() },
}));
vi.mock("../../src/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("../../src/services/search.service", () => ({
  indexUsuario: vi.fn(),
  removeUsuarioDelIndice: vi.fn(),
}));

import { limitePorIp } from "../../src/middlewares/rateLimit.middleware";
import * as usuariosController from "../../src/controllers/usuarios.controller";
import { actualizarUsuario } from "../../src/services/usuarios.service";
import { obtenerEventoActivo } from "../../src/services/eventos.service";

function respuestaFalsa() {
  const headers: Record<string, string> = {};
  const res = {
    headers,
    setHeader: (k: string, v: string) => {
      headers[k] = v;
    },
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & { headers: Record<string, string> };
}

/** asyncHandler no regresa la promesa: se espera a que llame a next() o a res.json(). */
async function ejecutar(
  handler: (req: Request, res: Response, next: NextFunction) => unknown,
  req: Partial<Request>,
) {
  const res = respuestaFalsa();
  const error = await new Promise<unknown>((resolve) => {
    (res.json as ReturnType<typeof vi.fn>).mockImplementation(() => {
      resolve(undefined);
      return res;
    });
    handler(req as Request, res, (err?: unknown) => resolve(err));
  });
  return { res, error: error as { statusCode?: number; message?: string } | undefined };
}

describe("limitePorIp", () => {
  it("deja pasar hasta el máximo y después responde 429 con Retry-After", () => {
    const limite = limitePorIp({ nombre: "prueba", max: 3, ventanaMinutos: 1 });
    const req = { ip: "1.2.3.4" } as Request;
    const resultados: unknown[] = [];

    for (let i = 0; i < 4; i++) {
      const res = respuestaFalsa();
      limite(req, res, (err?: unknown) => resultados.push(err ?? "ok"));
      if (i === 3) expect(Number(res.headers["Retry-After"])).toBeGreaterThan(0);
    }

    expect(resultados.slice(0, 3)).toEqual(["ok", "ok", "ok"]);
    expect((resultados[3] as { statusCode: number }).statusCode).toBe(429);
  });

  it("cuenta cada IP por separado", () => {
    const limite = limitePorIp({ nombre: "prueba", max: 1, ventanaMinutos: 1 });
    const pasaron: string[] = [];
    for (const ip of ["10.0.0.1", "10.0.0.2"]) {
      limite({ ip } as Request, respuestaFalsa(), (err?: unknown) => !err && pasaron.push(ip));
    }
    expect(pasaron).toEqual(["10.0.0.1", "10.0.0.2"]);
  });

  describe("con el tiempo", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("reinicia el conteo cuando termina la ventana", () => {
      const limite = limitePorIp({ nombre: "prueba", max: 1, ventanaMinutos: 1 });
      const req = { ip: "5.5.5.5" } as Request;
      const errores: unknown[] = [];
      limite(req, respuestaFalsa(), (e?: unknown) => errores.push(e));
      limite(req, respuestaFalsa(), (e?: unknown) => errores.push(e));
      vi.advanceTimersByTime(61_000);
      limite(req, respuestaFalsa(), (e?: unknown) => errores.push(e));
      expect(errores[0]).toBeUndefined();
      expect(errores[1]).toBeDefined();
      expect(errores[2]).toBeUndefined();
    });
  });
});

describe("Administración de usuarios: auto-protección", () => {
  beforeEach(() => vi.clearAllMocks());
  const admin = { id: 1, roles: ["Administrador"], permisos: [] };

  it("no permite darse de baja a sí mismo con PUT", async () => {
    const { error } = await ejecutar(usuariosController.actualizar, {
      params: { id: 1 } as never,
      body: { activo: false },
      usuario: admin as never,
    });
    expect(error?.statusCode).toBe(400);
    expect(prismaMock.usuario.update).not.toHaveBeenCalled();
  });

  it("no permite eliminar su propia cuenta", async () => {
    const { error } = await ejecutar(usuariosController.eliminar, {
      params: { id: 1 } as never,
      usuario: admin as never,
    });
    expect(error?.statusCode).toBe(400);
    expect(prismaMock.usuario.delete).not.toHaveBeenCalled();
  });

  it("no permite quitarse el rol de Administrador", async () => {
    const { error } = await ejecutar(usuariosController.cambiarRol, {
      params: { id: 1 } as never,
      body: { rol: "Usuario" },
      usuario: admin as never,
    });
    expect(error?.statusCode).toBe(400);
  });

  it("dar de baja a otro Usuario con PUT cierra sus sesiones", async () => {
    prismaMock.usuario.findUnique.mockResolvedValue({ id: 7 });
    prismaMock.usuario.update.mockResolvedValue({
      id: 7,
      nombre: "Laura",
      email: "laura@example.com",
      telefono: null,
      activo: false,
      createdAt: new Date(),
      roles: [{ rol: { nombre: "Usuario" } }],
    });

    await actualizarUsuario(7, { activo: false });

    expect(prismaMock.sesion.updateMany).toHaveBeenCalledWith({
      where: { usuarioId: 7, valida: true },
      data: { valida: false },
    });
  });

  it("editar solo el nombre no toca las sesiones", async () => {
    prismaMock.usuario.findUnique.mockResolvedValue({ id: 7 });
    prismaMock.usuario.update.mockResolvedValue({
      id: 7,
      nombre: "Laura R.",
      email: "laura@example.com",
      telefono: null,
      activo: true,
      createdAt: new Date(),
      roles: [{ rol: { nombre: "Usuario" } }],
    });

    await actualizarUsuario(7, { nombre: "Laura R." });

    expect(prismaMock.sesion.updateMany).not.toHaveBeenCalled();
  });
});

describe("Temporada activa en hora de Querétaro", () => {
  it("el 19 de diciembre a las 20:00 (02:00 UTC del 20) todavía no es Navidad", () => {
    const instante = new Date("2026-12-20T02:00:00Z"); // 19 dic 20:00 en Querétaro
    expect(obtenerEventoActivo(instante).tipo).not.toBe("navidad");
  });

  it("el 20 de diciembre a las 00:30 en Querétaro ya es Navidad", () => {
    const instante = new Date("2026-12-20T06:30:00Z");
    expect(obtenerEventoActivo(instante).tipo).toBe("navidad");
  });
});
