import "dotenv/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import bcrypt from "bcrypt";

const connectionString = process.env.DATABASE_URL;
const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const ZONA = "America/Mexico_City";

function hoyQueretaro(): string {
  // en-CA formatea como AAAA-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ZONA,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function sumarDias(fecha: string, dias: number): string {
  const [a, m, d] = fecha.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + dias));
  return f.toISOString().slice(0, 10);
}

const HOY = process.env.SEED_FECHA ?? hoyQueretaro();
const MANANA = sumarDias(HOY, 1);
const HORA_EVALUACION = "19:00";

async function main() {
  console.log("Sembrando roles...");

  const nombresRoles = ["Administrador", "Editor", "Usuario"] as const;
  const rolesCreados: Record<string, { id: number }> = {};

  for (const nombre of nombresRoles) {
    const rol = await prisma.rol.upsert({
      where: { nombre },
      update: {},
      create: { nombre },
    });
    rolesCreados[nombre] = rol;
  }

  console.log("Sembrando permisos...");

  const nombresPermisos = [
    "usuarios.ver",
    "usuarios.crear",
    "usuarios.editar",
    "usuarios.eliminar",
    "salas.ver",
    "salas.crear",
    "salas.editar",
    "salas.eliminar",
    "reservas.ver",
    "reservas.crear",
  ];

  const permisosCreados: Record<string, { id: number }> = {};

  for (const nombre of nombresPermisos) {
    const permiso = await prisma.permiso.upsert({
      where: { nombre },
      update: {},
      create: { nombre },
    });
    permisosCreados[nombre] = permiso;
  }

  console.log("Asignando permisos a roles...");

  for (const permiso of Object.values(permisosCreados)) {
    await prisma.rolPermiso.upsert({
      where: {
        rolId_permisoId: {
          rolId: rolesCreados["Administrador"].id,
          permisoId: permiso.id,
        },
      },
      update: {},
      create: {
        rolId: rolesCreados["Administrador"].id,
        permisoId: permiso.id,
      },
    });
  }

  const permisosEditor = [
    "usuarios.ver",
    "salas.ver",
    "salas.crear",
    "salas.editar",
    "reservas.ver",
    "reservas.crear",
  ];

  for (const nombrePermiso of permisosEditor) {
    await prisma.rolPermiso.upsert({
      where: {
        rolId_permisoId: {
          rolId: rolesCreados["Editor"].id,
          permisoId: permisosCreados[nombrePermiso].id,
        },
      },
      update: {},
      create: {
        rolId: rolesCreados["Editor"].id,
        permisoId: permisosCreados[nombrePermiso].id,
      },
    });
  }

  const permisosUsuario = ["salas.ver", "reservas.ver", "reservas.crear"];

  for (const nombrePermiso of permisosUsuario) {
    await prisma.rolPermiso.upsert({
      where: {
        rolId_permisoId: {
          rolId: rolesCreados["Usuario"].id,
          permisoId: permisosCreados[nombrePermiso].id,
        },
      },
      update: {},
      create: {
        rolId: rolesCreados["Usuario"].id,
        permisoId: permisosCreados[nombrePermiso].id,
      },
    });
  }

  console.log("Creando salas iniciales...");
  const salasIniciales = [
    {
      id: "A",
      nombre: "Sala A",
      precio: 150,
      capacidad: 6,
      m2: 40,
      badge: "popular",
      badgeLabel: "Más popular",
      featured: true,
      descripcion:
        "Nuestra sala premium con cabina de control independiente. Ideal para bandas completas y sesiones de grabacion de alta exigencia.",
      equipo: [
        "Bateria Pearl Export Pro + Zildjian A",
        "Monitoreo independiente por zona",
        "Cabina de control",
        "Marshall DSL40CR + Ampeg BA-210",
      ],
      imagenUrl:
        "https://images.pexels.com/photos/5711950/pexels-photo-5711950.jpeg",
    },
    {
      id: "B",
      nombre: "Sala B",
      precio: 110,
      capacidad: 4,
      m2: 28,
      badge: "pro",
      badgeLabel: "PRO",
      featured: false,
      descripcion:
        "Sala profesional con mesa de mezcla digital de 32 canales. Perfecta para bandas de 4 elementos que buscan sonido de estudio.",
      equipo: [
        "Bateria Mapex Saturn",
        "Mesa Behringer X32 (32ch)",
        "PA JBL profesional",
        "Amplificadores Marshall + Ampeg",
      ],
      imagenUrl:
        "https://images.pexels.com/photos/33188274/pexels-photo-33188274.jpeg",
    },
    {
      id: "C",
      nombre: "Sala C",
      precio: 80,
      capacidad: 3,
      m2: 18,
      badge: "std",
      badgeLabel: "STD",
      featured: false,
      descripcion:
        "Sala estandar ideal para trios, duos o solistas. El mejor costo-beneficio para ensayos regulares.",
      equipo: [
        "Bateria Pearl Roadshow",
        "Amplificadores basicos",
        "Monitor de retorno",
        "Ideal para grupos de hasta 3",
      ],
      imagenUrl:
        "https://images.pexels.com/photos/8197270/pexels-photo-8197270.jpeg",
    },
  ];

  for (const s of salasIniciales) {
    await prisma.sala.upsert({
      where: { id: s.id },
      update: s,
      create: s,
    });
  }
  console.log(`${salasIniciales.length} salas creadas/actualizadas.`);

  console.log("Creando usuarios iniciales...");
  const usuariosIniciales = [
    {
      nombre: "Admin Principal",
      email: "admin@nullpointer.mx",
      telefono: "4421000001",
      password: "Admin123!",
      rol: "Administrador",
    },
    {
      nombre: "Sofía Hernández",
      email: "editor1@nullpointer.mx",
      telefono: "4421000002",
      password: "Editor123!",
      rol: "Editor",
    },
    {
      nombre: "Pedro Martínez",
      email: "editor2@nullpointer.mx",
      telefono: "4421000003",
      password: "Editor456!",
      rol: "Editor",
    },
    {
      nombre: "Laura Gómez",
      email: "lau_gomez88@gmail.com",
      telefono: "4421000004",
      password: "Laura88Go",
      rol: "Usuario",
    },
    {
      nombre: "Carlos Ramírez",
      email: "carlos_ram22@gmail.com",
      telefono: "4421000005",
      password: "Carlos22Rz",
      rol: "Usuario",
    },
    {
      nombre: "Mariana López",
      email: "mari_lopez07@gmail.com",
      telefono: "4421000006",
      password: "Mariana07Lp",
      rol: "Usuario",
    },
    {
      nombre: "Diego Torres",
      email: "diego_torres95@gmail.com",
      telefono: "4421000007",
      password: "Diego95Tr",
      rol: "Usuario",
    },
  ];

  const usuariosCreados: Record<string, { id: number }> = {};

  for (const u of usuariosIniciales) {
    const passwordHash = await bcrypt.hash(u.password, 10);

    const usuario = await prisma.usuario.upsert({
      where: { email: u.email },
      update: {
        nombre: u.nombre,
        telefono: u.telefono,
        passwordHash,
      },
      create: {
        nombre: u.nombre,
        email: u.email,
        telefono: u.telefono,
        passwordHash,
      },
    });
    usuariosCreados[u.email] = usuario;

    await prisma.usuarioRol.upsert({
      where: {
        usuarioId_rolId: {
          usuarioId: usuario.id,
          rolId: rolesCreados[u.rol].id,
        },
      },
      update: {},
      create: {
        usuarioId: usuario.id,
        rolId: rolesCreados[u.rol].id,
      },
    });
    console.log(`Usuario ${u.email} creado con rol ${u.rol}.`);
  }

  const meses = [
    "ene",
    "feb",
    "mar",
    "abr",
    "may",
    "jun",
    "jul",
    "ago",
    "sep",
    "oct",
    "nov",
    "dic",
  ];
  const fechaCorta = (f: string) => {
    const [, m, d] = f.split("-").map(Number);
    return `${d} ${meses[m - 1]}`;
  };
  const haceMinutos = (min: number) => new Date(Date.now() - min * 60_000);
  console.log(`Creando reservas de ejemplo (dia base ${HOY})...`);
  const catalogoServicios = {
    grabacion: { nombre: "Grabación de audio", precioUnitario: 350 },
    mastering: { nombre: "Mastering", precioUnitario: 450 },
    entrega_masters: { nombre: "Entrega de masters", precioUnitario: 80 },
  } as const;

  function construirServicio(
    id: keyof typeof catalogoServicios,
    cantidad: number,
  ) {
    const base = catalogoServicios[id];
    return {
      servicioId: id,
      nombre: base.nombre,
      cantidad,
      precioUnitario: base.precioUnitario,
      subtotal: base.precioUnitario * cantidad,
    };
  }

  const FECHA_CARLOS = sumarDias(HOY, 3);

  const reservasIniciales = [
    {
      usuarioEmail: "mari_lopez07@gmail.com",
      salaId: "C",
      fecha: sumarDias(HOY, -14),
      hora: "12:00",
      duracionHoras: 2,
      servicios: [construirServicio("mastering", 2)],
      estado: "completada" as const,
      notas: "Masterización de 2 pistas del EP.",
    },
    {
      usuarioEmail: "lau_gomez88@gmail.com",
      salaId: "A",
      fecha: sumarDias(HOY, -7),
      hora: "10:00",
      duracionHoras: 3,
      servicios: [construirServicio("grabacion", 3)],
      estado: "completada" as const,
      notas: "Ensayo con banda completa, requiere grabación de la sesión.",
    },
    {
      usuarioEmail: "diego_torres95@gmail.com",
      salaId: "A",
      fecha: sumarDias(HOY, -2),
      hora: "18:00",
      duracionHoras: 4,
      servicios: [construirServicio("entrega_masters", 5)],
      estado: "cancelada" as const,
      notas: "Cancelada por el cliente, reprogramará más adelante.",
    },
    {
      usuarioEmail: "diego_torres95@gmail.com",
      salaId: "B",
      fecha: HOY,
      hora: "13:00",
      duracionHoras: 2,
      servicios: [],
      estado: "completada" as const,
      notas: "Ensayo de mediodía.",
    },
    // Futuras
    {
      usuarioEmail: "carlos_ram22@gmail.com",
      salaId: "B",
      fecha: FECHA_CARLOS,
      hora: "16:00",
      duracionHoras: 2,
      servicios: [],
      estado: "pendiente" as const,
      notas: undefined,
    },
    {
      usuarioEmail: "mari_lopez07@gmail.com",
      salaId: "A",
      fecha: sumarDias(HOY, 5),
      hora: "12:00",
      duracionHoras: 3,
      servicios: [construirServicio("grabacion", 3)],
      estado: "confirmada" as const,
      notas: "Grabación de voces para el EP.",
    },
  ];

  for (const r of reservasIniciales) {
    const usuario = usuariosCreados[r.usuarioEmail];
    const sala = salasIniciales.find((s) => s.id === r.salaId)!;

    const yaExiste = await prisma.reserva.findFirst({
      where: {
        salaId: r.salaId,
        fecha: r.fecha,
        hora: r.hora,
      },
    });
    if (yaExiste) {
      console.log(
        `Sala ${r.salaId} (${r.fecha} ${r.hora}) ya tiene una reserva, se omite (${r.usuarioEmail}).`,
      );
      continue;
    }

    const precioSala = sala.precio * r.duracionHoras;
    const precioServicios = r.servicios.reduce((sum, s) => sum + s.subtotal, 0);

    await prisma.reserva.create({
      data: {
        usuarioId: usuario.id,
        salaId: r.salaId,
        fecha: r.fecha,
        hora: r.hora,
        duracionHoras: r.duracionHoras,
        precioSala,
        servicios: r.servicios,
        precioServicios,
        precioTotal: precioSala + precioServicios,
        estado: r.estado,
        notas: r.notas,
      },
    });
    console.log(
      `Reserva creada: ${r.usuarioEmail} -> Sala ${r.salaId} ${r.fecha} ${r.hora} (${r.estado}).`,
    );
  }
  console.log(
    `Creando reservas de prueba alrededor de la evaluacion (${HOY} ${HORA_EVALUACION})...`,
  );

  type Momento = "antes" | "durante" | "despues";
  const reservasHoy: {
    clave: string;
    momento: Momento;
    salaId: string;
    fecha: string;
    hora: string;
    duracionHoras: number;
    estado: "pendiente" | "confirmada" | "completada" | "cancelada";
  }[] = [
    {
      clave: "c16",
      momento: "antes",
      salaId: "C",
      fecha: HOY,
      hora: "16:00",
      duracionHoras: 1,
      estado: "completada",
    },
    {
      clave: "a17",
      momento: "antes",
      salaId: "A",
      fecha: HOY,
      hora: "17:00",
      duracionHoras: 1,
      estado: "cancelada",
    },
    {
      clave: "b17",
      momento: "antes",
      salaId: "B",
      fecha: HOY,
      hora: "17:00",
      duracionHoras: 2,
      estado: "confirmada",
    },
    {
      clave: "c18",
      momento: "durante",
      salaId: "C",
      fecha: HOY,
      hora: "18:00",
      duracionHoras: 2,
      estado: "confirmada",
    },
    {
      clave: "a19",
      momento: "durante",
      salaId: "A",
      fecha: HOY,
      hora: HORA_EVALUACION,
      duracionHoras: 2,
      estado: "confirmada",
    },
    {
      clave: "b20",
      momento: "despues",
      salaId: "B",
      fecha: HOY,
      hora: "20:00",
      duracionHoras: 2,
      estado: "confirmada",
    },
    {
      clave: "c21",
      momento: "despues",
      salaId: "C",
      fecha: HOY,
      hora: "21:00",
      duracionHoras: 1,
      estado: "pendiente",
    },
    {
      clave: "a19m",
      momento: "despues",
      salaId: "A",
      fecha: MANANA,
      hora: "19:00",
      duracionHoras: 2,
      estado: "pendiente",
    },
  ];

  const laura = usuariosCreados["lau_gomez88@gmail.com"];

  type ReservaHoy = {
    id: string;
    salaId: string;
    salaNombre: string;
    fecha: string;
    hora: string;
    duracionHoras: number;
    estado: string;
  };
  const creadas: Record<string, ReservaHoy> = {};

  for (const r of reservasHoy) {
    const sala = salasIniciales.find((s) => s.id === r.salaId)!;

    let reserva = await prisma.reserva.findFirst({
      where: {
        salaId: r.salaId,
        fecha: r.fecha,
        hora: r.hora,
      },
    });

    if (reserva) {
      console.log(
        `Sala ${r.salaId} (${r.fecha} ${r.hora}) ya tiene reserva, se omite.`,
      );
    } else {
      const precioSala = sala.precio * r.duracionHoras;
      reserva = await prisma.reserva.create({
        data: {
          usuarioId: laura.id,
          salaId: r.salaId,
          fecha: r.fecha,
          hora: r.hora,
          duracionHoras: r.duracionHoras,
          precioSala,
          servicios: [],
          precioServicios: 0,
          precioTotal: precioSala,
          estado: r.estado,
          notas: `Reserva de prueba (${r.momento} de la evaluación).`,
        },
      });
      console.log(
        `[${r.momento.padEnd(7)}] ${sala.nombre} ${r.fecha} ${r.hora} (${r.duracionHoras} h, ${r.estado}).`,
      );
    }

    creadas[r.clave] = {
      id: reserva.id,
      salaId: r.salaId,
      salaNombre: sala.nombre,
      fecha: r.fecha,
      hora: r.hora,
      duracionHoras: r.duracionHoras,
      estado: r.estado,
    };
  }

  console.log("Creando avisos de prueba para el reloj...");
  const resumen = (r: ReservaHoy) =>
    `${r.salaNombre} · ${fechaCorta(r.fecha)} · ${r.hora} (${r.duracionHoras} h)`;
  const datosReserva = (r: ReservaHoy) => ({
    reservaId: r.id,
    salaId: r.salaId,
    salaNombre: r.salaNombre,
    fecha: r.fecha,
    hora: r.hora,
    duracionHoras: r.duracionHoras,
  });

  const avisosIniciales = [
    {
      tipo: "reserva_confirmada" as const,
      titulo: "Reserva confirmada",
      cuerpo: resumen(creadas.b17),
      datos: datosReserva(creadas.b17),
      hace: 50,
    },
    {
      tipo: "reserva_confirmada" as const,
      titulo: "Reserva confirmada",
      cuerpo: resumen(creadas.c18),
      datos: datosReserva(creadas.c18),
      hace: 40,
    },
    {
      tipo: "reserva_cancelada" as const,
      titulo: "Reserva cancelada",
      cuerpo: `${resumen(creadas.a17)}. Contáctanos si tienes dudas.`,
      datos: { ...datosReserva(creadas.a17), canceladaPor: "staff" },
      hace: 30,
    },
    {
      tipo: "reserva_confirmada" as const,
      titulo: "Reserva confirmada",
      cuerpo: resumen(creadas.a19),
      datos: datosReserva(creadas.a19),
      hace: 20,
    },
    {
      tipo: "reserva_confirmada" as const,
      titulo: "Reserva confirmada",
      cuerpo: resumen(creadas.b20),
      datos: datosReserva(creadas.b20),
      hace: 10,
    },
    {
      tipo: "cambio_sala_favorita" as const,
      titulo: "Cambio en tu sala favorita",
      cuerpo: "Sala B: Nuevo equipo: Teclado Nord Stage 3",
      datos: {
        salaId: "B",
        salaNombre: "Sala B",
        cambios: ["Nuevo equipo: Teclado Nord Stage 3"],
      },
      hace: 5,
    },
  ];

  for (const a of avisosIniciales) {
    const yaExiste = await prisma.notificacion.findFirst({
      where: { usuarioId: laura.id, titulo: a.titulo, cuerpo: a.cuerpo },
    });
    if (yaExiste) {
      console.log(`Aviso "${a.titulo}" (${a.cuerpo}) ya existe, se omite.`);
      continue;
    }

    await prisma.notificacion.create({
      data: {
        usuarioId: laura.id,
        tipo: a.tipo,
        titulo: a.titulo,
        cuerpo: a.cuerpo,
        datos: a.datos as Prisma.InputJsonValue,
        creadoEn: haceMinutos(a.hace),
      },
    });
    console.log(`Aviso creado: ${a.titulo} -> ${a.cuerpo}.`);
  }

  console.log("Creando favoritos de ejemplo...");

  const favoritosIniciales = [
    { usuarioEmail: "lau_gomez88@gmail.com", salaId: "A" },
    { usuarioEmail: "lau_gomez88@gmail.com", salaId: "B" },
    { usuarioEmail: "carlos_ram22@gmail.com", salaId: "C" },
    { usuarioEmail: "mari_lopez07@gmail.com", salaId: "A" },
    { usuarioEmail: "diego_torres95@gmail.com", salaId: "B" },
    { usuarioEmail: "diego_torres95@gmail.com", salaId: "C" },
  ];

  for (const f of favoritosIniciales) {
    const usuario = usuariosCreados[f.usuarioEmail];

    await prisma.favorito.upsert({
      where: {
        usuarioId_salaId: {
          usuarioId: usuario.id,
          salaId: f.salaId,
        },
      },
      update: {},
      create: {
        usuarioId: usuario.id,
        salaId: f.salaId,
      },
    });
    console.log(`Favorito creado: ${f.usuarioEmail} -> Sala ${f.salaId}.`);
  }

  console.log("Creando mensajes de ejemplo...");
  const mensajesIniciales = [
    {
      nombre: "Ana Pérez",
      email: "ana.perez@example.com",
      asunto: "Disponibilidad Sala A para banda",
      mensaje:
        "Hola, ¿tienen disponibilidad de la Sala A para ensayar los sábados por la tarde?",
      origen: "contacto" as const,
      usuarioEmail: undefined as string | undefined,
      estado: "nuevo" as const,
    },
    {
      nombre: "Roberto Díaz",
      email: "roberto.diaz@example.com",
      asunto: "Cotización para evento corporativo",
      mensaje:
        "Buenas, quisiera una cotización para rentar una sala completa para un evento de una tarde.",
      origen: "contacto" as const,
      usuarioEmail: undefined as string | undefined,
      estado: "respondido" as const,
    },
    {
      nombre: "Laura Gómez",
      email: "lau_gomez88@gmail.com",
      asunto: "Problema al pagar mi reserva",
      mensaje:
        "No me deja completar el pago de mi reserva en la Sala A, ¿me pueden ayudar?",
      origen: "soporte" as const,
      usuarioEmail: "lau_gomez88@gmail.com",
      estado: "nuevo" as const,
    },
    {
      nombre: "Carlos Ramírez",
      email: "carlos_ram22@gmail.com",
      asunto: "Cambio de horario de mi reserva",
      mensaje: `Necesito mover mi reserva del ${fechaCorta(FECHA_CARLOS)} dos horas más tarde, ¿es posible?`,
      origen: "soporte" as const,
      usuarioEmail: "carlos_ram22@gmail.com",
      estado: "respondido" as const,
    },
  ];

  for (const m of mensajesIniciales) {
    const usuario = m.usuarioEmail
      ? usuariosCreados[m.usuarioEmail]
      : undefined;

    const yaExiste = await prisma.mensaje.findFirst({
      where: { email: m.email, asunto: m.asunto },
    });
    if (yaExiste) {
      console.log(`Mensaje de ${m.email} ("${m.asunto}") ya existe, se omite.`);
      continue;
    }

    await prisma.mensaje.create({
      data: {
        nombre: m.nombre,
        email: m.email,
        asunto: m.asunto,
        mensaje: m.mensaje,
        origen: m.origen,
        usuarioId: usuario?.id,
        estado: m.estado,
      },
    });
    console.log(`Mensaje creado: ${m.email} -> "${m.asunto}" (${m.origen}).`);
  }

  console.log("Seed completado.");
  console.log("Credenciales de prueba:");
  for (const u of usuariosIniciales) {
    console.log(`  ${u.rol.padEnd(13)} -> ${u.email}  /  ${u.password}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
