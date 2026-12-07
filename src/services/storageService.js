import api from './api.js';

const SESSION_KEY = 'pw_cafeterias_session';

const LEGACY_BUSINESS_KEYS = [
  'pw_cafeterias_usuarios',
  'pw_cafeterias_locales',
  'pw_cafeterias_categorias',
  'pw_cafeterias_productos',
  'pw_cafeterias_pedidos',
  'pw_cafeterias_valoraciones',
  'pw_cafeterias_initialized_v2'
];

const DIAS_ORDEN = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

// Almacenamiento volátil en memoria: se llena EXCLUSIVAMENTE desde el backend (PostgreSQL).
// Si el backend está apagado, todas las colecciones permanecen vacías ([]).
const memoryStore = {
  usuarios: [],
  locales: [],
  categorias: [],
  productos: [],
  pedidos: [],
  valoraciones: []
};

let backendOnline = false;

// Limpia cualquier dato antiguo de localStorage de la Entrega 1 para que nunca se muestren datos sin backend.
export function clearLegacyBusinessStorage() {
  try {
    LEGACY_BUSINESS_KEYS.forEach((key) => localStorage.removeItem(key));
  } catch {
    // ignorar si localStorage no está disponible
  }
}

clearLegacyBusinessStorage();

function emitStorageUpdate(key = 'all') {
  window.dispatchEvent(new CustomEvent('pw_storage_updated', { detail: { key } }));
}

function setBackendStatus(online) {
  backendOnline = online;
  window.dispatchEvent(new CustomEvent('pw_backend_status', { detail: { online } }));
}

export function isBackendOnline() {
  return backendOnline;
}

export function clearAllMemoryData() {
  memoryStore.usuarios = [];
  memoryStore.locales = [];
  memoryStore.categorias = [];
  memoryStore.productos = [];
  memoryStore.pedidos = [];
  memoryStore.valoraciones = [];
  setBackendStatus(false);
  emitStorageUpdate('cleared');
}

function handleApiError(error) {
  if (error?.isNetworkError || error?.status === 0) {
    clearAllMemoryData();
    usuariosService.setCurrentSession(null);
  }
  throw error;
}

/* ==================== NORMALIZADORES (Backend Sequelize -> Contrato Frontend) ==================== */

export function normalizarUsuario(u) {
  if (!u) return null;
  return {
    id: String(u.id),
    rol: u.rol,
    correo: u.correo,
    telefono: u.telefono ?? '',
    nombres: u.nombres ?? '',
    apellidos: u.apellidos ?? '',
    pedidosTotales: Number(u.pedidosTotales ?? 0),
    pedidosNoRecogidos: Number(u.pedidosNoRecogidos ?? 0),
    localId: u.localId != null ? String(u.localId) : null,
    estadoCuenta: u.estadoCuenta ?? 'activo',
    motivoBloqueo: u.motivoBloqueo ?? null,
    fechaRegistro: u.fechaRegistro ?? null
  };
}

export function normalizarLocal(l) {
  if (!l) return null;
  const horarios = Array.isArray(l.horarioAtencion)
    ? [...l.horarioAtencion]
        .map((h) => ({
          dia: h.dia,
          abierto: Boolean(h.abierto),
          horaApertura: h.horaApertura,
          horaCierre: h.horaCierre
        }))
        .sort((a, b) => DIAS_ORDEN.indexOf(a.dia) - DIAS_ORDEN.indexOf(b.dia))
    : [];

  return {
    id: String(l.id),
    nombreComercial: l.nombreComercial,
    ruc: l.ruc,
    sede: l.sede,
    ubicacionCampus: l.ubicacionCampus,
    correo: l.correo,
    telefono: l.telefono,
    descripcion: l.descripcion ?? '',
    logotipo: l.logotipo ?? '',
    fotografias: Array.isArray(l.fotografias) ? l.fotografias : [],
    tiempoEstimadoMin: Number(l.tiempoEstimadoMin ?? 15),
    estado: l.estado ?? 'cerrado',
    motivoSuspension: l.motivoSuspension ?? null,
    calificacionPromedio: Number(l.calificacionPromedio ?? 0),
    totalCalificaciones: Number(l.totalCalificaciones ?? 0),
    horarioAtencion: horarios
  };
}

