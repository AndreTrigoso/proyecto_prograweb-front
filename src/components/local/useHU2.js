/*Hook personalizado que conecta las pantallas de HU-2 con la sesión, los datos compartidos y el backend REST.*/

import { useAuth } from "../../context/AuthContext";
import { useData } from "../../context/DataContext";
import { localesService } from "../../services/storageService";

export function useHU2() {
  const { currentUser, currentRole } = useAuth();
  const { locales, categorias, productos } = useData();

  const localId =
    currentRole === "local"
      ? currentUser?.localId ?? null
      : null;

  const local = locales.find(
    item => item.id === localId
  ) ?? null;

  const productosLocal = productos.filter(
    producto => producto.localId === localId
  );

  const categoriasLocal = categorias
    .filter(cat => cat.localId === localId)
    .sort((a, b) => a.orden - b.orden);

  function verificarLocal() {
    if (!localId || !local) {
      throw new Error(
        "No hay un local válido asociado a la sesión."
      );
    }
  }

  async function actualizarPerfil(cambios) {
    verificarLocal();

    const permitido = [
      "nombreComercial",
      "descripcion",
      "ubicacionCampus",
      "logotipo",
      "fotografias"
    ];

    const datos = Object.fromEntries(
      Object.entries(cambios).filter(
        ([campo]) => permitido.includes(campo)
      )
    );

    const resultado = await localesService.update(
      localId,
      datos
    );

    if (!resultado) {
      throw new Error(
        "No se pudo actualizar el perfil del local."
      );
    }

    return resultado;
  }

  async function actualizarHorario(horarioAtencion) {
    verificarLocal();

    const resultado = await localesService.update(
      localId,
      { horarioAtencion }
    );

    if (!resultado) {
      throw new Error(
        "No se pudo actualizar el horario."
      );
    }

    return resultado;
  }

  async function cambiarEstadoLocal(nuevoEstado, motivo = null) {
    verificarLocal();

    const estadosPermitidos = [
      "abierto",
      "suspendido",
      "cerrado"
    ];

    if (!estadosPermitidos.includes(nuevoEstado)) {
      throw new Error("Estado del local no válido.");
    }

    const resultado = await localesService.updateEstado(
      localId,
      nuevoEstado,
      motivo
    );

    if (!resultado) {
      throw new Error(
        "No se pudo cambiar el estado del local."
      );
    }

    return resultado;
  }

  return {
    localId,
    local,
    categoriasLocal,
    productosLocal,
    actualizarPerfil,
    actualizarHorario,
    cambiarEstadoLocal
  };
}
