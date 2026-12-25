import React, { useState, useEffect } from 'react';
import {
  Plus,
  CheckCircle2,
  AlertCircle,
  Loader2,
  HardDrive,
  Video,
  Clock,
  ShieldAlert,
  Globe,
  Sparkles,
  ArrowDown
} from 'lucide-react';
import { createChannel, getChannels, extractStreamFromPage } from '../services/api';
import YouTubeTrimPreview, { extractYouTubeVideoId, stripClipFragment } from './YouTubeTrimPreview';

const DEFAULT_STORAGE_PATHS = [
  "/GrabacionesTV/Abierta",
  "/GrabacionesTV",
  "/RadioTol",
  "/Estatal",
  "/RadioFM",
  "/RadioAM"
];

/**
 * Componente de pantalla: NEW-RECORDING
 * Permite registrar y configurar nuevos canales de stream y rutas de almacenamiento.
 */
export default function NewRecording({ role, username, onNavigate }) {
  const [channels, setChannels] = useState([]);
  const [loadingChannels, setLoadingChannels] = useState(true);

  // Formulario
  const [formData, setFormData] = useState({
    name: '',
    storagePath: DEFAULT_STORAGE_PATHS[0],
    customStoragePath: '',
    streamUrl: '',
    format: 'MKV',
    blockDurationMinutes: 60,
    startTime: '00:00',
    endTime: '23:59',
    active: true,
  });

  const [useCustomPath, setUseCustomPath] = useState(false);
  const [clipRange, setClipRange] = useState({ clipStartSeconds: null, clipEndSeconds: null });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  // Extractor asistido de páginas web y detección inteligente de enlaces
  const [webPageUrl, setWebPageUrl] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState(null);
  const [extractSuccess, setExtractSuccess] = useState(null);
  const [extractError, setExtractError] = useState(null);

  const isAdmin = role === 'ADMIN';

  // Helper para detectar si un texto corresponde a un flujo multimedia directo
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

    // Auto-detección: Si por error el usuario pega un stream directo en el campo de página web,
    // se transfiere inmediatamente al campo de stream sin consumir Chromium.
    if (isDirectStreamUrl(val)) {
      setFormData((prev) => ({
        ...prev,
        streamUrl: val.trim(),
      }));
      setWebPageUrl('');
      setExtractNotice('¡Detectamos que ingresaste un stream directo! Lo movimos automáticamente al campo de destino abajo.');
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
          // Si el extractor sugiere formato de audio (ej. MP3 para radios), lo auto-seleccionamos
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

  // Cargar canales existentes para visualización en la tabla de configuración
  const loadExistingChannels = async () => {
    try {
      const data = await getChannels();
      const list = Array.isArray(data) ? data : (data.channels || data.content || []);
      setChannels(list);
    } catch (err) {
      console.warn('No se pudo cargar la lista previa de canales:', err);
    } finally {
      setLoadingChannels(false);
    }
  };

  useEffect(() => {
    loadExistingChannels();
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handlePathSelect = (e) => {
    const val = e.target.value;
    if (val === 'CUSTOM') {
      setUseCustomPath(true);
    } else {
      setUseCustomPath(false);
      setFormData((prev) => ({ ...prev, storagePath: val }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAdmin) {
      setError('Solo los usuarios administradores pueden registrar nuevos canales.');
      return;
    }

    const finalPath = useCustomPath ? formData.customStoragePath.trim() : formData.storagePath;

    // Validaciones
    if (!formData.name.trim()) {
      setError('El nombre de la grabación o canal es obligatorio.');
      return;
    }
    if (!formData.streamUrl.trim()) {
      setError('La URL del stream (RTMP/RTSP/HLS) es obligatoria.');
      return;
    }
    if (!finalPath) {
      setError('Debe seleccionar o especificar una ruta de almacenamiento válida.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    const cleanUrl = stripClipFragment(formData.streamUrl);
    const payload = {
      name: formData.name.trim(),
      sourceUrl: cleanUrl,
      streamUrl: cleanUrl,
      storagePath: finalPath,
      format: formData.format,
      blockDurationMinutes: parseInt(formData.blockDurationMinutes, 10) || 60,
      startTime: formData.startTime,
      endTime: formData.endTime,
      enabled: formData.active,
      active: formData.active,
      createdBy: username || 'Admin',
      clipStartSeconds: clipRange.clipStartSeconds,
      clipEndSeconds: clipRange.clipEndSeconds,
    };

    try {
      await createChannel(payload);
      setSuccess(`Canal "${payload.name}" registrado correctamente (${payload.format} - Bloques de ${payload.blockDurationMinutes} min).`);
      
      // Reiniciar formulario
      setFormData({
        name: '',
        storagePath: DEFAULT_STORAGE_PATHS[0],
        customStoragePath: '',
        streamUrl: '',
        format: 'MKV',
        blockDurationMinutes: 60,
        startTime: '00:00',
        endTime: '23:59',
        active: true,
      });
      setUseCustomPath(false);
      setClipRange({ clipStartSeconds: null, clipEndSeconds: null });
      setWebPageUrl('');
      setExtractNotice(null);
      setExtractSuccess(null);
      setExtractError(null);

      // Recargar lista de canales
      loadExistingChannels();
    } catch (err) {
      console.error('Error al guardar canal:', err);
      setError(err.message || 'No fue posible registrar el canal en el backend.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="p-8 max-w-2xl mx-auto text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-full bg-red-950/60 border border-red-800 flex items-center justify-center text-red-400">
          <ShieldAlert size={32} />
        </div>
        <h2 className="text-xl font-bold text-white">Acceso Restringido</h2>
        <p className="text-gray-400 text-sm">
          Tu cuenta con rol <span className="text-emerald-400 font-semibold">{role}</span> no tiene permisos para dar de alta canales.
          Contacta a un administrador para solicitar nuevas configuraciones.
        </p>
        {onNavigate && (
          <button
            onClick={() => onNavigate('inicio')}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-750 text-gray-200 border border-gray-700 rounded-lg text-sm cursor-pointer"
          >
            Volver al Inicio
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-blue-400">Configuración y Alta de Canales</h2>
          <p className="text-gray-400 text-sm mt-0.5">
            Define nuevas fuentes de stream de video y sus parámetros de guardado persistente.
          </p>
        </div>

        {onNavigate && (
          <button
            onClick={() => onNavigate('inicio')}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-750 text-gray-200 border border-gray-700 rounded-lg text-sm cursor-pointer transition-colors"
          >
            Ver Dashboard
          </button>
        )}
      </div>

      {/* Avisos de feedback */}
      {success && (
        <div className="flex items-center gap-3 p-4 bg-emerald-950/70 border border-emerald-800 rounded-xl text-emerald-200 text-sm">
          <CheckCircle2 size={20} className="text-emerald-400 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">{success}</p>
          </div>
          {onNavigate && (
            <button
              onClick={() => onNavigate('inicio')}
              className="text-xs font-semibold text-emerald-300 underline hover:text-emerald-100 cursor-pointer"
            >
              Ir al Dashboard
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 p-4 bg-red-950/70 border border-red-800 rounded-xl text-red-200 text-sm">
          <AlertCircle size={20} className="text-red-400 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {/* Formulario de Alta */}
      <div className="bg-gray-800 rounded-xl border border-gray-700 shadow-xl p-6">
        <h3 className="text-lg font-bold text-gray-200 mb-4 flex items-center gap-2">
          <Plus size={20} className="text-blue-400" />
          <span>Registrar Nuevo Canal</span>
        </h3>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Nombre del canal */}
            <div className="col-span-1 md:col-span-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-2">
                Nombre de la Grabación / Canal *
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="Ej. RadioFormula_104-1 o ForoTV"
                required
                className="w-full bg-gray-900 border border-gray-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-gray-500 outline-none transition-all"
              />
            </div>

            {/* Extractor Asistido de Páginas Web */}
            <div className="col-span-1 md:col-span-2 bg-gray-900/90 border border-blue-900/40 rounded-xl p-4.5 space-y-3 shadow-inner">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="flex items-center gap-2 text-blue-400">
                  <Globe size={18} />
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-300">
                    Extractor Asistido de Páginas Web (Portales de Radio y TV)
                  </span>
                </div>
                <span className="text-[11px] text-gray-400">
                  Inspección automática con Chromium Headless
                </span>
              </div>

              <p className="text-xs text-gray-400 leading-relaxed">
                ¿Tu fuente es un portal de radio o televisión (ej. Radio Fórmula, Emisoras.com, Sistema Mexiquense)?
                Ingresa aquí el enlace de la página y extraeremos automáticamente el flujo <span className="text-blue-300 font-mono">.m3u8</span> o audio sin abrir la consola F12.
              </p>

              <div className="flex flex-col sm:flex-row gap-2.5">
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
                  placeholder="https://www.radioformula.com.mx/sonora o https://emisoras.com.mx/formula-1200/"
                  className="flex-1 bg-gray-950 border border-gray-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-gray-500 outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={handleExtractStream}
                  disabled={extracting || !webPageUrl.trim()}
                  className="px-4.5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-500 disabled:cursor-not-allowed text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-md shrink-0"
                >
                  {extracting ? (
                    <>
                      <Loader2 size={16} className="animate-spin text-blue-200" />
                      <span>Extrayendo Stream...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={15} />
                      <span>Extraer Stream</span>
                    </>
                  )}
                </button>
              </div>

              {/* Aviso de auto-detección */}
              {extractNotice && (
                <div className="flex items-center gap-2 p-3 bg-blue-950/70 border border-blue-700/60 rounded-lg text-blue-200 text-xs">
                  <ArrowDown size={15} className="text-blue-400 shrink-0" />
                  <span>{extractNotice}</span>
                </div>
              )}

              {/* Éxito de extracción */}
              {extractSuccess && (
                <div className="flex items-start gap-2 p-3 bg-emerald-950/70 border border-emerald-700/60 rounded-lg text-emerald-200 text-xs">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                  <div className="flex-1 break-all">
                    <span className="font-semibold">¡Transmisión detectada y copiada al campo de grabación!</span>
                    <p className="text-[11px] text-emerald-300 font-mono mt-0.5">{extractSuccess}</p>
                  </div>
                </div>
              )}

              {/* Error de extracción */}
              {extractError && (
                <div className="flex items-center gap-2 p-3 bg-red-950/70 border border-red-800/60 rounded-lg text-red-200 text-xs">
                  <AlertCircle size={15} className="text-red-400 shrink-0" />
                  <span>{extractError}</span>
                </div>
              )}
            </div>

            {/* URL del Stream */}
            <div className="col-span-1 md:col-span-2">
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300">
                  URL de la Fuente Stream (Directa para Grabar) *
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
                placeholder="https://...m3u8, rtmp://..., YouTube, o enlace extraído..."
                required
                className="w-full bg-gray-900 border border-gray-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3.5 py-2.5 text-sm font-mono text-white placeholder-gray-500 outline-none transition-all"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Enlace multimedia real que consumirá el motor de grabación FFmpeg en disco.
              </p>

              <YouTubeTrimPreview
                streamUrl={formData.streamUrl}
                onClipChange={setClipRange}
              />
            </div>

            {/* Formato de Grabación */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-2">
                Formato de Grabación *
              </label>
              <select
                name="format"
                value={formData.format}
                onChange={handleChange}
                className="w-full bg-gray-900 border border-gray-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none cursor-pointer"
              >
                <option value="MKV">MKV - Video continuo (.mkv)</option>
                <option value="MP3">MP3 - Audio (.mp3 - 192 kbps)</option>
              </select>
            </div>

            {/* Duración del Bloque (Segmentación) */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-2">
                Duración del Bloque (Segmentación) *
              </label>
              <select
                name="blockDurationMinutes"
                value={formData.blockDurationMinutes}
                onChange={handleChange}
                className="w-full bg-gray-900 border border-blue-500/50 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-white outline-none cursor-pointer"
              >
                <option value="10">10 min (Rápido / Segmentos cortos)</option>
                <option value="60">60 min (1 Hora - Estándar)</option>
                <option value="120">120 min (2 Horas)</option>
                <option value="180">180 min (3 Horas)</option>
              </select>
              <p className="text-[11px] text-gray-400 mt-1">
                Los archivos se cortarán y rotarán automáticamente cada {formData.blockDurationMinutes} min alineados al reloj.
              </p>
            </div>

            {/* Ruta de Guardado */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-2">
                Ruta de Guardado en Disco *
              </label>
              <div className="space-y-2">
                <select
                  value={useCustomPath ? 'CUSTOM' : formData.storagePath}
                  onChange={handlePathSelect}
                  className="w-full bg-gray-900 border border-gray-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 rounded-lg px-3.5 py-2.5 text-sm text-white outline-none cursor-pointer font-mono"
                >
                  {DEFAULT_STORAGE_PATHS.map((path, idx) => (
                    <option key={idx} value={path}>
                      {path}
                    </option>
                  ))}
                  <option value="CUSTOM">+ Otra ruta personalizada...</option>
                </select>

                {useCustomPath && (
                  <input
                    type="text"
                    name="customStoragePath"
                    value={formData.customStoragePath}
                    onChange={handleChange}
                    placeholder="/ruta/personalizada/de/grabacion"
                    required
                    className="w-full bg-gray-900 border border-blue-500 focus:border-blue-400 rounded-lg px-3.5 py-2 text-xs font-mono text-white placeholder-gray-500 outline-none"
                  />
                )}
              </div>
            </div>

            {/* Horario */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-2">
                Horario de Grabación (Inicio - Fin)
              </label>
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <input
                    type="time"
                    name="startTime"
                    value={formData.startTime}
                    onChange={handleChange}
                    className="w-full bg-gray-900 border border-gray-700 focus:border-blue-500 rounded-lg px-3 py-2 text-sm text-white outline-none font-mono"
                  />
                </div>
                <span className="text-gray-500 font-bold">-</span>
                <div className="flex-1">
                  <input
                    type="time"
                    name="endTime"
                    value={formData.endTime}
                    onChange={handleChange}
                    className="w-full bg-gray-900 border border-gray-700 focus:border-blue-500 rounded-lg px-3 py-2 text-sm text-white outline-none font-mono"
                  />
                </div>
              </div>
              <p className="text-[11px] text-gray-400 mt-1">Usa 00:00 a 23:59 para grabación ininterrumpida 24/7.</p>
            </div>
          </div>

          {/* Opciones adicionales: Activo por defecto */}
          <div className="flex items-center justify-between pt-3 border-t border-gray-700">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                name="active"
                checked={formData.active}
                onChange={handleChange}
                className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
              />
              <span className="text-sm text-gray-300 font-medium">Activar canal inmediatamente</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold rounded-lg shadow-lg shadow-blue-600/30 transition-all cursor-pointer text-sm"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <Plus size={16} />
                  <span>Guardar Canal</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Listado de Canales Existentes */}
      <div className="space-y-3">
        <h3 className="text-base font-semibold text-gray-300 flex items-center gap-2">
          <Video size={18} className="text-blue-400" />
          <span>Canales Registrados Actualmente</span>
        </h3>

        <div className="bg-gray-800 rounded-xl border border-gray-700 shadow-xl overflow-hidden">
          {loadingChannels ? (
            <div className="p-8 flex items-center justify-center text-gray-400 gap-2">
              <Loader2 size={20} className="animate-spin text-blue-500" />
              <span className="text-xs">Cargando canales configurados...</span>
            </div>
          ) : channels.length === 0 ? (
            <div className="p-6 text-center text-gray-400 text-sm">
              No hay canales registrados previamente. Completa el formulario para agregar el primero.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[850px]">
                <thead>
                  <tr className="bg-gray-900 border-b border-gray-700 text-xs font-semibold uppercase tracking-wider text-gray-400">
                    <th className="p-3">ID</th>
                    <th className="p-3">Nombre</th>
                    <th className="p-3">Formato</th>
                    <th className="p-3">Segmentación</th>
                    <th className="p-3">Ruta de Destino</th>
                    <th className="p-3">Stream URL</th>
                    <th className="p-3">Horario</th>
                    <th className="p-3">Creado por</th>
                    <th className="p-3 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-700 text-sm">
                  {channels.map((rec) => {
                    const id = rec.id || rec.code || rec.canalId;
                    const isActive = rec.active || rec.activo || rec.status === 'RECORDING';
                    const streamUrl = rec.sourceUrl || rec.streamUrl || rec.url || '—';
                    const storagePath = rec.storagePath || rec.ruta || '—';
                    const duration = rec.blockDurationMinutes || 60;
                    const author = rec.createdBy || 'Sistema';

                    return (
                      <tr key={id} className="hover:bg-gray-750/50">
                        <td className="p-3 font-mono text-xs text-blue-400 font-semibold">
                          #{String(id).padStart(3, '0')}
                        </td>
                        <td className="p-3 font-medium text-white">
                          {rec.name || rec.nombre || `Canal ${id}`}
                        </td>
                        <td className="p-3">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-gray-900 border border-gray-700 text-blue-300 font-semibold uppercase">
                            {rec.format || 'MKV'}
                          </span>
                        </td>
                        <td className="p-3">
                          <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-950/80 border border-blue-800 text-blue-300">
                            {duration} min
                          </span>
                        </td>
                        <td className="p-3 font-mono text-xs text-gray-300 truncate max-w-[200px]" title={storagePath}>
                          {storagePath}
                        </td>
                        <td className="p-3 font-mono text-xs text-blue-300 truncate max-w-[200px]" title={streamUrl}>
                          {streamUrl}
                        </td>
                        <td className="p-3 text-xs text-gray-300">
                          {rec.schedule || (rec.startTime && rec.endTime ? `${rec.startTime} - ${rec.endTime}` : '24/7')}
                        </td>
                        <td className="p-3 text-xs text-gray-400">
                          {author}
                        </td>
                        <td className="p-3 text-center">
                          <span
                            className={`inline-block w-2.5 h-2.5 rounded-full ${
                              isActive ? 'bg-emerald-400' : 'bg-gray-600'
                            }`}
                            title={isActive ? 'Activo' : 'Inactivo'}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
