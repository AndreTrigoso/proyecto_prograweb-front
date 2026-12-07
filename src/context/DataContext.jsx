import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  localesService,
  productosService,
  pedidosService,
  valoracionesService,
  usuariosService,
  syncAllFromBackend,
  isBackendOnline
} from '../services/storageService';

const DataContext = createContext();

export function DataProvider({ children }) {
  const [locales, setLocales] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [productos, setProductos] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [valoraciones, setValoraciones] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(true);
  const [backendOnline, setBackendOnline] = useState(() => isBackendOnline());

  const readFromMemory = useCallback(() => {
    setLocales([...localesService.getAll()]);
    setCategorias([...productosService.getCategorias()]);
    setProductos([...productosService.getAll()]);
    setPedidos([...pedidosService.getAll()]);
    setValoraciones([...valoracionesService.getAll()]);
    setUsuarios([...usuariosService.getAll()]);
    setBackendOnline(isBackendOnline());
  }, []);

  const refreshAll = useCallback(async () => {
    const ok = await syncAllFromBackend();
    readFromMemory();
    setLoading(false);
    return ok;
  }, [readFromMemory]);

  useEffect(() => {
    refreshAll();

    const handleStorageUpdate = () => readFromMemory();
    const handleBackendStatus = (e) => {
      setBackendOnline(Boolean(e.detail?.online));
    };
    const handleFocus = () => {
      syncAllFromBackend().then(readFromMemory);
    };

    window.addEventListener('pw_storage_updated', handleStorageUpdate);
    window.addEventListener('pw_backend_status', handleBackendStatus);
    window.addEventListener('focus', handleFocus);

    // Verifica periódicamente la conexión con el backend para reflejar cambios o desconexión en vivo.
    const interval = setInterval(() => {
      syncAllFromBackend().then(readFromMemory);
    }, 10000);

    return () => {
      window.removeEventListener('pw_storage_updated', handleStorageUpdate);
      window.removeEventListener('pw_backend_status', handleBackendStatus);
      window.removeEventListener('focus', handleFocus);
      clearInterval(interval);
    };
  }, [refreshAll, readFromMemory]);

  const resetToSeeds = async () => {
    await refreshAll();
  };

  return (
    <DataContext.Provider value={{
      locales,
      categorias,
      productos,
      pedidos,
      valoraciones,
      usuarios,
      loading,
      backendOnline,
      refreshAll,
      resetToSeeds
    }}>
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData debe ser usado dentro de un DataProvider');
  }
  return context;
}
