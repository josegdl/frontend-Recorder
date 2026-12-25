import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Play,
  Square,
  RefreshCw,
  Video,
  Radio,
  Maximize2,
  Grid,
  LayoutGrid,
  Square as SingleSquare,
  Search,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  Layers,
  RadioTower,
  Eye,
} from 'lucide-react';
import {
  getChannels,
  startChannel,
  stopChannel,
  startChannelPreview,
  getMultipleChannelStatuses,
} from '../services/api';
import LiveStreamPlayer from './LiveStreamPlayer';

/**
 * Componente de pantalla: MULTI-VIEW (Fase 4 - Monitoreo en Tiempo Real)
 * Cuadrícula de previsualización multipantalla sincronizada con el backend,
 * estados en vivo reales (CONNECTING, RECORDING, RECONNECTING, IDLE),
 * layouts dinámicos (1x1, 2x2, 3x3) y controles operativos inmediatos.
 */
export default function MultiView({ role, username }) {
  const [channels, setChannels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Canales seleccionados para la cuadrícula
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [searchQuery, setSearchQuery] = useState('');

  // Estados reales de los canales: { [channelId]: 'RECORDING' | 'CONNECTING' | ... }
  const [liveStatuses, setLiveStatuses] = useState({});
  const [actionLoading, setActionLoading] = useState({});
  const [reloadTriggers, setReloadTriggers] = useState({});
  const [previewLoading, setPreviewLoading] = useState({});

  // Configuración de cuadrícula: 'auto' | '1x1' | '2x2' | '3x3'
  const [layoutMode, setLayoutMode] = useState('auto');
  const [focusedChannelId, setFocusedChannelId] = useState(null);

  // Copiado al portapapeles
  const [copiedId, setCopiedId] = useState(null);

  const isMountedRef = useRef(true);

  // Carga inicial de canales desde la base de datos
  const fetchChannels = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getChannels();
      const list = Array.isArray(data) ? data : (data.channels || data.content || []);
      
      if (isMountedRef.current) {
        setChannels(list);
        // Por defecto, seleccionamos los primeros 4 canales activos o disponibles
        if (selectedIds.size === 0 && list.length > 0) {
          const initial = list.slice(0, 4).map((c) => c.id || c.code || c.canalId);
          setSelectedIds(new Set(initial));
        }
      }
    } catch (err) {
      if (isMountedRef.current) {
        console.error('Error al cargar canales en MultiView:', err);
        setError(err.message || 'No se pudo conectar con el servicio de canales');
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [selectedIds.size]);

  useEffect(() => {
    isMountedRef.current = true;
    fetchChannels();
    return () => {
      isMountedRef.current = false;
    };
  }, [fetchChannels]);

  // Sondeo inteligente de estados reales (Smart Polling cada 4 segundos)
  useEffect(() => {
    let timer = null;

    const pollStatuses = async () => {
      if (!isMountedRef.current || document.hidden || selectedIds.size === 0) {
        return;
      }
      try {
        const idsToPoll = Array.from(selectedIds);
        const statusMap = await getMultipleChannelStatuses(idsToPoll);
        if (isMountedRef.current && Object.keys(statusMap).length > 0) {
          setLiveStatuses((prev) => ({ ...prev, ...statusMap }));
        }
      } catch (err) {
        console.debug('Fallo transitorio en el sondeo de estados:', err);
      }
    };

    // Consulta inicial inmediata
    pollStatuses();

    // Intervalo de sondeo
    timer = setInterval(pollStatuses, 4000);

    // Suspender sondeo si la pestaña está oculta
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        pollStatuses();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [selectedIds]);

  // Toggle de selección de canal en la barra lateral
  const toggleChannelSelection = (id) => {
    setSelectedIds((prev) => {
      const copy = new Set(prev);
      if (copy.has(id)) {
        copy.delete(id);
        if (focusedChannelId === id) setFocusedChannelId(null);
      } else {
        copy.add(id);
      }
      return copy;
    });
  };

  const selectAll = () => {
    const all = channels.map((c) => c.id || c.code || c.canalId);
    setSelectedIds(new Set(all));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setFocusedChannelId(null);
  };

  // Acciones Start / Stop individuales desde el cuadrante
  const handleStart = async (channelId) => {
    setActionLoading((prev) => ({ ...prev, [channelId]: 'start' }));
    try {
      await startChannel(channelId);
      setLiveStatuses((prev) => ({ ...prev, [channelId]: 'CONNECTING' }));
      setChannels((prev) =>
        prev.map((c) => {
          const cId = c.id || c.code || c.canalId;
          return cId === channelId ? { ...c, enabled: true, active: true, status: 'RECORDING' } : c;
        })
      );
      // Dar tiempo breve a FFmpeg/Nginx RTMP para generar el primer segmento HLS y recargar el reproductor
      setTimeout(() => {
        setReloadTriggers((prev) => ({ ...prev, [channelId]: (prev[channelId] || 0) + 1 }));
      }, 2500);
    } catch (err) {
      console.error(`Error al iniciar canal #${channelId}:`, err);
    } finally {
      setActionLoading((prev) => {
        const copy = { ...prev };
        delete copy[channelId];
        return copy;
      });
    }
  };

  const handleActivatePreview = async (channelId) => {
    setPreviewLoading((prev) => ({ ...prev, [channelId]: true }));
    try {
      const result = await startChannelPreview(channelId);
      if (result && (result.streamUrl || result.sourceUrl)) {
        setChannels((prev) =>
          prev.map((c) => {
            const cId = c.id || c.code || c.canalId;
            return cId === channelId
              ? {
                  ...c,
                  streamUrl: result.streamUrl || c.streamUrl,
                  sourceUrl: result.sourceUrl || c.sourceUrl,
                }
              : c;
          })
        );
      }
      // Esperar brevemente a que yt-dlp + FFmpeg publiquen los primeros chunks en Nginx HLS
      setTimeout(() => {
        setReloadTriggers((prev) => ({ ...prev, [channelId]: (prev[channelId] || 0) + 1 }));
        setPreviewLoading((prev) => {
          const copy = { ...prev };
          delete copy[channelId];
          return copy;
        });
      }, 3000);
    } catch (err) {
      console.error(`Error al activar vista previa para canal #${channelId}:`, err);
      setPreviewLoading((prev) => {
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
      setLiveStatuses((prev) => ({ ...prev, [channelId]: 'IDLE' }));
      setChannels((prev) =>
        prev.map((c) => {
          const cId = c.id || c.code || c.canalId;
          return cId === channelId ? { ...c, enabled: false, active: false, status: 'STOPPED' } : c;
        })
      );
    } catch (err) {
      console.error(`Error al detener canal #${channelId}:`, err);
    } finally {
      setActionLoading((prev) => {
        const copy = { ...prev };
        delete copy[channelId];
        return copy;
      });
    }
  };

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Filtrado de canales para la barra lateral
  const filteredChannels = useMemo(() => {
    if (!searchQuery.trim()) return channels;
    const q = searchQuery.toLowerCase();
    return channels.filter(
      (c) =>
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.sourceUrl && c.sourceUrl.toLowerCase().includes(q)) ||
        (c.format && c.format.toLowerCase().includes(q))
    );
  }, [channels, searchQuery]);

  // Canales visibles en la cuadrícula
  const visibleChannels = useMemo(() => {
    if (focusedChannelId) {
      const found = channels.find((c) => (c.id || c.code || c.canalId) === focusedChannelId);
      return found ? [found] : [];
    }
    return channels.filter((c) => selectedIds.has(c.id || c.code || c.canalId));
  }, [channels, selectedIds, focusedChannelId]);

  // Clases CSS del grid dinámico
  const gridLayoutClass = useMemo(() => {
    if (focusedChannelId || layoutMode === '1x1') {
      return 'grid-cols-1';
    }
    if (layoutMode === '2x2') {
      return 'grid-cols-1 md:grid-cols-2';
    }
    if (layoutMode === '3x3') {
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
    }
    // Modo Automático según cantidad
    const count = visibleChannels.length;
    if (count <= 1) return 'grid-cols-1';
    if (count === 2) return 'grid-cols-1 md:grid-cols-2';
    if (count <= 4) return 'grid-cols-1 md:grid-cols-2';
    if (count <= 6) return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';
    return 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4';
  }, [layoutMode, focusedChannelId, visibleChannels.length]);

  return (
    <div className="flex h-[calc(100vh-80px)] overflow-hidden bg-gray-950 font-sans">
      {/* Barra lateral de selección y filtros */}
      <aside className="w-72 bg-gray-900 border-r border-gray-800 flex flex-col shrink-0">
        <div className="p-4 border-b border-gray-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-xs uppercase tracking-wider text-gray-300 flex items-center gap-2">
              <RadioTower size={16} className="text-blue-400" />
              <span>Canales en Vivo</span>
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-blue-950 border border-blue-800 text-blue-300 font-bold">
              {selectedIds.size} / {channels.length}
            </span>
          </div>

          {/* Buscador */}
          <div className="relative">
            <Search size={14} className="absolute left-3 top-2.5 text-gray-500" />
            <input
              type="text"
              placeholder="Buscar canal o formato..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-gray-950 border border-gray-800 focus:border-blue-500 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none transition-colors"
            />
          </div>

          {/* Botones de acción de selección */}
          <div className="flex gap-2 text-[11px]">
            <button
              onClick={selectAll}
              className="flex-1 py-1 rounded bg-gray-800 hover:bg-gray-750 text-gray-300 border border-gray-700 transition-colors cursor-pointer text-center"
            >
              Todos
            </button>
            <button
              onClick={clearSelection}
              className="flex-1 py-1 rounded bg-gray-800 hover:bg-gray-750 text-gray-400 border border-gray-700 transition-colors cursor-pointer text-center"
            >
              Limpiar
            </button>
          </div>
        </div>

        {/* Lista de canales con scroll */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {loading ? (
            <div className="p-6 flex flex-col items-center justify-center text-gray-500 gap-2">
              <Loader2 size={20} className="animate-spin text-blue-500" />
              <span className="text-xs">Cargando canales...</span>
            </div>
          ) : filteredChannels.length === 0 ? (
            <div className="p-6 text-center text-gray-500 text-xs">
              No se encontraron canales que coincidan con la búsqueda.
            </div>
          ) : (
            filteredChannels.map((channel) => {
              const channelId = channel.id || channel.code || channel.canalId;
              const isChecked = selectedIds.has(channelId);
              const isAudio = (channel.format || '').toUpperCase() === 'MP3';

              // Estado real del canal
              const liveStatus = liveStatuses[channelId] || (channel.active ? 'RECORDING' : 'IDLE');
              const isRecording = liveStatus === 'RECORDING';
              const isConnecting = liveStatus === 'CONNECTING';

              return (
                <label
                  key={channelId}
                  className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer transition-all ${
                    isChecked
                      ? 'bg-blue-950/30 border-blue-600/60 text-white shadow-sm shadow-blue-950/20'
                      : 'bg-gray-850/60 border-gray-800 text-gray-400 hover:bg-gray-800/80 hover:text-gray-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleChannelSelection(channelId)}
                      className="w-3.5 h-3.5 accent-blue-600 rounded cursor-pointer"
                    />
                    <div className="truncate">
                      <div className="text-xs font-semibold truncate flex items-center gap-1.5">
                        <span className="text-blue-400 font-mono">#{String(channelId).padStart(2, '0')}</span>
                        <span className="truncate">{channel.name || `Canal ${channelId}`}</span>
                      </div>
                      <div className="text-[10px] text-gray-500 font-mono truncate">
                        {channel.format || 'MKV'} · {channel.protocol || 'HLS'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Badge de estado vivo */}
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isRecording
                          ? 'bg-emerald-400 animate-pulse'
                          : isConnecting
                          ? 'bg-blue-400 animate-spin'
                          : 'bg-gray-600'
                      }`}
                      title={liveStatus}
                    />
                    {isAudio ? <Radio size={12} className="text-amber-400" /> : <Video size={12} className="text-blue-400" />}
                  </div>
                </label>
              );
            })
          )}
        </div>

        {/* Footer lateral */}
        <div className="p-3 border-t border-gray-800 text-[11px] text-gray-500 flex justify-between items-center">
          <span>Sincronización en vivo</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
        </div>
      </aside>

      {/* Área Principal de la Cuadrícula */}
      <main className="flex-1 flex flex-col overflow-hidden bg-gray-950">
        {/* Barra de herramientas superior de la cuadrícula */}
        <div className="h-14 border-b border-gray-800 bg-gray-900 px-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-bold text-gray-200 flex items-center gap-2">
              <Eye size={17} className="text-blue-400" />
              <span>Multi-View Monitor</span>
            </h2>

            {focusedChannelId && (
              <button
                onClick={() => setFocusedChannelId(null)}
                className="text-xs text-blue-400 hover:text-blue-300 underline cursor-pointer flex items-center gap-1"
              >
                Volver a cuadrícula completa
              </button>
            )}
          </div>

          {/* Selectores de Layout */}
          <div className="flex items-center gap-1.5 bg-gray-950 p-1 rounded-lg border border-gray-800">
            <button
              onClick={() => {
                setLayoutMode('auto');
                setFocusedChannelId(null);
              }}
              title="Disposición Automática"
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                layoutMode === 'auto' && !focusedChannelId ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Layers size={15} />
            </button>
            <button
              onClick={() => {
                setLayoutMode('1x1');
                setFocusedChannelId(null);
              }}
              title="Modo Enfoque (1x1)"
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                layoutMode === '1x1' || focusedChannelId ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              <SingleSquare size={15} />
            </button>
            <button
              onClick={() => {
                setLayoutMode('2x2');
                setFocusedChannelId(null);
              }}
              title="Cuadrícula 2x2 (4 canales)"
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                layoutMode === '2x2' && !focusedChannelId ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Grid size={15} />
            </button>
            <button
              onClick={() => {
                setLayoutMode('3x3');
                setFocusedChannelId(null);
              }}
              title="Cuadrícula 3x3 (9 canales)"
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                layoutMode === '3x3' && !focusedChannelId ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              <LayoutGrid size={15} />
            </button>
          </div>
        </div>

        {/* Lienzo de Cuadrícula */}
        <div className="flex-1 p-4 overflow-y-auto">
          {error && (
            <div className="mb-4 p-3 bg-red-950/60 border border-red-800 text-red-200 text-xs rounded-xl flex items-center gap-2">
              <AlertCircle size={16} className="text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {visibleChannels.length === 0 ? (
            <div className="h-full min-h-[400px] border-2 border-dashed border-gray-800 rounded-2xl flex flex-col items-center justify-center text-center p-8 space-y-3">
              <div className="w-16 h-16 rounded-full bg-gray-900 border border-gray-800 flex items-center justify-center text-gray-500">
                <Video size={28} />
              </div>
              <h3 className="text-base font-bold text-gray-300">Ningún canal seleccionado para visualización</h3>
              <p className="text-xs text-gray-500 max-w-sm">
                Selecciona uno o más canales en la barra lateral izquierda para activar su cuadrícula de monitoreo en vivo.
              </p>
              {channels.length > 0 && (
                <button
                  onClick={selectAll}
                  className="mt-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-md transition-colors"
                >
                  Mostrar Todos los Canales
                </button>
              )}
            </div>
          ) : (
            <div className={`grid ${gridLayoutClass} gap-4`}>
              {visibleChannels.map((channel) => {
                const channelId = channel.id || channel.code || channel.canalId;
                // Priorizar streamUrl (HLS de monitoreo en Nginx para YouTube/Facebook/Web) sobre sourceUrl
                const playbackUrl = channel.streamUrl || channel.sourceUrl || channel.url || '';
                const displaySourceUrl = channel.sourceUrl || playbackUrl || '—';
                const requiresRelay = ['YOUTUBE', 'FACEBOOK', 'WEB_PAGE'].includes(String(channel.protocol || '').toUpperCase());
                const isAudio = (channel.format || '').toUpperCase() === 'MP3';

                // Estado real del backend
                const liveStatus = liveStatuses[channelId] || (channel.active ? 'RECORDING' : 'IDLE');
                const isRecording = liveStatus === 'RECORDING';
                const isConnecting = liveStatus === 'CONNECTING';
                const isReconnecting = liveStatus === 'RECONNECTING';
                const isFailed = liveStatus === 'FAILED';

                const isActionBusy = Boolean(actionLoading[channelId]);

                return (
                  <div
                    key={channelId}
                    className={`bg-gray-900 rounded-xl border relative flex flex-col overflow-hidden shadow-2xl transition-all ${
                      isRecording
                        ? 'border-emerald-600/50 shadow-emerald-950/20'
                        : isConnecting
                        ? 'border-blue-600/50 shadow-blue-950/20'
                        : isFailed
                        ? 'border-red-600/50'
                        : 'border-gray-800 hover:border-gray-700'
                    }`}
                  >
                    {/* Header del Cuadrante */}
                    <div className="bg-gray-950/90 px-3.5 py-2.5 border-b border-gray-800 flex items-center justify-between z-10">
                      <div className="flex items-center gap-2 truncate">
                        <span className="font-mono text-xs font-bold text-blue-400">
                          #{String(channelId).padStart(2, '0')}
                        </span>
                        <span className="font-semibold text-xs text-white truncate">
                          {channel.name || `Canal ${channelId}`}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-gray-900 border border-gray-700 text-blue-300 font-bold uppercase">
                          {channel.format || 'MKV'}
                        </span>
                      </div>

                      {/* Badge de estado en tiempo real */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isRecording ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                            REC
                          </span>
                        ) : isConnecting ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-950 text-blue-300 border border-blue-700">
                            <Loader2 size={10} className="animate-spin text-blue-400" />
                            CONECTANDO
                          </span>
                        ) : isReconnecting ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-950 text-amber-300 border border-amber-700">
                            REINTENTANDO
                          </span>
                        ) : isFailed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-950 text-red-300 border border-red-700">
                            ERROR
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-gray-800 text-gray-400 border border-gray-700">
                            DETENIDO
                          </span>
                        )}

                        {/* Botón Enfoque Pantalla Completa */}
                        <button
                          onClick={() => setFocusedChannelId(focusedChannelId === channelId ? null : channelId)}
                          title={focusedChannelId === channelId ? 'Restaurar cuadrícula' : 'Enfocar este canal'}
                          className="text-gray-400 hover:text-white p-1 rounded transition-colors cursor-pointer"
                        >
                          <Maximize2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Contenido Visual del Stream (CCTV / Rack de Emisión con Reproductor en Vivo) */}
                    <div className="relative bg-black flex-1 min-h-[190px] flex items-center justify-center overflow-hidden aspect-video">
                      <LiveStreamPlayer
                        streamUrl={playbackUrl}
                        sourceUrl={channel.sourceUrl || ''}
                        channelName={channel.name}
                        format={channel.format}
                        protocol={channel.protocol}
                        isRecording={isRecording}
                        liveStatus={liveStatus}
                        reloadTrigger={reloadTriggers[channelId] || 0}
                        requiresRelay={requiresRelay}
                        activatingPreview={Boolean(previewLoading[channelId])}
                        onActivatePreview={requiresRelay ? () => handleActivatePreview(channelId) : undefined}
                      />
                    </div>

                    {/* Footer del Cuadrante (Controles y URL) */}
                    <div className="bg-gray-950 px-3.5 py-2 border-t border-gray-800 flex items-center justify-between text-xs">
                      {/* URL del Stream */}
                      <div className="flex items-center gap-1.5 truncate max-w-[210px]">
                        <span className="text-gray-500 text-[10px] font-mono shrink-0">SRC:</span>
                        <span className="font-mono text-[11px] text-blue-300/80 truncate" title={displaySourceUrl}>
                          {displaySourceUrl}
                        </span>
                        {displaySourceUrl !== '—' && (
                          <button
                            onClick={() => copyToClipboard(displaySourceUrl, channelId)}
                            title="Copiar URL del stream"
                            className="text-gray-500 hover:text-blue-400 p-0.5 rounded cursor-pointer transition-colors"
                          >
                            {copiedId === channelId ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                          </button>
                        )}
                      </div>

                      {/* Botón rápido Play / Stop */}
                      <div className="flex items-center gap-1.5">
                        {isRecording ? (
                          <button
                            onClick={() => handleStop(channelId)}
                            disabled={isActionBusy}
                            title="Detener grabación"
                            className="p-1.5 rounded-lg bg-red-600/80 hover:bg-red-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isActionBusy ? <Loader2 size={13} className="animate-spin" /> : <Square size={13} className="fill-current" />}
                          </button>
                        ) : (
                          <button
                            onClick={() => handleStart(channelId)}
                            disabled={isActionBusy}
                            title="Iniciar grabación"
                            className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isActionBusy ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} className="fill-current" />}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
