import React, { useState, useEffect, useCallback } from 'react';
import {
  Play,
  Square,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Video,
  HardDrive,
  Clock,
  Pencil,
  Trash2,
  Layers,
  User,
  Copy,
  Check,
} from 'lucide-react';
import {
  getChannels,
  startChannel,
  stopChannel,
  deleteChannel,
  bulkStartChannels,
  bulkStopChannels,
  getMultipleChannelStatuses,
} from '../services/api';
import EditChannelModal from './EditChannelModal';

/**
 * Componente de pantalla: INICIO
 * Muestra el dashboard de grabaciones activas, listado en vivo de canales,
 * selección masiva de canales ("Iniciar Selección") y edición completa de canales.
 */
export default function Inicio({ onNavigate, role }) {
  const [channels, setChannels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [actionLoading, setActionLoading] = useState({});
  const [feedback, setFeedback] = useState(null);

  // Selección masiva
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);

  // Modal de edición
  const [editingChannel, setEditingChannel] = useState(null);

  // Modal de confirmación de eliminación
  const [deletingChannel, setDeletingChannel] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Copiado al portapapeles
  const [copiedId, setCopiedId] = useState(null);

  const isAdmin = role === 'ADMIN';

  const fetchChannels = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const data = await getChannels();
      const list = Array.isArray(data) ? data : (data.channels || data.content || []);
      setChannels(list);
    } catch (err) {
      console.error('Error al cargar canales:', err);
      setError(err.message || 'No fue posible conectar con el servicio de grabaciones');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchChannels();
  }, [fetchChannels]);

  // Sondeo periódico en tiempo real de estados de grabación (cada 5s)
  useEffect(() => {
    let timer = null;

    const pollStatuses = async () => {
      if (document.hidden || channels.length === 0) return;
      const ids = channels.map((c) => c.id || c.code || c.canalId).filter(Boolean);
      if (ids.length === 0) return;

      try {
        const statusMap = await getMultipleChannelStatuses(ids);
        if (statusMap && Object.keys(statusMap).length > 0) {
          setChannels((prev) =>
            prev.map((c) => {
              const cId = c.id || c.code || c.canalId;
              const newStatus = statusMap[cId];
              if (newStatus && newStatus !== c.status) {
                const isRec = newStatus === 'RECORDING';
                return {
                  ...c,
                  status: newStatus,
                  active: isRec,
                  activo: isRec,
                };
              }
              return c;
            })
          );
        }
      } catch (e) {
        console.debug('Fallo transitorio en sondeo de estados en Inicio:', e);
      }
    };

    timer = setInterval(pollStatuses, 5000);

    const handleVisibility = () => {
      if (!document.hidden) {
        pollStatuses();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [channels]);

  const showFeedback = (text, type = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => {
      setFeedback(null);
    }, 4500);
  };

  const handleStart = async (channelId) => {
    setActionLoading((prev) => ({ ...prev, [channelId]: 'start' }));
    try {
      await startChannel(channelId);
      showFeedback(`Grabación iniciada para el canal #${channelId}`, 'success');
      setChannels((prev) =>
        prev.map((c) => {
          const cId = c.id ?? c.code ?? c.canalId;
          if (String(cId) === String(channelId)) {
            return {
              ...c,
              enabled: true,
              active: true,
              activo: true,
              status: 'RECORDING',
            };
          }
          return c;
        })
      );
    } catch (err) {
      console.error(`Error al iniciar canal #${channelId}:`, err);
      showFeedback(err.message || `No se pudo iniciar el canal #${channelId}`, 'error');
    } finally {
      setActionLoading((prev) => {
        const copy = { ...prev };
        delete copy[channelId];
        return copy;
      });
    }
  };

  const handleStop = async (channelId) => {
    setActionLoading((prev) => ({ ...prev, [channelId]: 'stop' }));
    try {
      await stopChannel(channelId);
      showFeedback(`Grabación detenida exclusivamente para el canal #${channelId}`, 'success');
      setChannels((prev) =>
        prev.map((c) => {
          const cId = c.id ?? c.code ?? c.canalId;
          if (String(cId) === String(channelId)) {
            return {
              ...c,
              enabled: false,
              active: false,
              activo: false,
              status: 'STOPPED',
            };
          }
          return c;
        })
      );
    } catch (err) {
      console.error(`Error al detener canal #${channelId}:`, err);
      showFeedback(err.message || `No se pudo detener el canal #${channelId}`, 'error');
    } finally {
      setActionLoading((prev) => {
        const copy = { ...prev };
        delete copy[channelId];
        return copy;
      });
    }
  };

  const isChannelActive = (channel) => {
    if (!channel) return false;
    if (channel.status) {
      const s = String(channel.status).toUpperCase();
      if (s === 'STOPPED' || s === 'DETENIDO' || s === 'INACTIVE' || s === 'INACTIVO' || s === 'IDLE') {
        return false;
      }
      if (s === 'RECORDING' || s === 'GRABANDO' || s === 'ACTIVE' || s === 'ACTIVO') {
        return true;
      }
    }
    if (typeof channel.enabled === 'boolean') return channel.enabled;
    if (typeof channel.active === 'boolean') return channel.active;
    if (typeof channel.activo === 'boolean') return channel.activo;
    return false;
  };

  // Manejo de Selección
  const toggleSelectAll = () => {
    if (selectedIds.size === channels.length && channels.length > 0) {
      setSelectedIds(new Set());
    } else {
      const allIds = channels.map((c) => c.id || c.code || c.canalId);
      setSelectedIds(new Set(allIds));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => {
      const copy = new Set(prev);
      if (copy.has(id)) {
        copy.delete(id);
      } else {
        copy.add(id);
      }
      return copy;
    });
  };

  // Iniciar Selección masiva
  const handleBulkStart = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    setBulkLoading(true);
    try {
      await bulkStartChannels(ids);
      showFeedback(`Iniciada la grabación concurrente para ${ids.length} canales seleccionados`, 'success');
      setChannels((prev) =>
        prev.map((c) => {
          const cId = c.id || c.code || c.canalId;
          if (selectedIds.has(cId)) {
            return { ...c, enabled: true, active: true, activo: true, status: 'RECORDING' };
          }
          return c;
        })
      );
      setSelectedIds(new Set());
    } catch (err) {
      console.error('Error al iniciar selección múltiple:', err);
      showFeedback(err.message || 'Error al iniciar los canales seleccionados', 'error');
    } finally {
      setBulkLoading(false);
    }
  };

  // Detener Selección masiva
  const handleBulkStop = async () => {
    if (selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    setBulkLoading(true);
    try {
      await bulkStopChannels(ids);
      showFeedback(`Detenida la grabación para ${ids.length} canales seleccionados`, 'success');
      setChannels((prev) =>
        prev.map((c) => {
          const cId = c.id || c.code || c.canalId;
          if (selectedIds.has(cId)) {
            return { ...c, enabled: false, active: false, activo: false, status: 'STOPPED' };
          }
          return c;
        })
      );
      setSelectedIds(new Set());
    } catch (err) {
      console.error('Error al detener selección múltiple:', err);
      showFeedback(err.message || 'Error al detener los canales seleccionados', 'error');
    } finally {
      setBulkLoading(false);
    }
  };

  const handleChannelUpdated = (updatedChannel) => {
    const updatedId = updatedChannel.id || updatedChannel.code || updatedChannel.canalId;
    setChannels((prev) =>
      prev.map((c) => {
        const cId = c.id || c.code || c.canalId;
        return String(cId) === String(updatedId) ? { ...c, ...updatedChannel } : c;
      })
    );
    showFeedback(`Canal "${updatedChannel.name}" actualizado correctamente`, 'success');
  };

  const handleConfirmDelete = async () => {
    if (!deletingChannel) return;
    const channelId = deletingChannel.id || deletingChannel.code || deletingChannel.canalId;
    const channelName = deletingChannel.name || deletingChannel.nombre || `Canal #${channelId}`;
    setDeleteLoading(true);
    try {
      await deleteChannel(channelId);
      setChannels((prev) =>
        prev.filter((c) => {
          const cId = c.id || c.code || c.canalId;
          return String(cId) !== String(channelId);
        })
      );
      setSelectedIds((prev) => {
        const copy = new Set(prev);
        copy.delete(channelId);
        return copy;
      });
      showFeedback(`Canal "${channelName}" eliminado correctamente`, 'success');
      setDeletingChannel(null);
    } catch (err) {
      console.error(`Error al eliminar canal #${channelId}:`, err);
      showFeedback(err.message || `No fue posible eliminar el canal #${channelId}`, 'error');
    } finally {
      setDeleteLoading(false);
    }
  };

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const allSelected = channels.length > 0 && selectedIds.size === channels.length;
  const someSelected = selectedIds.size > 0 && selectedIds.size < channels.length;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-blue-400">Dashboard de Grabaciones Activas</h2>
          <p className="text-gray-400 text-sm mt-0.5">
            Monitoreo en vivo de canales de stream, segmentación de bloques y control operativo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Botón de Refrescar */}
          <button
            onClick={() => fetchChannels(true)}
            disabled={loading || refreshing}
            className="flex items-center gap-2 px-3.5 py-2 bg-gray-800 hover:bg-gray-750 text-gray-200 border border-gray-700 rounded-lg text-sm transition-colors cursor-pointer disabled:opacity-50"
            title="Refrescar lista de canales"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin text-blue-400' : 'text-gray-400'} />
            <span>{refreshing ? 'Actualizando...' : 'Refrescar'}</span>
          </button>

          {/* Botón de Selección Masiva: Iniciar Selección */}
          <button
            onClick={handleBulkStart}
            disabled={selectedIds.size === 0 || bulkLoading}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all shadow-md cursor-pointer ${
              selectedIds.size > 0 && !bulkLoading
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30'
                : 'bg-gray-800 text-gray-500 border border-gray-700 cursor-not-allowed opacity-60'
            }`}
            title="Arrancar concurrentemente los canales seleccionados"
          >
            {bulkLoading ? (
              <Loader2 size={16} className="animate-spin text-white" />
            ) : (
              <Play size={16} className="fill-current" />
            )}
            <span>Iniciar Selección {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}</span>
          </button>

          {/* Botón de Detener Selección */}
          {selectedIds.size > 0 && (
            <button
              onClick={handleBulkStop}
              disabled={bulkLoading}
              className="flex items-center gap-2 px-3.5 py-2 bg-red-600/90 hover:bg-red-500 text-white rounded-lg text-sm font-semibold shadow-md transition-all cursor-pointer"
              title="Detener los canales seleccionados"
            >
              <Square size={15} className="fill-current" />
              <span>Detener ({selectedIds.size})</span>
            </button>
          )}

          {/* Botón Nuevo Canal (Solo Admin) */}
          {isAdmin && onNavigate && (
            <button
              onClick={() => onNavigate('new')}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-semibold shadow-md shadow-blue-600/30 transition-colors cursor-pointer"
            >
              + Nuevo Canal
            </button>
          )}
        </div>
      </div>

      {/* Alerta de Feedback */}
      {feedback && (
        <div
          className={`flex items-center gap-3 p-3.5 rounded-lg border text-sm transition-all animate-in fade-in ${
            feedback.type === 'error'
              ? 'bg-red-950/60 border-red-800 text-red-200'
              : 'bg-emerald-950/60 border-emerald-800 text-emerald-200'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle size={18} className="text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Alerta de Error de Red / Carga */}
      {error && (
        <div className="flex items-center justify-between p-4 bg-red-950/50 border border-red-800 rounded-xl text-red-200 text-sm">
          <div className="flex items-center gap-3">
            <AlertCircle size={20} className="text-red-400 shrink-0" />
            <div>
              <p className="font-semibold text-red-300">Error al consultar canales</p>
              <p className="text-xs text-red-400/90 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            onClick={() => fetchChannels(false)}
            className="px-3 py-1.5 bg-red-900/60 hover:bg-red-800 border border-red-700 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Tabla Principal de Canales */}
      <div className="bg-gray-800 rounded-xl border border-gray-700 shadow-xl overflow-hidden">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center text-gray-400 gap-3">
            <Loader2 size={32} className="animate-spin text-blue-500" />
            <p className="text-sm">Cargando canales desde el motor de persistencia...</p>
          </div>
        ) : channels.length === 0 ? (
          <div className="p-12 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-gray-900 border border-gray-700 flex items-center justify-center text-gray-500">
              <Video size={26} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-gray-200">No hay canales de grabación disponibles</h3>
              <p className="text-sm text-gray-400 mt-1 max-w-md mx-auto">
                {isAdmin
                  ? 'Aún no se han configurado canales en el sistema. Puedes agregar un nuevo canal desde la sección de configuración.'
                  : 'Tu usuario no tiene canales de stream asignados actualmente.'}
              </p>
            </div>
            {isAdmin && onNavigate && (
              <button
                onClick={() => onNavigate('new')}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-semibold cursor-pointer transition-colors"
              >
                Configurar primer canal
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[950px]">
              <thead>
                <tr className="bg-gray-900 border-b border-gray-700 text-xs font-semibold uppercase tracking-wider text-gray-400">
                  {/* Checkbox Cabecera */}
                  <th className="p-3.5 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      ref={(el) => el && (el.indeterminate = someSelected)}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 accent-blue-600 rounded bg-gray-950 border-gray-700 cursor-pointer"
                      title="Seleccionar / deseleccionar todos los canales"
                    />
                  </th>
                  <th className="p-3.5 w-16">ID</th>
                  <th className="p-3.5">Canal / Stream Fuente</th>
                  <th className="p-3.5">Segmentación</th>
                  <th className="p-3.5">Ruta de Destino</th>
                  <th className="p-3.5">Horario</th>
                  <th className="p-3.5">Auditoría</th>
                  <th className="p-3.5 text-center">Estado</th>
                  <th className="p-3.5 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-700 text-sm">
                {channels.map((channel) => {
                  const channelId = channel.id || channel.code || channel.canalId;
                  const active = isChannelActive(channel);
                  const isStarting = actionLoading[channelId] === 'start';
                  const isStopping = actionLoading[channelId] === 'stop';
                  const isBusy = Boolean(actionLoading[channelId]) || bulkLoading;
                  const isSelected = selectedIds.has(channelId);

                  const streamUrl = channel.sourceUrl || channel.streamUrl || channel.url || '—';
                  const storagePath = channel.storagePath || channel.ruta || '—';
                  const duration = channel.blockDurationMinutes || 60;
                  const author = channel.createdBy || 'Sistema';
                  const schedule =
                    channel.schedule ||
                    (channel.startTime && channel.endTime
                      ? `${channel.startTime} - ${channel.endTime}`
                      : '00:00 - 23:59 (24/7)');

                  return (
                    <tr
                      key={channelId}
                      className={`transition-colors ${
                        isSelected ? 'bg-blue-950/25' : 'hover:bg-gray-750/70'
                      }`}
                    >
                      {/* Checkbox Fila */}
                      <td className="p-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(channelId)}
                          className="w-4 h-4 accent-blue-600 rounded bg-gray-950 border-gray-700 cursor-pointer"
                          title={`Seleccionar canal #${channelId}`}
                        />
                      </td>

                      {/* ID */}
                      <td className="p-3.5 font-mono text-xs font-semibold text-blue-400">
                        #{String(channelId).padStart(3, '0')}
                      </td>

                      {/* Canal y Stream URL */}
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">
                            {channel.name || channel.nombre || `Canal ${channelId}`}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-900 border border-gray-700 text-blue-300 font-bold uppercase">
                            {channel.format || 'MKV'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className="text-xs font-mono text-blue-300/90 truncate max-w-[240px]"
                            title={streamUrl}
                          >
                            {streamUrl}
                          </span>
                          {streamUrl !== '—' && (
                            <button
                              onClick={() => copyToClipboard(streamUrl, channelId)}
                              className="text-gray-500 hover:text-blue-400 p-0.5 rounded transition-colors"
                              title="Copiar URL del stream"
                            >
                              {copiedId === channelId ? (
                                <Check size={12} className="text-emerald-400" />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Segmentación (Bloques) */}
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-950/60 border border-blue-800 text-blue-300 text-xs font-mono font-medium">
                          <Layers size={13} className="text-blue-400 shrink-0" />
                          <span>{duration} min</span>
                        </div>
                      </td>

                      {/* Ruta de Almacenamiento */}
                      <td className="p-3.5">
                        <div
                          className="flex items-center gap-1.5 text-xs font-mono text-gray-300 truncate max-w-[230px]"
                          title={storagePath}
                        >
                          <HardDrive size={13} className="text-gray-500 shrink-0" />
                          <span className="truncate">{storagePath}</span>
                        </div>
                      </td>

                      {/* Horario */}
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs text-gray-300">
                          <Clock size={13} className="text-gray-500" />
                          <span>{schedule}</span>
                        </div>
                      </td>

                      {/* Auditoría (Creado por) */}
                      <td className="p-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-xs text-gray-400">
                          <User size={13} className="text-gray-500" />
                          <span className="font-medium text-gray-300">{author}</span>
                        </div>
                      </td>

                      {/* Estado */}
                      <td className="p-3.5 text-center whitespace-nowrap">
                        {channel.status === 'CONNECTING' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-950/80 text-blue-300 border border-blue-700/60">
                            <Loader2 size={12} className="animate-spin text-blue-400" />
                            Conectando
                          </span>
                        ) : channel.status === 'RECONNECTING' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-950/80 text-amber-300 border border-amber-700/60">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></span>
                            Reintentando
                          </span>
                        ) : channel.status === 'FAILED' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-950/80 text-red-300 border border-red-700/60">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                            Error
                          </span>
                        ) : active ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 shadow-sm shadow-emerald-900/30">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                            Grabando
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-900 text-gray-400 border border-gray-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-gray-500"></span>
                            Detenido
                          </span>
                        )}
                      </td>

                      {/* Acciones */}
                      <td className="p-3.5">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Iniciar Individual */}
                          <button
                            onClick={() => handleStart(channelId)}
                            disabled={active || isBusy}
                            title={active ? 'El canal ya está grabando' : 'Iniciar grabación'}
                            className={`p-2 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
                              active || isBusy
                                ? 'bg-gray-750 text-gray-600 border border-gray-700 cursor-not-allowed opacity-50'
                                : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/30'
                            }`}
                          >
                            {isStarting ? (
                              <Loader2 size={15} className="animate-spin text-white" />
                            ) : (
                              <Play size={15} className="fill-current" />
                            )}
                          </button>

                          {/* Detener Individual */}
                          <button
                            onClick={() => handleStop(channelId)}
                            disabled={!active || isBusy}
                            title={!active ? 'El canal ya está detenido' : 'Detener grabación'}
                            className={`p-2 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
                              !active || isBusy
                                ? 'bg-gray-750 text-gray-600 border border-gray-700 cursor-not-allowed opacity-50'
                                : 'bg-red-600 hover:bg-red-500 text-white shadow-md shadow-red-600/30'
                            }`}
                          >
                            {isStopping ? (
                              <Loader2 size={15} className="animate-spin text-white" />
                            ) : (
                              <Square size={15} className="fill-current" />
                            )}
                          </button>

                          {/* Editar canal (ADMIN y usuarios con canal asignado) */}
                          <button
                            onClick={() => setEditingChannel(channel)}
                            title="Editar configuración del canal"
                            className="p-2 rounded-lg bg-gray-900 hover:bg-gray-750 border border-gray-700 text-gray-300 hover:text-white transition-all cursor-pointer"
                          >
                            <Pencil size={15} />
                          </button>

                          {/* Eliminar canal (Exclusivo ADMIN) */}
                          {isAdmin && (
                            <button
                              onClick={() => setDeletingChannel(channel)}
                              title="Eliminar canal permanentemente"
                              className="p-2 rounded-lg bg-gray-900 hover:bg-red-950/60 border border-gray-700 hover:border-red-700/60 text-gray-400 hover:text-red-400 transition-all cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal de Edición de Canales */}
      {editingChannel && (
        <EditChannelModal
          channel={editingChannel}
          role={role}
          isOpen={Boolean(editingChannel)}
          onClose={() => setEditingChannel(null)}
          onUpdated={handleChannelUpdated}
          onDeleted={(id, name) => {
            setChannels((prev) =>
              prev.filter((c) => {
                const cId = c.id || c.code || c.canalId;
                return String(cId) !== String(id);
              })
            );
            setSelectedIds((prev) => {
              const copy = new Set(prev);
              copy.delete(id);
              return copy;
            });
            showFeedback(`Canal "${name}" eliminado correctamente`, 'success');
            setEditingChannel(null);
          }}
        />
      )}

      {/* Modal de Confirmación para Eliminar Canal (ADMIN) */}
      {deletingChannel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in">
          <div className="bg-gray-850 border border-red-500/40 rounded-2xl w-full max-w-md p-6 shadow-2xl shadow-red-950/40 relative">
            <div className="w-12 h-12 rounded-full bg-red-950/80 border border-red-800/80 flex items-center justify-center text-red-400 mb-4 mx-auto">
              <Trash2 size={24} />
            </div>
            <h3 className="text-lg font-bold text-white text-center mb-1">
              ¿Eliminar canal de grabación?
            </h3>
            <p className="text-sm text-gray-400 text-center mb-4">
              Esta operación es permanente y solo puede ser ejecutada por un perfil de <span className="text-red-400 font-semibold">Administrador</span>.
            </p>

            <div className="bg-gray-900/90 rounded-xl p-3.5 border border-gray-750 mb-5 text-xs space-y-2 font-mono">
              <div className="flex justify-between items-center text-gray-400">
                <span>Canal:</span>
                <span className="text-white font-semibold truncate max-w-[200px]">
                  {deletingChannel.name || deletingChannel.nombre || `Canal #${deletingChannel.id}`}
                </span>
              </div>
              <div className="flex justify-between items-center text-gray-400">
                <span>ID:</span>
                <span className="text-blue-400 font-semibold">
                  #{String(deletingChannel.id || deletingChannel.code || deletingChannel.canalId).padStart(3, '0')}
                </span>
              </div>
              <div className="flex justify-between items-center text-gray-400">
                <span>Formato:</span>
                <span className="text-emerald-400 font-semibold">{deletingChannel.format || 'MKV'}</span>
              </div>
              {isChannelActive(deletingChannel) && (
                <div className="pt-2 border-t border-gray-800 text-amber-400 font-sans font-medium flex items-center gap-1.5">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>Aviso: La grabación está activa y se detendrá de inmediato.</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => setDeletingChannel(null)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-gray-700 bg-gray-800 hover:bg-gray-750 text-gray-300 font-medium text-sm transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                {deleteLoading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Eliminando...</span>
                  </>
                ) : (
                  <>
                    <Trash2 size={16} />
                    <span>Sí, eliminar</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
