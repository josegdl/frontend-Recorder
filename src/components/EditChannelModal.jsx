import React, { useState } from 'react';
import {
  X,
  Save,
  Loader2,
  HardDrive,
  Video,
  Clock,
  AlertCircle,
  Globe,
  Sparkles,
  ArrowDown,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { updateChannel, deleteChannel, extractStreamFromPage } from '../services/api';
import YouTubeTrimPreview, { extractYouTubeVideoId, parseClipFragment, stripClipFragment } from './YouTubeTrimPreview';

const DEFAULT_STORAGE_PATHS = [
  "/GrabacionesTV/Abierta",
  "/GrabacionesTV",
  "/RadioTol",
  "/Estatal",
  "/RadioFM",
  "/RadioAM",
];

const GENERAL_STORAGE_PATHS = [
  "\\\\SERVERCON04\\GrabacionesTVS",
  "\\\\99.90.150.63\\Peticiones2",
];

export default function EditChannelModal({ channel, role, isOpen, onClose, onUpdated, onDeleted }) {
  if (!isOpen || !channel) return null;

  const isAdmin = role === 'ADMIN';
  const availableStoragePaths = isAdmin ? DEFAULT_STORAGE_PATHS : GENERAL_STORAGE_PATHS;
  const channelId = channel.id || channel.code || channel.canalId;

  const [formData, setFormData] = useState({
    name: channel.name || channel.nombre || '',
    streamUrl: channel.sourceUrl || channel.streamUrl || '',
    format: (channel.format || 'MKV').toUpperCase(),
    blockDurationMinutes: channel.blockDurationMinutes || 60,
    storagePath: channel.storagePath || channel.ruta || DEFAULT_STORAGE_PATHS[0],
    customStoragePath: '',
    startTime: channel.startTime || '00:00',
    endTime: channel.endTime || '23:59',
    enabled: channel.enabled !== undefined ? channel.enabled : true,
  });

  const isPredefinedPath = availableStoragePaths.includes(formData.storagePath);
  const [useCustomPath, setUseCustomPath] = useState(isAdmin && !isPredefinedPath && Boolean(formData.storagePath));
  const initialClip = (channel.clipStartSeconds !== null && channel.clipStartSeconds !== undefined)
    ? { start: Number(channel.clipStartSeconds) || 0, end: Number(channel.clipEndSeconds) || 0 }
    : parseClipFragment(channel.sourceUrl || channel.streamUrl || '');
  const [clipRange, setClipRange] = useState({
    clipStartSeconds: initialClip ? initialClip.start : null,
    clipEndSeconds: initialClip && initialClip.end > 0 ? initialClip.end : null,
  });
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  // Extractor asistido de páginas web y detección inteligente de enlaces
  const [webPageUrl, setWebPageUrl] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState(null);
  const [extractSuccess, setExtractSuccess] = useState(null);
  const [extractError, setExtractError] = useState(null);

  const isDirectStreamUrl = (url) => {
    if (!url) return false;
    const lower = url.trim().toLowerCase();
    return lower.includes('.m3u8')
      || lower.includes('.mpd')
      || lower.startsWith('rtmp://')
      || lower.startsWith('rtsp://')
      || lower.startsWith('mms://')
      || lower.includes('streamtheworld.com')
      || lower.includes(':8000/')
      || lower.includes(':8443/')
      || lower.endsWith('.mp3')
      || lower.endsWith('.aac')
      || lower.endsWith('.ogg');
  };

  const handleWebPageChange = (e) => {
    const val = e.target.value;
    setExtractError(null);
    setExtractSuccess(null);

    if (isDirectStreamUrl(val)) {
      setFormData((prev) => ({
        ...prev,
        streamUrl: val.trim(),
      }));
      setWebPageUrl('');
      setExtractNotice('¡Detectamos un stream directo! Lo movimos automáticamente al campo de destino abajo.');
      setTimeout(() => setExtractNotice(null), 7000);
      return;
    }

    setWebPageUrl(val);
  };

  const handleExtractStream = async () => {
    if (!webPageUrl.trim()) {
      setExtractError('Por favor ingresa la URL de la página web a escanear.');
      return;
    }

    if (isDirectStreamUrl(webPageUrl)) {
      setFormData((prev) => ({ ...prev, streamUrl: webPageUrl.trim() }));
      setWebPageUrl('');
      setExtractNotice('Enlace directo detectado y transferido al campo de stream.');
      return;
    }

    setExtracting(true);
    setExtractError(null);
    setExtractSuccess(null);
    setExtractNotice(null);

    try {
      const result = await extractStreamFromPage(webPageUrl.trim());
      if (result && result.streamUrl) {
        setFormData((prev) => ({
          ...prev,
          streamUrl: result.streamUrl,
          format: result.suggestedFormat ? result.suggestedFormat : prev.format,
        }));
        setExtractSuccess(`Stream detectado [${result.detectedType || 'OK'}]: ${result.streamUrl}`);
      } else {
        setExtractError('No se encontró ninguna transmisión activa de video o audio en la página.');
      }
    } catch (err) {
      console.error('Error al extraer stream con Playwright:', err);
      setExtractError(err.message || 'No fue posible extraer el stream de la página web');
    } finally {
      setExtracting(false);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handlePathChange = (e) => {
    const val = e.target.value;
    if (val === 'CUSTOM') {
      setUseCustomPath(true);
    } else {
      setUseCustomPath(false);
      setFormData((prev) => ({ ...prev, storagePath: val }));
    }
  };

  const handleDelete = async () => {
    if (!channelId) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteChannel(channelId);
      if (onDeleted) {
        onDeleted(channelId, formData.name);
      } else {
        onClose();
      }
    } catch (err) {
      console.error('Error al eliminar canal desde el modal:', err);
      setError(err.message || 'No fue posible eliminar el canal');
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const finalPath = useCustomPath ? formData.customStoragePath.trim() : formData.storagePath;

    if (!formData.name.trim()) {
      setError('El nombre del canal es obligatorio');
      return;
    }
    if (!formData.streamUrl.trim()) {
      setError('La URL del stream es obligatoria');
      return;
    }
    if (!finalPath) {
      setError('La ruta de almacenamiento no puede estar vacía');
      return;
    }

    setSubmitting(true);
    setError(null);

    const cleanUrl = stripClipFragment(formData.streamUrl);
    const payload = {
      name: formData.name.trim(),
      sourceUrl: cleanUrl,
      streamUrl: cleanUrl,
      format: formData.format,
      blockDurationMinutes: parseInt(formData.blockDurationMinutes, 10) || 60,
      storagePath: finalPath,
      startTime: formData.startTime,
      endTime: formData.endTime,
      enabled: formData.enabled,
      active: formData.enabled,
      clipStartSeconds: clipRange.clipStartSeconds,
      clipEndSeconds: clipRange.clipEndSeconds,
    };

    try {
      const result = await updateChannel(channelId, payload);
      onUpdated({ ...channel, ...payload, ...result });
      onClose();
    } catch (err) {
      console.error('Error al actualizar canal:', err);
      setError(err.message || 'No fue posible guardar los cambios en el canal');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-gray-900 border border-gray-700 w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 bg-gray-950">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-blue-600/20 text-blue-400 rounded-lg">
              <Video size={18} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">Editar Canal #{String(channelId).padStart(3, '0')}</h3>
              <p className="text-xs text-gray-400">Modifica los parámetros de captura y almacenamiento</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-gray-800 transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-center gap-2.5 p-3 bg-red-950/60 border border-red-800 rounded-xl text-red-200 text-sm">
              <AlertCircle size={16} className="text-red-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Nombre */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
                Nombre del Canal *
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="Ej. Respaldo01"
                required
                className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 transition-colors"
              />
            </div>

            {/* Formato de salida */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
                Formato de Salida
              </label>
              <select
                name="format"
                value={formData.format}
                onChange={handleChange}
                className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 transition-colors"
              >
                <option value="MKV">MKV (Video estándar de alta calidad)</option>
                <option value="MP3">MP3 (Solo audio - 192 kbps)</option>
              </select>
            </div>
          </div>

          {/* Extractor Asistido de Páginas Web */}
          <div className="bg-gray-950 border border-blue-900/40 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-blue-400">
                <Globe size={16} />
                <span className="text-xs font-bold uppercase tracking-wider text-blue-300">
                  Extractor Asistido de Páginas Web
                </span>
              </div>
              <span className="text-[10px] text-gray-400">
                Chromium Headless
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={webPageUrl}
                onChange={handleWebPageChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleExtractStream();
                  }
                }}
                placeholder="https://www.radioformula.com.mx/sonora o enlace del portal..."
                className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="button"
                onClick={handleExtractStream}
                disabled={extracting || !webPageUrl.trim()}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-500 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                {extracting ? (
                  <>
                    <Loader2 size={14} className="animate-spin text-blue-200" />
                    <span>Extrayendo...</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} />
                    <span>Extraer</span>
                  </>
                )}
              </button>
            </div>

            {/* Aviso de auto-detección */}
            {extractNotice && (
              <div className="flex items-center gap-1.5 p-2 bg-blue-950/70 border border-blue-700/60 rounded-lg text-blue-200 text-xs">
                <ArrowDown size={14} className="text-blue-400 shrink-0" />
                <span>{extractNotice}</span>
              </div>
            )}

            {/* Éxito de extracción */}
            {extractSuccess && (
              <div className="flex items-start gap-1.5 p-2 bg-emerald-950/70 border border-emerald-700/60 rounded-lg text-emerald-200 text-xs">
                <CheckCircle2 size={14} className="text-emerald-400 shrink-0 mt-0.5" />
                <div className="flex-1 break-all">
                  <span className="font-semibold">¡Stream detectado y actualizado!</span>
                  <p className="text-[10px] text-emerald-300 font-mono mt-0.5">{extractSuccess}</p>
                </div>
              </div>
            )}

            {/* Error de extracción */}
            {extractError && (
              <div className="flex items-center gap-1.5 p-2 bg-red-950/70 border border-red-800/60 rounded-lg text-red-200 text-xs">
                <AlertCircle size={14} className="text-red-400 shrink-0" />
                <span>{extractError}</span>
              </div>
            )}
          </div>

          {/* Stream URL */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300">
                URL del Stream (Directa HLS/RTMP o Portal Web) *
              </label>
              {extractYouTubeVideoId(formData.streamUrl) && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-950/80 text-emerald-300 border border-emerald-700/60">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  YouTube detectado
                </span>
              )}
            </div>
            <input
              type="text"
              name="streamUrl"
              value={formData.streamUrl}
              onChange={handleChange}
              placeholder="https://.../live.m3u8, rtmp://... o https://portal-en-vivo.com"
              required
              className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3.5 py-2.5 text-sm font-mono text-blue-300 focus:outline-none focus:border-blue-500 transition-colors"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              Admite transmisiones directas y páginas web con reproductores dinámicos (extracción vía Playwright).
            </p>

            <YouTubeTrimPreview
              streamUrl={formData.streamUrl}
              initialStart={clipRange.clipStartSeconds}
              initialEnd={clipRange.clipEndSeconds}
              onClipChange={setClipRange}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Duración del Bloque (Segmentación) */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
                Duración del Bloque (Segmentación) *
              </label>
              <select
                name="blockDurationMinutes"
                value={formData.blockDurationMinutes}
                onChange={handleChange}
                className="w-full bg-gray-950 border border-blue-500/50 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-white focus:outline-none focus:border-blue-500 transition-colors"
              >
                <option value="10">10 min (Rápido / Segmentos cortos)</option>
                <option value="60">60 min (1 Hora - Estándar)</option>
                <option value="120">120 min (2 Horas)</option>
                <option value="180">180 min (3 Horas)</option>
              </select>
              <p className="text-[11px] text-gray-400 mt-1">
                FFmpeg cortará y rotará los archivos automáticamente cada {formData.blockDurationMinutes} minutos.
              </p>
            </div>

            {/* Estado Habilitado */}
            <div className="flex flex-col justify-center">
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-2">
                Disponibilidad Operativa
              </label>
              <label className="flex items-center gap-3 bg-gray-950 border border-gray-700 p-2.5 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  name="enabled"
                  checked={formData.enabled}
                  onChange={handleChange}
                  className="w-4 h-4 text-blue-600 rounded bg-gray-900 border-gray-700 focus:ring-blue-500 cursor-pointer"
                />
                <span className="text-sm font-medium text-gray-200">
                  {formData.enabled ? 'Canal Activo y Habilitado' : 'Canal Inactivo / En Pausa'}
                </span>
              </label>
            </div>
          </div>

          {/* Ruta de Almacenamiento */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
              Ruta Exacta de Destino (Almacenamiento) *
            </label>
            <div className="space-y-2">
              <select
                value={useCustomPath ? 'CUSTOM' : formData.storagePath}
                onChange={handlePathChange}
                className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3.5 py-2.5 text-sm font-mono text-gray-200 focus:outline-none focus:border-blue-500"
              >
                {availableStoragePaths.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
                {isAdmin && <option value="CUSTOM">+ Escribir ruta personalizada...</option>}
              </select>

              {useCustomPath && (
                <input
                  type="text"
                  name="customStoragePath"
                  value={formData.customStoragePath || formData.storagePath}
                  onChange={(e) => {
                    setFormData((prev) => ({
                      ...prev,
                      customStoragePath: e.target.value,
                      storagePath: e.target.value,
                    }));
                  }}
                  placeholder="/ruta/destino/absoluta"
                  required
                  className="w-full bg-gray-950 border border-blue-500/60 rounded-lg px-3.5 py-2 text-sm font-mono text-white focus:outline-none"
                />
              )}
            </div>
          </div>

          {/* Horario Programado */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
                Hora de Inicio
              </label>
              <input
                type="time"
                name="startTime"
                value={formData.startTime}
                onChange={handleChange}
                className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3.5 py-2 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
                Hora de Fin
              </label>
              <input
                type="time"
                name="endTime"
                value={formData.endTime}
                onChange={handleChange}
                className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3.5 py-2 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Botones de acción */}
          <div className="flex items-center justify-between gap-3 pt-4 border-t border-gray-800">
            <div>
              {onDeleted && (
                !confirmDelete ? (
                  <button
                    type="button"
                    disabled={submitting || deleting}
                    onClick={() => setConfirmDelete(true)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-red-950/40 hover:bg-red-900/60 text-red-400 hover:text-red-300 border border-red-800/50 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                    <span>Eliminar Canal</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 animate-fade-in">
                    <span className="text-xs text-red-300 font-semibold">¿Seguro?</span>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDelete}
                      className="px-2.5 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 flex items-center gap-1"
                    >
                      {deleting ? <Loader2 size={12} className="animate-spin" /> : null}
                      Sí, borrar
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-300 rounded text-xs transition-colors cursor-pointer"
                    >
                      No
                    </button>
                  </div>
                )
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting || deleting}
                className="px-4 py-2 bg-gray-800 hover:bg-gray-750 text-gray-300 border border-gray-700 rounded-lg text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || deleting}
                className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-semibold shadow-lg shadow-blue-600/30 transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin text-white" />
                    <span>Guardando...</span>
                  </>
                ) : (
                  <>
                    <Save size={16} />
                    <span>Guardar Cambios</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