export function normalizarCategoria(c) {
  if (!c) return null;
  return {
    id: String(c.id),
    localId: String(c.localId),
    nombre: c.nombre,
    orden: Number(c.orden ?? 1)
  };
}

export function normalizarProducto(p) {
  if (!p) return null;
  return {
    id: String(p.id),
    localId: String(p.localId),
    categoriaId: String(p.categoriaId),
    nombre: p.nombre,
    descripcion: p.descripcion ?? '',
    precio: Number(p.precio ?? 0),
    fotografia: p.fotografia ?? '',
    tiempoPreparacionMin: Number(p.tiempoPreparacionMin ?? 5),
    disponibilidad: p.disponibilidad ?? 'disponible',
    gruposOpciones: Array.isArray(p.gruposOpciones)
      ? p.gruposOpciones.map((g) => ({
          id: String(g.id),
          nombre: g.nombre,
          obligatorio: Boolean(g.obligatorio),
          tipo: g.tipo ?? 'unica',
          maxSeleccion: Number(g.maxSeleccion ?? 1),
          opciones: Array.isArray(g.opciones)
            ? g.opciones.map((o) => ({
                id: String(o.id),
                nombre: o.nombre,
                precioAdicional: Number(o.precioAdicional ?? 0)
              }))
            : []
        }))
      : []
  };
}

export function normalizarPedido(p) {
  if (!p) return null;
  const comensal = p.comensal || null;
  const comensalNombre = comensal
    ? `${comensal.nombres ?? ''} ${comensal.apellidos ?? ''}`.trim()
    : p.comensalNombre ?? 'Comensal';

  const items = Array.isArray(p.detalles)
    ? p.detalles.map((d) => ({
        itemCarritoId: `det-${d.id}`,
        productoId: String(d.productoId),
        nombre: d.producto?.nombre ?? 'Producto',
        fotografia: d.producto?.fotografia ?? '',
        precioBase: Number(d.producto?.precio ?? d.precioUnitario ?? 0),
        precioUnitario: Number(d.precioUnitario ?? 0),
        cantidad: Number(d.cantidad ?? 1),
        opcionesSeleccionadas: Array.isArray(d.opcionesSeleccionadas) ? d.opcionesSeleccionadas : [],
        nota: d.nota ?? '',
        subtotal: Number(d.subtotal ?? 0)
      }))
    : Array.isArray(p.items)
      ? p.items
      : [];

  return {
    id: String(p.id),
    codigoPedido: p.codigoPedido,
    comensalId: String(p.comensalId),
    comensalNombre,
    comensalCorreo: comensal?.correo ?? '',
    comensalTelefono: comensal?.telefono ?? '',
    comensalHistorial: comensal
      ? `${comensal.pedidosTotales ?? 0} pedidos · ${comensal.pedidosNoRecogidos ?? 0} no recogidos`
      : '',
    localId: String(p.localId),
    items,
    total: Number(p.total ?? 0),
    horaRecojo: p.horaRecojo,
    horaRecibido: p.horaRecibido ?? null,
    horaPreparacion: p.horaPreparacion ?? null,
    horaListo: p.horaListo ?? null,
    horaEntrega: p.horaEntrega ?? null,
    fechaPedido: p.fechaPedido,
    fechaHoraCreacion: p.fechaHoraCreacion,
    estado: p.estado,
    minutosRestantes: Number(p.minutosRestantes ?? 0),
    vencido: Boolean(p.vencido),
    vencidoMinutos: Number(p.vencidoMinutos ?? 0),
    categoriaRechazo: p.categoriaRechazo ?? null,
    motivoRechazo: p.motivoRechazo ?? null,
    motivoCancelacion: p.motivoCancelacion ?? null,
    calificado: Boolean(p.calificado)
  };
}

