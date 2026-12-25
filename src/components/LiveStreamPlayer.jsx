import React, { useEffect, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Maximize,
  Radio,
  Video,
  AlertTriangle,
  RadioTower,
  Loader2,
  ExternalLink,
} from 'lucide-react';

let ytApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Entorno sin ventana del navegador'));
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const prevCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevCallback === 'function') prevCallback();
        resolve(window.YT);
      };

      const existingScript = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!existingScript) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => {
          ytApiPromise = null;
          reject(new Error('No se pudo cargar la API de YouTube IFrame'));
        };
        document.head.appendChild(tag);
      } else {
        const check = setInterval(() => {
          if (window.YT && window.YT.Player) {
            clearInterval(check);
            resolve(window.YT);
          }
        }, 100);
        setTimeout(() => {
          clearInterval(check);
          if (!(window.YT && window.YT.Player)) {
            ytApiPromise = null;
            reject(new Error('Tiempo de espera agotado al cargar YouTube IFrame API'));
          }
        }, 10000);
      }
    });
  }
  return ytApiPromise;
}

function extractYouTubeId(url) {
  if (!url) return null;
  const regex = /(?:youtube\.com\/(?:watch\?v=|live\/|embed\/|shorts\/)|youtu\.be\/)([^&?/\s]+)/i;
  const match = String(url).match(regex);
  return match ? match[1] : null;
}

/**
 * Reproductor en vivo de transmisiones (YouTube IFrame API, HLS .m3u8, MP3 y flujos HTTP).
 * Permite visualizar el flujo de imagen real en tiempo real en el navegador
 * mientras el backend FFmpeg continúa grabando los archivos secuenciales en disco.
 */
