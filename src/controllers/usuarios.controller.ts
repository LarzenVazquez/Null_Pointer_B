import { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ApiError } from "../utils/ApiError";
import * as usuariosService from "../services/usuarios.service";

export const listar = asyncHandler(async (_req: Request, res: Response) => {
  const usuarios = await usuariosService.listarUsuarios();
  res.status(200).json({ ok: true, usuarios });
});

export const obtenerUno = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as { id: number };
  const usuario = await usuariosService.obtenerUsuarioPorId(id);
  res.status(200).json({ ok: true, usuario });
});

export const crear = asyncHandler(async (req: Request, res: Response) => {
  const usuario = await usuariosService.crearUsuarioComoAdmin(req.body);
  res.status(201).json({ ok: true, usuario });
});

export const actualizar = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as { id: number };
  if (req.body?.activo === false && req.usuario?.id === id) {
    throw ApiError.badRequest("No puedes darte de baja a ti mismo.");
  }
  const usuario = await usuariosService.actualizarUsuario(id, req.body);
  res.status(200).json({ ok: true, usuario });
});

export const eliminar = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as { id: number };
  // Un Administrador no puede borrar su propia cuenta (se quedaría el sistema sin quien lo administre).
  if (req.usuario?.id === id) {
    throw ApiError.badRequest("No puedes eliminar tu propia cuenta.");
  }
  await usuariosService.eliminarUsuario(id);
  res.status(200).json({ ok: true, mensaje: "Usuario eliminado" });
});

export const cambiarRol = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params as unknown as { id: number };
  // Tampoco puede quitarse a sí mismo el rol de Administrador.
  if (req.usuario?.id === id && req.body.rol !== "Administrador") {
    throw ApiError.badRequest("No puedes quitarte el rol de Administrador a ti mismo.");
  }
  const usuario = await usuariosService.cambiarRolUsuario(id, req.body.rol);
  res.status(200).json({ ok: true, usuario });
});

export const cambiarEstado = asyncHandler(
  async (req: Request, res: Response) => {
    const { id } = req.params as unknown as { id: number };
    const { activo } = req.body as { activo: boolean };

    // Evita que un Administrador se dé de baja a sí mismo y se quede sin acceso.
    if (!activo && req.usuario?.id === id) {
      throw ApiError.badRequest("No puedes darte de baja a ti mismo.");
    }

    const usuario = await usuariosService.cambiarEstadoUsuario(id, activo);

    res.status(200).json({
      ok: true,
      mensaje: `Usuario ${usuario.activo ? "activado" : "dado de baja"} con éxito`,
      usuario,
    });
  },
);