export function normalizarValoracion(v) {
  if (!v) return null;
  const comensal = v.comensal || null;
  return {
    id: String(v.id),
    pedidoId: String(v.pedidoId),
    comensalId: String(v.comensalId),
    comensalNombre: comensal
      ? `${comensal.nombres ?? ''} ${comensal.apellidos ?? ''}`.trim()
      : 'Comensal',
    localId: String(v.localId),
    puntajeLocal: Number(v.puntajeLocal ?? 0),
    comentarioLocal: v.comentarioLocal ?? '',
    fechaCalificacion: v.fechaCalificacion,
    fechaEditableHasta: v.fechaEditableHasta ?? null,
    productos: Array.isArray(v.productosCalificados)
      ? v.productosCalificados.map((vp) => ({
          productoId: String(vp.productoId),
          nombre: vp.producto?.nombre ?? 'Producto',
          puntaje: Number(vp.puntaje ?? 0),
          comentario: vp.comentario ?? ''
        }))
      : []
  };
}

function upsertInMemory(collectionName, item, prepend = false) {
  if (!item) return null;
  const list = memoryStore[collectionName];
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx !== -1) {
    memoryStore[collectionName] = list.map((x, i) => (i === idx ? item : x));
  } else {
    memoryStore[collectionName] = prepend ? [item, ...list] : [...list, item];
  }
  emitStorageUpdate(collectionName);
  return item;
}

/* ==================== SINCRONIZACIÓN TOTAL CON EL BACKEND ==================== */

export async function syncAllFromBackend() {
  try {
    const [locales, categorias, productos, pedidos, valoraciones, usuarios] = await Promise.all([
      api.get('/locales'),
      api.get('/categorias'),
      api.get('/productos'),
      api.get('/pedidos'),
      api.get('/valoraciones'),
      api.get('/usuarios')
    ]);

    memoryStore.locales = Array.isArray(locales) ? locales.map(normalizarLocal) : [];
    memoryStore.categorias = Array.isArray(categorias) ? categorias.map(normalizarCategoria) : [];
    memoryStore.productos = Array.isArray(productos) ? productos.map(normalizarProducto) : [];
    memoryStore.pedidos = Array.isArray(pedidos) ? pedidos.map(normalizarPedido) : [];
    memoryStore.valoraciones = Array.isArray(valoraciones) ? valoraciones.map(normalizarValoracion) : [];
    memoryStore.usuarios = Array.isArray(usuarios) ? usuarios.map(normalizarUsuario) : [];

    setBackendStatus(true);
    emitStorageUpdate('all');
    return true;
  } catch (error) {
    console.warn('Backend no disponible. Se limpiaron los datos en memoria.', error?.message);
    clearAllMemoryData();
    return false;
  }
}

export function initializeStorage() {
  clearLegacyBusinessStorage();
  return syncAllFromBackend();
}

