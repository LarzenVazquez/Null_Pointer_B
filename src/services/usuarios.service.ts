import bcrypt from "bcrypt";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";
import { indexUsuario, removeUsuarioDelIndice } from "./search.service";

function serializar(usuario: any) {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    telefono: usuario.telefono ?? undefined,
    activo: usuario.activo,
    createdAt: usuario.createdAt,
    roles: usuario.roles?.map((ur: any) => ur.rol.nombre) ?? [],
  };
}

const includeRoles = {
  roles: { include: { rol: true } },
} as const;

export async function listarUsuarios() {
  const usuarios = await prisma.usuario.findMany({
    include: includeRoles,
    orderBy: { createdAt: "desc" },
  });
  return usuarios.map(serializar);
}

export async function obtenerUsuarioPorId(id: number) {
  const usuario = await prisma.usuario.findUnique({
    where: { id },
    include: includeRoles,
  });
  if (!usuario) throw ApiError.noEncontrado("Usuario no encontrado");
  return serializar(usuario);
}

export async function crearUsuarioComoAdmin(datos: {
  nombre: string;
  email: string;
  telefono?: string;
  password: string;
  rol: "Administrador" | "Editor" | "Usuario";
}) {
  const existente = await prisma.usuario.findUnique({
    where: { email: datos.email },
  });
  if (existente) throw ApiError.conflicto("Ese correo ya está registrado");

  const rol = await prisma.rol.findUnique({ where: { nombre: datos.rol } });
  if (!rol) throw ApiError.badRequest("El rol indicado no existe");

  const passwordHash = await bcrypt.hash(
    datos.password,
    env.BCRYPT_SALT_ROUNDS,
  );

  const usuario = await prisma.usuario.create({
    data: {
      nombre: datos.nombre,
      email: datos.email,
      telefono: datos.telefono,
      passwordHash,
      roles: { create: { rolId: rol.id } },
    },
    include: includeRoles,
  });

  const usuarioSerializado = serializar(usuario);
  await indexUsuario(usuarioSerializado);
  return usuarioSerializado;
}

export async function actualizarUsuario(
  id: number,
  cambios: { nombre?: string; telefono?: string; activo?: boolean },
) {
  await asegurarExiste(id);
  const usuario = await prisma.usuario.update({
    where: { id },
    data: cambios,
    include: includeRoles,
  });
  // Igual que en cambiarEstadoUsuario: si se da de baja desde la edición general,
  // también se cierran sus sesiones para que no pueda renovar el token.
  if (cambios.activo === false) {
    await prisma.sesion.updateMany({ where: { usuarioId: id, valida: true }, data: { valida: false } });
  }
  const usuarioSerializado = serializar(usuario);
  await indexUsuario(usuarioSerializado);
  return usuarioSerializado;
}

export async function eliminarUsuario(id: number) {
  await asegurarExiste(id);
  await prisma.usuario.delete({ where: { id } });
  await removeUsuarioDelIndice(id);
}

export async function cambiarRolUsuario(
  id: number,
  nombreRol: "Administrador" | "Editor" | "Usuario",
) {
  await asegurarExiste(id);

  const rol = await prisma.rol.findUnique({ where: { nombre: nombreRol } });
  if (!rol) throw ApiError.badRequest("El rol indicado no existe");

  await prisma.$transaction([
    prisma.usuarioRol.deleteMany({ where: { usuarioId: id } }),
    prisma.usuarioRol.create({ data: { usuarioId: id, rolId: rol.id } }),
  ]);

  const usuario = await prisma.usuario.findUnique({
    where: { id },
    include: includeRoles,
  });

  if (!usuario)
    throw ApiError.noEncontrado("Usuario no encontrado tras la actualización");

  const usuarioSerializado = serializar(usuario);
  await indexUsuario(usuarioSerializado);
  return usuarioSerializado;
}

export async function cambiarEstadoUsuario(id: number, activo: boolean) {
  await asegurarExiste(id);

  const usuario = await prisma.usuario.update({
    where: { id },
    data: { activo },
    include: includeRoles,
  });

  // Al dar de baja, se cierran sus sesiones: ya no podrá renovar el token.
  if (!activo) {
    await prisma.sesion.updateMany({ where: { usuarioId: id, valida: true }, data: { valida: false } });
  }

  const usuarioSerializado = serializar(usuario);
  await indexUsuario(usuarioSerializado);
  return usuarioSerializado;
}

async function asegurarExiste(id: number) {
  const usuario = await prisma.usuario.findUnique({ where: { id } });
  if (!usuario) throw ApiError.noEncontrado("Usuario no encontrado");
}
