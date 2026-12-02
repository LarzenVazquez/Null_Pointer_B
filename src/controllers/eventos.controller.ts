import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import * as eventosService from "../services/eventos.service";
import { EventoTipo } from "../services/eventos.service";
import { inicioDeReserva } from "../utils/fechas.utils";

export const listar = asyncHandler(async (_req: Request, res: Response) => {
  const eventos = eventosService.listarEventos();
  res.status(200).json({ ok: true, eventos });
});

export const activo = asyncHandler(async (req: Request, res: Response) => {
  const { fecha } = req.query;

  let fechaConsulta = new Date();

  if (typeof fecha === "string" && fecha.trim() !== "") {
    // "2026-12-25" se interpreta como mediodía en Querétaro (no medianoche UTC).
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(fecha.trim())
      ? inicioDeReserva(fecha.trim(), "12:00")
      : new Date(fecha);
    if (isNaN(parsed.getTime())) {
      throw ApiError.badRequest(
        "El parámetro 'fecha' debe tener formato válido, ej. 2026-12-25",
      );
    }
    fechaConsulta = parsed;
  }

  const evento = eventosService.obtenerEventoActivo(fechaConsulta);
  res.status(200).json({
    ok: true,
    fechaConsultada: fechaConsulta.toISOString().slice(0, 10),
    evento,
  });
});

export const obtenerPorTipo = asyncHandler(
  async (req: Request, res: Response) => {
    const tipo = req.params.tipo as EventoTipo;

    if (!eventosService.tiposValidos().includes(tipo)) {
      throw ApiError.noEncontrado(
        `El tipo de evento '${tipo}' no existe. Tipos válidos: ${eventosService
          .tiposValidos()
          .join(", ")}`,
      );
    }

    const evento = eventosService.obtenerEventoPorTipo(tipo);
    res.status(200).json({ ok: true, evento });
  },
);

/** POST /api/eventos/fijar { tipo } — tipo = null (o vacío) quita el evento fijado. */
export const fijar = asyncHandler(async (req: Request, res: Response) => {
  const tipo = req.body?.tipo ?? null;

  if (tipo !== null && tipo !== "" && !eventosService.tiposValidos().includes(tipo)) {
    throw ApiError.badRequest(
      `El tipo de evento '${tipo}' no existe. Tipos válidos: ${eventosService
        .tiposValidos()
        .join(", ")}`,
    );
  }

  await eventosService.setEventoFijado(tipo || null);
  res.status(200).json({
    ok: true,
    mensaje: tipo ? "Evento fijado globalmente" : "Evento fijado eliminado",
    evento: eventosService.obtenerEventoActivo(),
  });
});