/* ==================== USUARIOS / SESIÓN ==================== */
export const usuariosService = {
  getAll: () => memoryStore.usuarios,
  getById: (id) => memoryStore.usuarios.find((u) => u.id === String(id)) || null,
  getByEmail: (email) =>
    memoryStore.usuarios.find((u) => u.correo.toLowerCase() === String(email).trim().toLowerCase()) || null,

  async create(nuevoUsuario) {
    try {
      const creado = await api.post('/usuarios', nuevoUsuario);
      return upsertInMemory('usuarios', normalizarUsuario(creado));
    } catch (error) {
      handleApiError(error);
    }
  },

  async update(id, updates) {
    try {
      const actualizado = await api.put(`/usuarios/${id}`, updates);
      return upsertInMemory('usuarios', normalizarUsuario(actualizado));
    } catch (error) {
      handleApiError(error);
    }
  },

  async toggleBloqueo(id, motivoBloqueo) {
    try {
      const actualizado = await api.patch(`/usuarios/${id}/bloqueo`, { motivoBloqueo });
      return upsertInMemory('usuarios', normalizarUsuario(actualizado));
    } catch (error) {
      handleApiError(error);
    }
  },

  getCurrentSession: () => {
    try {
      const data = localStorage.getItem(SESSION_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  setCurrentSession: (usuario) => {
    if (usuario) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(usuario));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
    window.dispatchEvent(new CustomEvent('pw_session_changed', { detail: usuario }));
  }
};

/* ==================== LOCALES ==================== */
export const localesService = {
  getAll: () => memoryStore.locales,
  getById: (id) => memoryStore.locales.find((l) => l.id === String(id)) || null,

  async create(nuevoLocal) {
    try {
      const creado = await api.post('/locales', nuevoLocal);
      return upsertInMemory('locales', normalizarLocal(creado));
    } catch (error) {
      handleApiError(error);
    }
  },

  async update(id, updates) {
    try {
      const actualizado = await api.put(`/locales/${id}`, updates);
      return upsertInMemory('locales', normalizarLocal(actualizado));
    } catch (error) {
      handleApiError(error);
    }
  },

  async updateEstado(id, nuevoEstado, motivo = null) {
    try {
      const actualizado = await api.patch(`/locales/${id}/estado`, {
        estado: nuevoEstado,
        motivoSuspension: nuevoEstado === 'suspendido' ? motivo : null
      });
      return upsertInMemory('locales', normalizarLocal(actualizado));
    } catch (error) {
      handleApiError(error);
    }
  }
};

/* ==================== CATEGORÍAS Y PRODUCTOS ==================== */
export const productosService = {
  getCategorias: (localId) => {
    const cats = memoryStore.categorias;
    return localId
      ? cats.filter((c) => c.localId === String(localId)).sort((a, b) => a.orden - b.orden)
      : cats;
  },

  async crearCategoria(localId, nombre) {
    try {
      const creada = await api.post('/categorias', {
        localId: Number(localId),
        nombre: String(nombre).trim()
      });
      return upsertInMemory('categorias', normalizarCategoria(creada));
    } catch (error) {
      handleApiError(error);
    }
  },

  async editarCategoria(_localId, categoriaId, nombre) {
    try {
      const actualizada = await api.put(`/categorias/${categoriaId}`, {
        nombre: String(nombre).trim()
      });
      return upsertInMemory('categorias', normalizarCategoria(actualizada));
    } catch (error) {
      handleApiError(error);
    }
  },

  async eliminarCategoria(_localId, categoriaId) {
    try {
      await api.delete(`/categorias/${categoriaId}`);
      memoryStore.categorias = memoryStore.categorias.filter((c) => c.id !== String(categoriaId));
      emitStorageUpdate('categorias');
      return true;
    } catch (error) {
      handleApiError(error);
    }
  },

  getAll: () => memoryStore.productos,

  getByLocal: (localId) => memoryStore.productos.filter((p) => p.localId === String(localId)),

  getById: (id) => memoryStore.productos.find((p) => p.id === String(id)) || null,

  async save(producto) {
    try {
      const existe = producto.id && memoryStore.productos.some((p) => p.id === String(producto.id));
      const payload = {
        localId: Number(producto.localId),
        categoriaId: Number(producto.categoriaId),
        nombre: producto.nombre,
        descripcion: producto.descripcion ?? '',
        precio: Number(producto.precio),
        fotografia: producto.fotografia ?? '',
        tiempoPreparacionMin: Number(producto.tiempoPreparacionMin ?? 5),
        disponibilidad: producto.disponibilidad ?? 'disponible'
      };

      if (Array.isArray(producto.gruposOpciones)) {
        payload.gruposOpciones = producto.gruposOpciones.map((g) => ({
          nombre: g.nombre,
          obligatorio: Boolean(g.obligatorio),
          tipo: g.tipo || 'unica',
          maxSeleccion: Number(g.maxSeleccion ?? 1),
          opciones: (g.opciones || []).map((o) => ({
            nombre: o.nombre,
            precioAdicional: Number(o.precioAdicional ?? 0)
          }))
        }));
      }

      const resultado = existe
        ? await api.put(`/productos/${producto.id}`, payload)
        : await api.post('/productos', payload);

      return upsertInMemory('productos', normalizarProducto(resultado));
    } catch (error) {
      handleApiError(error);
    }
  },

  async updateDisponibilidad(id, disponibilidad) {
    try {
      const actualizado = await api.patch(`/productos/${id}/disponibilidad`, { disponibilidad });
      return upsertInMemory('productos', normalizarProducto(actualizado));
    } catch (error) {
      handleApiError(error);
    }
  },

  async delete(id) {
    try {
      await api.delete(`/productos/${id}`);
      memoryStore.productos = memoryStore.productos.filter((p) => p.id !== String(id));
      emitStorageUpdate('productos');
      return true;
    } catch (error) {
      handleApiError(error);
    }
  }
};

/* ==================== PEDIDOS (HU-4 y HU-5) ==================== */
export const pedidosService = {
  getAll: () => memoryStore.pedidos,

  getByComensal: (comensalId) =>
    memoryStore.pedidos.filter((p) => p.comensalId === String(comensalId)),

  getByLocal: (localId) =>
    memoryStore.pedidos.filter((p) => p.localId === String(localId)),

  getById: (id) =>
    memoryStore.pedidos.find((p) => p.id === String(id)) || null,

  getByCodigo: (codigo, localId = null) => {
    const raw = String(codigo || '').trim().toUpperCase();
    const normalized = raw.startsWith('PED-') ? raw : `PED-${raw}`;
    return (
      memoryStore.pedidos.find((p) => {
        const matchesCode =
          p.codigoPedido.toUpperCase() === normalized || p.codigoPedido.toUpperCase() === raw;
        const matchesLocal = localId ? p.localId === String(localId) : true;
        return matchesCode && matchesLocal;
      }) || null
    );
  },

  async create(pedidoData) {
    try {
      const payload = {
        comensalId: Number(pedidoData.comensalId),
        localId: Number(pedidoData.localId),
        horaRecojo: pedidoData.horaRecojo,
        fechaPedido: pedidoData.fechaPedido,
        minutosRestantes: pedidoData.minutosRestantes ?? 20,
        items: (pedidoData.items || []).map((item) => ({
          productoId: Number(item.productoId),
          cantidad: Number(item.cantidad || 1),
          opcionesSeleccionadas: item.opcionesSeleccionadas || [],
          nota: item.nota || ''
        }))
      };

      const creado = await api.post('/pedidos', payload);
      return upsertInMemory('pedidos', normalizarPedido(creado), true);
    } catch (error) {
      handleApiError(error);
    }
  },

  async updateEstado(id, nuevoEstado, extra = {}) {
    try {
      const actualizado = await api.patch(`/pedidos/${id}/estado`, {
        estado: nuevoEstado,
        ...extra
      });
      return upsertInMemory('pedidos', normalizarPedido(actualizado));
    } catch (error) {
      handleApiError(error);
    }
  },

  pasarAPreparacion: (id) => pedidosService.updateEstado(id, 'en_preparacion'),

  marcarComoListo: (id) => pedidosService.updateEstado(id, 'listo'),

  volverARecibido: (id) => pedidosService.updateEstado(id, 'recibido'),

  volverAPreparacion: (id) => pedidosService.updateEstado(id, 'en_preparacion'),

  rechazar: (id, categoriaRechazo, motivoRechazo) =>
    pedidosService.updateEstado(id, 'rechazado', { categoriaRechazo, motivoRechazo }),

  cancelar: (id, motivoCancelacion) =>
    pedidosService.updateEstado(id, 'cancelado', { motivoCancelacion }),

  marcarNoRecogido: (id) => pedidosService.updateEstado(id, 'no_recogido'),

  entregar: (id, horaEntrega = null) =>
    pedidosService.updateEstado(id, 'entregado', horaEntrega ? { horaEntrega } : {})
};

/* ==================== VALORACIONES ==================== */
export const valoracionesService = {
  getAll: () => memoryStore.valoraciones,

  getByLocal: (localId) =>
    memoryStore.valoraciones.filter((v) => v.localId === String(localId)),

  async create(nuevaValoracion) {
    try {
      const payload = {
        pedidoId: Number(nuevaValoracion.pedidoId),
        comensalId: Number(nuevaValoracion.comensalId),
        localId: Number(nuevaValoracion.localId),
        puntajeLocal: Number(nuevaValoracion.puntajeLocal),
        comentarioLocal: nuevaValoracion.comentarioLocal ?? '',
        productos: (nuevaValoracion.productos || []).map((p) => ({
          productoId: Number(p.productoId),
          puntaje: Number(p.puntaje),
          comentario: p.comentario ?? ''
        }))
      };

      const creada = await api.post('/valoraciones', payload);
      const normalizada = upsertInMemory('valoraciones', normalizarValoracion(creada), true);
      await syncAllFromBackend();
      return normalizada;
    } catch (error) {
      handleApiError(error);
    }
  }
};
