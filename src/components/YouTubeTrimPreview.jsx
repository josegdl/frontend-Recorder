import React, { useEffect, useRef, useState } from 'react';
import { Scissors, Play, Square, Info } from 'lucide-react';

const CLIP_FRAGMENT_REGEX = /#clip=(\d+)-(\d*)$/;

export function extractYouTubeVideoId(url) {
  if (!url) return null;
  const cleanUrl = url.replace(CLIP_FRAGMENT_REGEX, '').trim();
  const match = cleanUrl.match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([^&?/#]+)/i);
  return match ? match[1] : null;
}

export function stripClipFragment(url) {
  if (!url) return '';
  return url.replace(CLIP_FRAGMENT_REGEX, '').trim();
}

export function parseClipFragment(url) {
  if (!url) return null;
  const match = url.trim().match(CLIP_FRAGMENT_REGEX);
  if (!match) return null;
  const start = parseInt(match[1], 10);
  const end = match[2] ? parseInt(match[2], 10) : 0;
  if (Number.isNaN(start) || start < 0) return null;
  if (end > 0 && end <= start) return { start, end: 0 };
  return { start, end: Number.isNaN(end) ? 0 : end };
}

function formatTime(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function parseTimeString(value) {
  if (!value) return null;
  const parts = value.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some((p) => Number.isNaN(p) || p < 0)) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return null;
}

let ytApiPromise = null;
function loadYouTubeIframeApi() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === 'function') prevReady();
      resolve(window.YT);
    };
  });
  return ytApiPromise;
}

