import api from './api.js';
import { ApiError } from './ApiError.js';
import {
  usuariosService,
  localesService,
  normalizarUsuario,
  syncAllFromBackend
} from './storageService';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { intentosRepository, versionesRepository } from '../repositories/securityRepository.js';
import {
  digits,
  formatPhone,
  validateDinerRegistration,
  validateLocalRegistration,
  validateProfile,
  validateChangePassword,
  validateNewPassword
} from '../utils/validators.js';

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 5;

export const CUENTAS_DEMO = [
  { rol: 'Comensal', correo: 'mateo.rojas@aloe.ulima.edu.pe' },
  { rol: 'Local', correo: 'contacto@cafeteriacentral.pe' },
  { rol: 'Administrador', correo: 'admin@ulima.edu.pe' }
];

const normalizar = (correo) => String(correo).trim().toLowerCase();

function exigirValido(errores) {
  const [campo] = Object.keys(errores);
  if (campo) throw new ApiError('VALIDATION', errores[campo], { field: campo, status: 422 });
}

const horarioInicial = () =>
  ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'].map((dia, i) => ({
    dia,
    abierto: i < 5,
    horaApertura: '08:00',
    horaCierre: '18:00'
  }));

export const authService = {
  restoreSession() {
    const { usuario, meta, pestanaActiva } = sessionRepository.current();
    if (!usuario) return null;
    if (meta && !meta.recordar && !pestanaActiva) {
      sessionRepository.clear();
      return null;
    }
    return usuario;
  },

  // Verifica la sesión guardada contra el backend real.
  // Si el backend está apagado o la cuenta ya no existe/fue bloqueada, limpia la sesión.
  async verifySession() {
    const actual = this.restoreSession();
    if (!actual) return null;
    try {
      const respuesta = await api.get(`/usuarios/${actual.id}`);
      const usuario = normalizarUsuario(respuesta);
      if (!usuario || usuario.estadoCuenta === 'bloqueado') {
        sessionRepository.clear();
        return null;
      }
      sessionRepository.updateUser(usuario);
      return usuario;
    } catch {
      sessionRepository.clear();
      return null;
    }
  },

  async login({ email, password, remember }) {
    const correo = normalizar(email);
    const intentos = intentosRepository.get(correo);
    if (intentos.bloqueadoHasta > Date.now()) {
      const minutos = Math.ceil((intentos.bloqueadoHasta - Date.now()) / 60000);
      throw new ApiError('LOCKED', `Demasiados intentos fallidos. Vuelve a intentarlo en ${minutos} min.`, { status: 429 });
    }

    try {
      const respuesta = await api.post('/usuarios/login', { correo, password });
      intentosRepository.clear(correo);
      const sesion = normalizarUsuario(respuesta);
      sessionRepository.start(sesion, versionesRepository.get(sesion.id), Boolean(remember));
      await syncAllFromBackend();
      return sesion;
    } catch (err) {
      if (err?.isNetworkError || err?.status === 0) {
        throw new ApiError(
          'BACKEND_OFFLINE',
          'No se pudo conectar con el servidor backend. Verifica que el backend esté encendido.',
          { status: 503 }
        );
      }

      if (err?.status === 403) {
        throw new ApiError('BLOCKED', err.message || 'Tu cuenta está bloqueada.', { status: 403 });
      }

      if (err?.status === 401) {
        const cantidad = intentos.cantidad + 1;
        const bloqueadoHasta = cantidad >= MAX_INTENTOS ? Date.now() + MINUTOS_BLOQUEO * 60000 : 0;
        intentosRepository.set(correo, { cantidad: bloqueadoHasta ? 0 : cantidad, bloqueadoHasta });
        if (bloqueadoHasta) {
          throw new ApiError('LOCKED', `Superaste los ${MAX_INTENTOS} intentos. Espera ${MINUTOS_BLOQUEO} minutos para volver a intentar.`, { status: 429 });
        }
        const quedan = MAX_INTENTOS - cantidad;
        throw new ApiError(
          'INVALID_CREDENTIALS',
          `Correo o contraseña incorrectos. Te quedan ${quedan} ${quedan === 1 ? 'intento' : 'intentos'}.`,
          { status: 401 }
        );
      }

      throw new ApiError('LOGIN_ERROR', err?.message || 'No pudimos iniciar sesión.', { status: err?.status || 500 });
    }
  },

  logout() {
    sessionRepository.clear();
  },

  async registerDiner(valores) {
    exigirValido(validateDinerRegistration(valores));
    const correo = normalizar(valores.email);

    try {
      const creado = await usuariosService.create({
        rol: 'comensal',
        correo,
        password: valores.password,
        telefono: formatPhone(valores.phone),
        nombres: valores.firstName.trim(),
        apellidos: valores.lastName.trim(),
        pedidosTotales: 0,
        pedidosNoRecogidos: 0,
        localId: null
      });
      return creado;
    } catch (err) {
      if (err?.isNetworkError || err?.status === 0) {
        throw new ApiError('BACKEND_OFFLINE', 'No se pudo conectar con el backend.', { status: 503 });
      }
      if (err?.message?.toLowerCase().includes('correo')) {
        throw new ApiError('EMAIL_TAKEN', err.message, { field: 'email', status: 409 });
      }
      throw new ApiError('REGISTER_ERROR', err?.message || 'No se pudo registrar la cuenta.', { status: 400 });
    }
  },

  async registerLocal(valores) {
    exigirValido(validateLocalRegistration(valores));
    const correo = normalizar(valores.email);
    const ruc = digits(valores.ruc);
    const nombreComercial = valores.businessName.trim();

    try {
      const respuesta = await api.post('/usuarios/registro-local', {
        local: {
          nombreComercial,
          ruc,
          sede: valores.sede,
          ubicacionCampus: valores.campusLocation.trim(),
          correo,
          telefono: formatPhone(valores.phone),
          descripcion: '',
          logotipo: valores.logo ?? '',
          fotografias: [],
          tiempoEstimadoMin: 15,
          estado: 'cerrado',
          motivoSuspension: null,
          horarioAtencion: horarioInicial()
        },
        usuario: {
          correo,
          password: valores.password,
          telefono: formatPhone(valores.phone),
          nombres: 'Encargado',
          apellidos: nombreComercial
        }
      });

      await syncAllFromBackend();
      return normalizarUsuario(respuesta.usuario);
    } catch (err) {
      if (err?.isNetworkError || err?.status === 0) {
        throw new ApiError('BACKEND_OFFLINE', 'No se pudo conectar con el backend.', { status: 503 });
      }
      if (err?.message?.toLowerCase().includes('ruc')) {
        throw new ApiError('RUC_TAKEN', err.message, { field: 'ruc', status: 409 });
      }
      if (err?.message?.toLowerCase().includes('correo')) {
        throw new ApiError('EMAIL_TAKEN', err.message, { field: 'email', status: 409 });
      }
      throw new ApiError('REGISTER_ERROR', err?.message || 'No se pudo registrar el local.', { status: 400 });
    }
  },

  async resendVerification() {
    return { ok: true };
  },

  async requestPasswordReset(email) {
    const correo = normalizar(email);
    try {
      return await api.post('/usuarios/recuperar', { correo });
    } catch (err) {
      if (err?.isNetworkError || err?.status === 0) {
        throw new ApiError('BACKEND_OFFLINE', 'No se pudo conectar con el backend.', { status: 503 });
      }
      throw new ApiError('RESET_ERROR', err?.message || 'No se pudo solicitar el restablecimiento.', { status: 400 });
    }
  },

  async validateResetTokenAsync(valor) {
    if (!valor) return false;
    try {
      const res = await api.get(`/usuarios/recuperar/${valor}`);
      return Boolean(res?.valido);
    } catch {
      return false;
    }
  },

  validateResetToken(valor) {
    return Boolean(valor && String(valor).length >= 16);
  },

  async resetPassword({ token, password, confirm }) {
    exigirValido(validateNewPassword({ password, confirm }));
    try {
      return await api.post('/usuarios/restablecer', { token, password });
    } catch (err) {
      if (err?.status === 410) {
        throw new ApiError('TOKEN_INVALID', err.message, { status: 410 });
      }
      throw new ApiError('RESET_ERROR', err?.message || 'No se pudo restablecer la contraseña.', { status: 400 });
    }
  },

  async updateProfile(usuarioId, valores) {
    const actual = usuariosService.getById(usuarioId) || usuariosService.getCurrentSession();
    if (!actual) throw new ApiError('NO_AUTENTICADO', 'Sesión no válida.', { status: 401 });
    exigirValido(validateProfile(valores, actual.rol));

    let cambios;
    if (actual.rol === 'local') {
      const nombreComercial = valores.businessName.trim();
      await localesService.update(actual.localId, {
        nombreComercial,
        sede: valores.sede,
        ubicacionCampus: valores.campusLocation.trim(),
        telefono: formatPhone(valores.phone)
      });
      cambios = { apellidos: nombreComercial, telefono: formatPhone(valores.phone) };
    } else {
      cambios = {
        nombres: valores.firstName.trim(),
        apellidos: valores.lastName.trim(),
        telefono: formatPhone(valores.phone)
      };
    }

    const sesion = await usuariosService.update(usuarioId, cambios);
    sessionRepository.updateUser(sesion);
    return sesion;
  },

  async changePassword(usuarioId, { current, next, confirm }) {
    exigirValido(validateChangePassword({ current, next, confirm }));
    try {
      const actualizado = await api.patch(`/usuarios/${usuarioId}/password`, {
        actual: current,
        nueva: next
      });
      sessionRepository.setVersion(versionesRepository.bump(usuarioId));
      return normalizarUsuario(actualizado);
    } catch (err) {
      if (err?.isNetworkError || err?.status === 0) {
        throw new ApiError('BACKEND_OFFLINE', 'No se pudo conectar con el backend.', { status: 503 });
      }
      throw new ApiError('WRONG_PASSWORD', err?.message || 'La contraseña actual no es correcta.', {
        field: 'current',
        status: 401
      });
    }
  }
};