export default function LiveStreamPlayer({
  streamUrl,
  sourceUrl = '',
  channelName,
  format = 'MKV',
  protocol = 'M3U8_HLS',
  isRecording = false,
  liveStatus = 'IDLE',
  reloadTrigger = 0,
  requiresRelay = false,
  activatingPreview = false,
  onActivatePreview,
}) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const containerRef = useRef(null);
  const ytHostRef = useRef(null);
  const ytPlayerRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true); // Muteado por defecto para evitar saturación sonora
  const isMutedRef = useRef(true);
  const [streamError, setStreamError] = useState(null);
  const [isLoadingStream, setIsLoadingStream] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  const youtubeVideoId = extractYouTubeId(sourceUrl) || extractYouTubeId(streamUrl);
  const isYouTube =
    String(protocol).toUpperCase() === 'YOUTUBE' ||
    Boolean(youtubeVideoId) ||
    String(sourceUrl).toLowerCase().includes('youtube.com') ||
    String(sourceUrl).toLowerCase().includes('youtu.be');

  const isAudio = String(format).toUpperCase() === 'MP3';
  const isHls = !isYouTube && String(streamUrl).toLowerCase().includes('.m3u8');
  const isPureAudio = !isYouTube && isAudio && !isHls;
  const isRtmp =
    !isYouTube &&
    (String(streamUrl).toLowerCase().startsWith('rtmp://') ||
      (String(protocol).toUpperCase() === 'RTMP' && !isHls));

  // Auto-reintentar señal cuando el canal pasa a estado RECORDING tras haber fallado antes (no aplica a YouTube IFrame)
  useEffect(() => {
    if (isYouTube) return;
    if (liveStatus === 'RECORDING' && streamError) {
      const timer = setTimeout(() => {
        setStreamError(null);
        setReloadKey((k) => k + 1);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [liveStatus, streamError, isYouTube]);

  // Inicialización exclusiva para canales de YouTube mediante YouTube IFrame Player API
  useEffect(() => {
    if (!isYouTube) return;

    if (!youtubeVideoId) {
      setIsLoadingStream(false);
      setStreamError('Canal de YouTube pendiente de enlace de transmisión en vivo');
      return;
    }

    let cancelled = false;
    let playerInstance = null;
    const host = ytHostRef.current;
    if (!host) return;

    setIsLoadingStream(true);
    setStreamError(null);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytHostRef.current) return;
        ytHostRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.style.width = '100%';
        mountNode.style.height = '100%';
        ytHostRef.current.appendChild(mountNode);

        playerInstance = new YT.Player(mountNode, {
          videoId: youtubeVideoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            mute: 1,
            controls: 0,
            disablekb: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              ytPlayerRef.current = event.target;
              setIsLoadingStream(false);
              setStreamError(null);
              try {
                if (isMutedRef.current) {
                  event.target.mute();
                } else {
                  event.target.unMute();
                  event.target.setVolume(100);
                }
                event.target.playVideo();
                setIsPlaying(true);
              } catch {
                setIsPlaying(false);
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              // YT.PlayerState: PLAYING=1, PAUSED=2, ENDED=0
              if (event.data === 1) {
                setIsPlaying(true);
                setIsLoadingStream(false);
                setStreamError(null);
              } else if (event.data === 2 || event.data === 0) {
                setIsPlaying(false);
              }
            },
            onError: (event) => {
              if (cancelled) return;
              setIsLoadingStream(false);
              if (event.data === 101 || event.data === 150) {
                setStreamError('El canal de YouTube deshabilitó la reproducción embebida externa');
              } else {
                setStreamError('No fue posible cargar la transmisión en vivo de YouTube');
              }
            },
          },
        });
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('Error cargando YouTube IFrame API:', err);
        setIsLoadingStream(false);
        setStreamError(err.message || 'No se pudo inicializar el reproductor de YouTube');
      });

    return () => {
      cancelled = true;
      if (playerInstance && typeof playerInstance.destroy === 'function') {
        try {
          playerInstance.destroy();
        } catch {
          // ignore
        }
      }
      ytPlayerRef.current = null;
      if (host) {
        host.innerHTML = '';
      }
    };
  }, [isYouTube, youtubeVideoId, reloadKey, reloadTrigger]);

  // Inicialización y enlace de HLS / Vídeo (para canales NO YouTube: encoders, HLS, Web, Facebook)
  useEffect(() => {
    if (isYouTube || !streamUrl || isPureAudio || isRtmp) {
      if (!isYouTube) setIsLoadingStream(false);
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    let hlsInstance = null;
    let retryTimer = null;
    let stallWatchdog = null;
    let destroyed = false;
    let networkRetries = 0;
    let mediaRetries = 0;

    setIsLoadingStream(true);
    setStreamError(null);

    const failWithMessage = (msg) => {
      if (destroyed) return;
      if (stallWatchdog) {
        clearTimeout(stallWatchdog);
        stallWatchdog = null;
      }
      setStreamError(msg);
      setIsLoadingStream(false);
      if (hlsInstance) {
        hlsInstance.destroy();
        hlsInstance = null;
      }
    };

    // Si en 15s no hay manifiesto reproducible (ej. playlist vacia o bloqueo RTMP), mostrar estado accionable
    stallWatchdog = setTimeout(() => {
      failWithMessage(
        requiresRelay && !isRecording
          ? 'Transmisión en espera: inicia la grabación o activa la vista previa'
          : 'Tiempo de espera agotado al sintonizar el flujo HLS (revisa consola o pulsa Reintentar)'
      );
    }, 15000);

    const initHls = () => {
      if (destroyed) return;
      try {
        if (window.Hls && window.Hls.isSupported()) {
          hlsInstance = new window.Hls({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 30,
            autoStartLoad: true,
          });

          hlsInstance.loadSource(streamUrl);
          hlsInstance.attachMedia(video);

          hlsInstance.on(window.Hls.Events.MANIFEST_PARSED, () => {
            if (destroyed) return;
            if (stallWatchdog) {
              clearTimeout(stallWatchdog);
              stallWatchdog = null;
            }
            networkRetries = 0;
            mediaRetries = 0;
            setIsLoadingStream(false);
            setStreamError(null);
            video.muted = isMuted;
            video.play()
              .then(() => setIsPlaying(true))
              .catch(() => {
                setIsPlaying(false);
              });
          });

          hlsInstance.on(window.Hls.Events.ERROR, (event, data) => {
            if (destroyed || !data.fatal) return;
            switch (data.type) {
              case window.Hls.ErrorTypes.NETWORK_ERROR:
                if (networkRetries < 2) {
                  networkRetries += 1;
                  retryTimer = setTimeout(() => {
                    if (!destroyed && hlsInstance) {
                      hlsInstance.startLoad();
                    }
                  }, 1500);
                } else {
                  failWithMessage(
                    requiresRelay && !isRecording
                      ? 'Transmisión en espera: inicia la grabación o activa la vista previa'
                      : 'La señal no responde aún o el servidor HLS local (puerto 8085) no está activo'
                  );
                }
                break;
              case window.Hls.ErrorTypes.MEDIA_ERROR:
                if (mediaRetries < 3) {
                  mediaRetries += 1;
                  hlsInstance.recoverMediaError();
                } else {
                  failWithMessage('Error de decodificación en la señal recibida');
                }
                break;
              default:
                failWithMessage('La fuente de vídeo no está emitiendo o no permite reproducción web directa');
                break;
            }
          });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          // Soporte nativo HLS (Safari / iOS)
          video.src = streamUrl;
          video.muted = isMuted;
          video.addEventListener('loadedmetadata', () => {
            setIsLoadingStream(false);
            video.play().catch(() => setIsPlaying(false));
          });
        } else {
          // Fallback a elemento de vídeo estándar
          video.src = streamUrl;
          video.muted = isMuted;
          video.play().catch(() => {});
          setIsLoadingStream(false);
        }
      } catch (err) {
        console.warn('Error al iniciar decodificador de vídeo:', err);
        failWithMessage('Error al conectar con el reproductor de vídeo');
      }
    };

    if (window.Hls) {
      initHls();
    } else {
      // Inyección dinámica de Hls.js si el script del CDN aún está cargando
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';
      script.async = true;
      script.onload = () => initHls();
      script.onerror = () => {
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = streamUrl;
          video.play().catch(() => {});
        } else {
          failWithMessage('No fue posible cargar el decodificador HLS en el navegador');
        }
      };
      document.head.appendChild(script);
    }

    return () => {
      destroyed = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (stallWatchdog) clearTimeout(stallWatchdog);
      if (hlsInstance) {
        hlsInstance.destroy();
      }
      if (video) {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [streamUrl, isPureAudio, isRtmp, reloadKey, reloadTrigger]);

  // Manejo de reproducción de audio directo (MP3 / AAC / Shoutcast sin .m3u8)
  useEffect(() => {
    if (!isPureAudio || !streamUrl) return;
    const audio = audioRef.current;
    if (!audio) return;

    audio.src = streamUrl;
    audio.muted = isMuted;
    setIsLoadingStream(false);
  }, [streamUrl, isPureAudio, isMuted, reloadKey, reloadTrigger]);

  const togglePlayPause = () => {
    if (isYouTube) {
      const player = ytPlayerRef.current;
      if (!player) return;
      try {
        if (isPlaying) {
          player.pauseVideo();
          setIsPlaying(false);
        } else {
          player.playVideo();
          setIsPlaying(true);
        }
      } catch {
        // ignore
      }
      return;
    }

    const media = isPureAudio ? audioRef.current : videoRef.current;
    if (!media) return;
    if (media.paused) {
      media.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      media.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    if (isYouTube && ytPlayerRef.current) {
      try {
        if (nextMuted) {
          ytPlayerRef.current.mute();
        } else {
          ytPlayerRef.current.unMute();
          ytPlayerRef.current.setVolume(100);
        }
      } catch {
        // ignore
      }
    }

    if (videoRef.current) videoRef.current.muted = nextMuted;
    if (audioRef.current) audioRef.current.muted = nextMuted;
  };

  const handleFullscreen = () => {
    if (containerRef.current) {
      if (!document.fullscreenElement) {
        containerRef.current.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }
  };

  const handleReload = () => {
    setStreamError(null);
    setIsLoadingStream(true);
    setReloadKey((k) => k + 1);
  };

  // CASO RTMP: Notificación informativa (los navegadores no soportan RTMP directo)
  if (isRtmp) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-gray-950 to-gray-900 text-center relative overflow-hidden">
        {/* Badge superior de grabación */}
        <div className="absolute top-3 left-3 z-20">
          {isRecording ? (
            <span className="bg-red-600/90 text-white font-bold text-[10px] px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-md shadow-red-950 animate-pulse">
              <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
              REC · GRABANDO EN DISCO
            </span>
          ) : (
            <span className="bg-gray-800 text-gray-300 font-semibold text-[10px] px-2.5 py-1 rounded-full border border-gray-700">
              STREAM RTMP DETENIDO
            </span>
          )}
        </div>

        <div className="p-3 bg-blue-950/40 border border-blue-700/50 rounded-2xl text-blue-400 mb-3 shadow-lg">
          <RadioTower size={32} />
        </div>
        <h4 className="text-xs font-bold text-gray-200 uppercase tracking-wider mb-1">
          Fuente de Vídeo RTMP Directo
        </h4>
        <p className="text-[11px] text-gray-400 max-w-xs leading-relaxed">
          Los navegadores modernos no soportan decodificación nativa de <span className="text-blue-300 font-mono">rtmp://</span>.
          El motor de backend (FFmpeg) está capturando y guardando este canal directamente en el disco.
        </p>
      </div>
    );
  }

  // CASO AUDIO MP3: Visualizador de onda (soporta YouTube IFrame oculto, HLS .m3u8 o audio directo)
  if (isAudio) {
    return (
      <div
        ref={containerRef}
        className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-gray-950 via-gray-900 to-black relative overflow-hidden"
      >
        {isYouTube ? (
          <div ref={ytHostRef} className="w-px h-px opacity-0 pointer-events-none absolute" />
        ) : isHls ? (
          <video ref={videoRef} playsInline muted={isMuted} className="hidden" />
        ) : (
          <audio ref={audioRef} />
        )}

        {/* Badge superior de grabación */}
        <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
          {isRecording ? (
            <span className="bg-red-600/90 text-white font-bold text-[10px] px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-md shadow-red-950 animate-pulse">
              <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
              REC · GRABANDO AUDIO
            </span>
          ) : (
            <span className="bg-gray-800 text-gray-300 font-semibold text-[10px] px-2.5 py-1 rounded-full border border-gray-700">
              AUDIO EN ESPERA
            </span>
          )}
        </div>

        {/* Animación de barras de frecuencia de audio */}
        <div className="flex items-center gap-1.5 h-16 my-4">
          {[40, 75, 50, 90, 100, 60, 80, 45, 95, 65, 85, 50].map((h, i) => (
            <div
              key={i}
              className={`w-2 rounded-full transition-all duration-150 ${
                isPlaying && !isMuted
                  ? 'bg-gradient-to-t from-emerald-500 to-blue-400 animate-pulse'
                  : 'bg-gray-700 h-2'
              }`}
              style={{
                height: isPlaying && !isMuted ? `${h}%` : '8px',
                animationDelay: `${i * 80}ms`,
              }}
            />
          ))}
        </div>

        <div className="flex items-center gap-3 mt-2 z-20">
          <button
            onClick={togglePlayPause}
            className="p-2 rounded-full bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-900/40 cursor-pointer transition-colors"
            title={isPlaying ? 'Pausar audio' : 'Reproducir audio'}
          >
            {isPlaying ? <Pause size={14} className="fill-current" /> : <Play size={14} className="fill-current" />}
          </button>

          <button
            onClick={toggleMute}
            className={`p-2 rounded-full border transition-colors cursor-pointer ${
              isMuted
                ? 'bg-gray-800 border-gray-700 text-gray-400 hover:text-white'
                : 'bg-emerald-950 border-emerald-700 text-emerald-300'
            }`}
            title={isMuted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>

          <button
            onClick={handleReload}
            className="p-2 rounded-full bg-gray-800 hover:bg-gray-750 border border-gray-700 text-gray-300 hover:text-white transition-colors cursor-pointer"
            title="Recargar señal de audio"
          >
            <RotateCcw size={14} />
          </button>
        </div>

        {streamError && (
          <div className="mt-3 flex flex-col items-center gap-2 z-20 text-center">
            <span className="text-[11px] text-amber-300 font-medium max-w-xs">{streamError}</span>
            {onActivatePreview && !isRecording && (
              <button
                onClick={onActivatePreview}
                disabled={activatingPreview}
                className="flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {activatingPreview ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} className="fill-current" />}
                <span>{activatingPreview ? 'Conectando...' : 'Activar vista previa'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // CASO VÍDEO YOUTUBE (YouTube IFrame Player API) o HLS / HTTP (M3U8)
  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden group select-none"
    >
      {isYouTube ? (
        <>
          <div ref={ytHostRef} className="w-full h-full bg-black" />
          {/* Escudo transparente para que el hover y nuestros botones personalizados funcionen fluido */}
          <div className="absolute inset-0 z-10" />
        </>
      ) : (
        <video
          ref={videoRef}
          playsInline
          muted={isMuted}
          className="w-full h-full object-contain bg-black"
        />
      )}

      {/* Spinner de carga inicial del stream */}
      {isLoadingStream && !streamError && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/80 gap-2 text-blue-400">
          <Loader2 size={32} className="animate-spin text-blue-500" />
          <span className="text-[11px] font-mono text-gray-300">
            {isYouTube ? 'Cargando reproductor de YouTube...' : 'Sintonizando señal en vivo...'}
          </span>
        </div>
      )}

      {/* Notificación si la URL no responde, falla CORS o YouTube bloquea incrustación */}
      {streamError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 p-4 text-center gap-2">
          <AlertTriangle size={24} className="text-amber-400" />
          <span className="text-xs text-gray-200 font-semibold max-w-xs">{streamError}</span>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
            {onActivatePreview && (!isRecording || (isYouTube && !youtubeVideoId)) && (
              <button
                onClick={onActivatePreview}
                disabled={activatingPreview}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {activatingPreview ? (
                  <>
                    <Loader2 size={12} className="animate-spin" />
                    <span>Conectando...</span>
                  </>
                ) : (
                  <>
                    <Play size={12} className="fill-current" />
                    <span>{isYouTube && !youtubeVideoId ? 'Detectar enlace y ver' : 'Activar vista previa'}</span>
                  </>
                )}
              </button>
            )}
            {isYouTube && sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600/80 hover:bg-red-500 text-white rounded-lg text-xs font-semibold transition-colors"
              >
                <ExternalLink size={12} />
                <span>Abrir en YouTube</span>
              </a>
            )}
            <button
              onClick={handleReload}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-800 hover:bg-gray-750 text-gray-300 border border-gray-700 rounded-lg text-xs font-medium cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Reintentar señal</span>
            </button>
          </div>
        </div>
      )}

      {/* BADGE FLOTANTE SUPERIOR: Indica si FFmpeg está grabando el archivo en disco */}
      <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-2">
        {isRecording ? (
          <span className="bg-red-600/95 text-white font-black text-[10px] px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shadow-lg shadow-red-950 border border-red-400/30 animate-pulse tracking-wider">
            <span className="w-2 h-2 rounded-full bg-white"></span>
            REC · GUARDANDO EN DISCO
          </span>
        ) : (
          <span className="bg-black/75 backdrop-blur-sm text-gray-300 font-semibold text-[10px] px-2 py-0.5 rounded-full border border-gray-700 flex items-center gap-1.5 shadow">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
            EN VIVO (VISTA PREVIA)
          </span>
        )}
      </div>

      {/* BADGE FLOTANTE DERECHO: Protocolo e Indicador Live */}
      <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
        <span className="bg-black/70 backdrop-blur-sm text-emerald-400 font-mono text-[10px] font-bold px-2 py-0.5 rounded border border-emerald-800/40 shadow">
          LIVE
        </span>
      </div>

      {/* CONTROLES FLOTANTES EN EL PIE DEL VÍDEO (Aparecen al pasar el cursor) */}
      <div className="absolute bottom-2 inset-x-2 z-20 flex items-center justify-between bg-black/75 backdrop-blur-md px-3 py-1.5 rounded-lg border border-gray-800/80 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
        <div className="flex items-center gap-2">
          {/* Play / Pausa del feed de previsualización */}
          <button
            onClick={togglePlayPause}
            className="text-gray-300 hover:text-white cursor-pointer transition-colors"
            title={isPlaying ? 'Pausar vídeo' : 'Reanudar vídeo'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} className="fill-current" />}
          </button>

          {/* Activar / Silenciar audio del vídeo */}
          <button
            onClick={toggleMute}
            className={`cursor-pointer transition-colors flex items-center gap-1 text-[11px] font-medium ${
              isMuted ? 'text-gray-400 hover:text-white' : 'text-emerald-400 font-bold'
            }`}
            title={isMuted ? 'Activar sonido de este canal' : 'Silenciar sonido'}
          >
            {isMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            <span>{isMuted ? 'Silenciado' : 'Sonido ON'}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Recargar stream */}
          <button
            onClick={handleReload}
            className="text-gray-400 hover:text-white cursor-pointer transition-colors"
            title="Recargar stream"
          >
            <RotateCcw size={13} />
          </button>

          {/* Pantalla completa del cuadrante */}
          <button
            onClick={handleFullscreen}
            className="text-gray-400 hover:text-white cursor-pointer transition-colors"
            title="Pantalla completa"
          >
            <Maximize size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}