export default function YouTubeTrimPreview({ streamUrl, initialStart = null, initialEnd = null, onClipChange }) {
  const videoId = extractYouTubeVideoId(streamUrl);
  const existingClip = (initialStart !== null && initialStart !== undefined)
    ? { start: Number(initialStart) || 0, end: Number(initialEnd) || 0 }
    : parseClipFragment(streamUrl);

  const [captureFull, setCaptureFull] = useState(!existingClip);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [startSec, setStartSec] = useState(existingClip ? existingClip.start : 0);
  const [endSec, setEndSec] = useState(existingClip ? existingClip.end : 0);
  const [startInput, setStartInput] = useState(formatTime(existingClip ? existingClip.start : 0));
  const [endInput, setEndInput] = useState(formatTime(existingClip ? existingClip.end : 0));
  const [testingSegment, setTestingSegment] = useState(false);

  const playerContainerRef = useRef(null);
  const playerRef = useRef(null);
  const timerRef = useRef(null);

  const emitClipChange = (full, start, end) => {
    if (typeof onClipChange !== 'function') return;
    if (full) {
      onClipChange({ clipStartSeconds: null, clipEndSeconds: null });
    } else if (end > start) {
      onClipChange({ clipStartSeconds: Math.floor(start), clipEndSeconds: Math.floor(end) });
    } else {
      onClipChange({ clipStartSeconds: Math.floor(Math.max(0, start)), clipEndSeconds: null });
    }
  };

  useEffect(() => {
    if (!videoId || !playerContainerRef.current) return undefined;
    let cancelled = false;

    loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !playerContainerRef.current) return;
      if (playerRef.current && playerRef.current.destroy) {
        playerRef.current.destroy();
      }

      playerRef.current = new YT.Player(playerContainerRef.current, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars: {
          autoplay: 0,
          controls: 1,
          rel: 0,
          enablejsapi: 1,
          origin: window.location.origin,
          modestbranding: 1,
        },
        events: {
          onReady: (event) => {
            const iframe = event.target.getIframe?.();
            if (iframe) {
              iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            }
            const d = Math.floor(event.target.getDuration?.() || 0);
            if (d > 0) {
              setDuration(d);
              setEndSec((prev) => {
                const next = prev > 0 ? Math.min(prev, d) : d;
                setEndInput(formatTime(next));
                return next;
              });
            }
          },
        },
      });
    });

    timerRef.current = setInterval(() => {
      const player = playerRef.current;
      if (!player || typeof player.getCurrentTime !== 'function') return;
      const t = player.getCurrentTime() || 0;
      setCurrentTime(t);
      const d = Math.floor(player.getDuration?.() || 0);
      if (d > 0 && d !== duration) setDuration(d);
    }, 400);

    return () => {
      cancelled = true;
      if (timerRef.current) clearInterval(timerRef.current);
      if (playerRef.current && playerRef.current.destroy) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
    };
  }, [videoId]);

  useEffect(() => {
    if (!testingSegment) return;
    if (currentTime >= endSec && endSec > startSec) {
      playerRef.current?.pauseVideo?.();
      setTestingSegment(false);
    }
  }, [currentTime, testingSegment, startSec, endSec]);

  if (!videoId) return null;

  const updateStart = (val) => {
    const clamped = Math.max(0, Math.min(Math.floor(val), Math.max(0, (duration || endSec || 86400) - 1)));
    setStartSec(clamped);
    setStartInput(formatTime(clamped));
    if (!captureFull) emitClipChange(false, clamped, endSec);
  };

  const updateEnd = (val) => {
    const maxVal = duration > 0 ? duration : 86400;
    const clamped = Math.max(0, Math.min(Math.floor(val), maxVal));
    setEndSec(clamped);
    setEndInput(formatTime(clamped));
    if (!captureFull) emitClipChange(false, startSec, clamped);
  };

  const handleToggleFull = (checked) => {
    setCaptureFull(checked);
    setTestingSegment(false);
    emitClipChange(checked, startSec, endSec);
  };

  const handleTestSegment = () => {
    const player = playerRef.current;
    if (!player || typeof player.seekTo !== 'function' || endSec <= startSec) return;
    if (testingSegment) {
      player.pauseVideo?.();
      setTestingSegment(false);
    } else {
      player.seekTo(startSec, true);
      player.playVideo?.();
      setTestingSegment(true);
    }
  };

  const segmentLength = endSec > startSec ? endSec - startSec : 0;

  return (
    <div className="mt-3 p-4 bg-gray-900/80 border border-blue-900/60 rounded-xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-300">
          <Scissors size={14} className="text-blue-400" />
          <span>Vista previa y recorte de YouTube (opcional)</span>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-200 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={captureFull}
            onChange={(e) => handleToggleFull(e.target.checked)}
            className="w-4 h-4 accent-blue-600 rounded cursor-pointer"
          />
          <span>Capturar video completo / En vivo</span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5 space-y-1.5">
          <div className="relative aspect-video w-full rounded-lg overflow-hidden bg-black border border-gray-800">
            <div ref={playerContainerRef} className="w-full h-full" />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-gray-400">
            <span>Video {videoId}</span>
            <span className="text-blue-300">Actual: {formatTime(currentTime)}</span>
          </div>
        </div>

        <div className={`lg:col-span-7 space-y-3 ${captureFull ? 'opacity-50 pointer-events-none' : ''}`}>
          <div className="p-3 bg-gray-950/70 border border-gray-800 rounded-lg space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-emerald-400 font-semibold">● IN: {formatTime(startSec)}</span>
              <span className="text-red-400 font-semibold">OUT: {formatTime(endSec)} ●</span>
            </div>
            <div className="space-y-1">
              <input
                type="range"
                min={0}
                max={Math.max(duration, 1)}
                value={Math.min(startSec, Math.max(duration, 1))}
                onChange={(e) => updateStart(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
              <input
                type="range"
                min={0}
                max={Math.max(duration, 1)}
                value={Math.min(endSec, Math.max(duration, 1))}
                onChange={(e) => updateEnd(Number(e.target.value))}
                className="w-full accent-red-500 cursor-pointer"
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-gray-500">
              <span>00:00:00</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3 bg-gray-950/70 border border-emerald-900/50 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">Inicio de captura</span>
                <button
                  type="button"
                  onClick={() => updateStart(currentTime)}
                  className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-950 hover:bg-emerald-900 text-emerald-300 border border-emerald-700/60 rounded cursor-pointer"
                >
                  Fijar aquí
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateStart(startSec - 1)}
                  className="px-2 py-1.5 text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-200 rounded cursor-pointer"
                >
                  -1s
                </button>
                <input
                  type="text"
                  value={startInput}
                  onChange={(e) => setStartInput(e.target.value)}
                  onBlur={() => {
                    const parsed = parseTimeString(startInput);
                    if (parsed !== null) updateStart(parsed);
                    else setStartInput(formatTime(startSec));
                  }}
                  className="w-full text-center bg-gray-900 border border-gray-700 rounded px-2 py-1.5 text-xs font-mono text-white outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => updateStart(startSec + 1)}
                  className="px-2 py-1.5 text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-200 rounded cursor-pointer"
                >
                  +1s
                </button>
              </div>
            </div>

            <div className="p-3 bg-gray-950/70 border border-red-900/50 rounded-lg space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-red-400">Fin de captura</span>
                <button
                  type="button"
                  onClick={() => updateEnd(currentTime)}
                  className="px-2 py-0.5 text-[10px] font-semibold bg-red-950 hover:bg-red-900 text-red-300 border border-red-700/60 rounded cursor-pointer"
                >
                  Fijar aquí
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateEnd(endSec - 1)}
                  className="px-2 py-1.5 text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-200 rounded cursor-pointer"
                >
                  -1s
                </button>
                <input
                  type="text"
                  value={endInput}
                  onChange={(e) => setEndInput(e.target.value)}
                  onBlur={() => {
                    const parsed = parseTimeString(endInput);
                    if (parsed !== null) updateEnd(parsed);
                    else setEndInput(formatTime(endSec));
                  }}
                  className="w-full text-center bg-gray-900 border border-gray-700 rounded px-2 py-1.5 text-xs font-mono text-white outline-none focus:border-red-500"
                />
                <button
                  type="button"
                  onClick={() => updateEnd(endSec + 1)}
                  className="px-2 py-1.5 text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-200 rounded cursor-pointer"
                >
                  +1s
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleTestSegment}
              disabled={segmentLength <= 0}
              className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-40 text-gray-100 border border-gray-700 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              {testingSegment ? <Square size={12} className="text-red-400" /> : <Play size={12} className="text-blue-400" />}
              <span>{testingSegment ? 'Detener prueba' : 'Probar segmento'}</span>
            </button>
            <div className="px-3 py-1.5 bg-blue-950/60 border border-blue-800/60 rounded-lg text-xs font-mono text-blue-200">
              Segmento a capturar: <span className="font-semibold text-white">{formatTime(segmentLength)}</span>
            </div>
          </div>

          <p className="flex items-start gap-1.5 text-[11px] text-gray-400">
            <Info size={13} className="shrink-0 mt-0.5 text-gray-500" />
            <span>El recorte manual de YouTube tendrá prioridad sobre la segmentación automática para este enlace.</span>
          </p>
        </div>
      </div>
    </div>
  );
}
