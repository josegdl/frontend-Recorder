const API_BASE_URL = (import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');

/**
 * Encabezados comunes para peticiones JSON.
 * La autenticación se maneja mediante Cookies HttpOnly protegidas contra XSS
 * por lo que NO se expone ni almacena ningún token en JavaScript ni en localStorage.
 */
const getDefaultHeaders = () => ({
  'Content-Type': 'application/json',
});

/**
 * Inicia sesión contra el backend.
 * El token JWT es almacenado de forma automática y segura por el navegador
 * en una cookie HttpOnly; SameSite=Lax.
 * @param {string} username 
 * @param {string} password 
 * @returns {Promise<{username: string, role: string}>}
 */
export const login = async (username, password) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include', // Envía y recibe cookies HttpOnly
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.message || 'Usuario o contraseña incorrectos');
  }

  const data = await response.json();
  localStorage.setItem('username', data.username);
  localStorage.setItem('role', data.role);
  return data;
};

/**
 * Cierra la sesión tanto en el backend (destruyendo la cookie HttpOnly)
 * como en el estado local.
 */
export const logout = async () => {
  try {
    await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
      method: 'POST',
      credentials: 'include',
    });
  } catch (err) {
    console.warn('Error al notificar logout al backend:', err);
  } finally {
    localStorage.removeItem('username');
    localStorage.removeItem('role');
  }
};

/**
 * Verifica si el usuario tiene una sesión activa mediante la cookie HttpOnly.
 * @returns {Promise<{username: string, role: string} | null>}
 */
export const checkSession = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
      method: 'GET',
      credentials: 'include',
    });
    if (response.ok) {
      const data = await response.json();
      localStorage.setItem('username', data.username);
      localStorage.setItem('role', data.role);
      return data;
    }
  } catch (e) {
    console.debug('No hay sesión activa o backend desconectado:', e);
  }
  localStorage.removeItem('username');
  localStorage.removeItem('role');
  return null;
};

/**
 * Obtiene la lista de canales autorizados para el usuario actual.
 */
export const getChannels = async () => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels`, {
    method: 'GET',
    headers: getDefaultHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    throw new Error('Error al obtener los canales');
  }
  return response.json();
};

/**
 * Inicia la grabación de un canal.
 */
export const startChannel = async (id) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/${id}/start`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al iniciar la grabación');
  }
  return response.json().catch(() => ({}));
};

/**
 * Detiene la grabación de un canal.
 */
export const stopChannel = async (id) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/${id}/stop`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al detener la grabación');
  }
  return response.json().catch(() => ({}));
};

/**
 * Activa el reemisor en vivo hacia Nginx HLS para previsualizar un canal
 * (YouTube, Facebook o página web) en MultiView sin iniciar grabación en disco.
 * @param {number|string} id - Identificador del canal
 */
export const startChannelPreview = async (id) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/${id}/preview`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al activar la vista previa del canal');
  }
  return response.json().catch(() => ({}));
};

/**
 * Inicia concurrentemente una lista de canales seleccionados.
 * @param {Array<number|string>} channelIds
 * @returns {Promise<any>}
 */
export const bulkStartChannels = async (channelIds) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/bulk-start`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include',
    body: JSON.stringify({ channelIds }),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al iniciar la selección de canales');
  }
  return response.json().catch(() => ({}));
};

/**
 * Detiene concurrentemente una lista de canales seleccionados.
 * @param {Array<number|string>} channelIds
 * @returns {Promise<any>}
 */
export const bulkStopChannels = async (channelIds) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/bulk-stop`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include',
    body: JSON.stringify({ channelIds }),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al detener la selección de canales');
  }
  return response.json().catch(() => ({}));
};

/**
 * Registra un nuevo canal de grabación.
 * @param {Object} channelData
 * @returns {Promise<Object>}
 */
export const createChannel = async (channelData) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include',
    body: JSON.stringify(channelData),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al registrar el canal');
  }
  return response.json().catch(() => ({}));
};

/**
 * Actualiza la configuración de un canal existente.
 * @param {number|string} id
 * @param {Object} channelData
 * @returns {Promise<Object>}
 */
export const updateChannel = async (id, channelData) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/${id}`, {
    method: 'PUT',
    headers: getDefaultHeaders(),
    credentials: 'include',
    body: JSON.stringify(channelData),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al actualizar el canal');
  }
  return response.json().catch(() => ({}));
};

/**
 * Elimina un canal de grabación permanentemente del sistema (exclusivo para perfil ADMIN).
 * @param {number|string} id - Identificador del canal
 * @returns {Promise<void>}
 */
export const deleteChannel = async (id) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/${id}`, {
    method: 'DELETE',
    headers: getDefaultHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || 'Error al eliminar el canal');
  }
};

/**
 * Consulta el estado de grabación de un canal.
 */
export const getChannelStatus = async (id) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/monitoring/${id}/status`, {
    method: 'GET',
    headers: getDefaultHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    throw new Error('Error al consultar estado');
  }
  return response.json();
};

/**
 * Consulta en paralelo el estado real de grabación de múltiples canales.
 * @param {Array<number|string>} channelIds
 * @returns {Promise<Record<string, string>>} Mapa de channelId -> status
 */
export const getMultipleChannelStatuses = async (channelIds) => {
  if (!channelIds || channelIds.length === 0) return {};
  const results = await Promise.allSettled(
    channelIds.map((id) => getChannelStatus(id))
  );
  const statusMap = {};
  results.forEach((res) => {
    if (res.status === 'fulfilled' && res.value && res.value.channelId !== undefined) {
      statusMap[res.value.channelId] = res.value.status;
    }
  });
  return statusMap;
};

/**
 * Extrae la URL de un stream multimedia (.m3u8, audio, etc.) desde una página web contenedora
 * mediante el extractor con Chromium Headless / Playwright y yt-dlp del backend.
 * @param {string} url - URL de la página web a escanear
 * @returns {Promise<{streamUrl: string, audioUrl?: string, detectedType?: string, suggestedFormat?: string, protocol?: string, headers?: object}>}
 */
export const extractStreamFromPage = async (url) => {
  const response = await fetch(`${API_BASE_URL}/api/v1/channels/extract-stream`, {
    method: 'POST',
    headers: getDefaultHeaders(),
    credentials: 'include',
    body: JSON.stringify({ url }),
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      await logout();
      window.location.reload();
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || err.error || 'No fue posible extraer un stream de la página web');
  }

  return response.json();
};
