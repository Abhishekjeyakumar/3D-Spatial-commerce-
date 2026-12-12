'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Image from 'next/image';
import type { ModelViewerElement } from '@google/model-viewer';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { Product } from '@/types/product';
import { ARCapabilityReport, detectARCapabilities } from '@/lib/ar-capabilities';
import { formatDimensions, formatPrice } from '@/lib/format';
import { ensureModelViewerLoaded } from '@/lib/model-viewer-loader';
import {
  ARSessionStatusSnapshot,
  GLBLoadStatus,
  InteractionMode,
  WebGLDiagnosticInfo,
  WebXRARSessionManager,
  WebXRFeatureProbeResults,
  WebXRSessionState,
} from '@/lib/webxr/ar-session-manager';
import { CameraFallbackManager } from '@/lib/webxr/camera-fallback-manager';
import { WebXRAROverlay } from '@/components/ar/WebXRAROverlay';
import { ARDiagnosticPanel } from '@/components/ar/ARDiagnosticPanel';

type ARLaunchPhase =
  | 'checking'
  | 'ready-webxr'
  | 'launching-webxr'
  | 'presenting-webxr'
  | 'presenting-camera'
  | 'loading-quicklook'
  | 'ready-quicklook'
  | 'launching-quicklook'
  | 'presenting-quicklook'
  | 'unsupported'
  | 'permission-denied'
  | 'error';

interface ARProductLauncherProps {
  product: Product;
  initialCapabilities?: ARCapabilityReport | null;
  onClose: () => void;
}

const INITIAL_STATUS: ARSessionStatusSnapshot = {
  surfaceState: 'scanning',
  surfaceMessage: 'Initializing AR surface detection…',
  trackingLost: false,
  placedCount: 0,
  selectedId: null,
  selectedProductName: null,
  selectedProductPrice: null,
  totalPlacedPrice: 0,
  selectedScale: 1,
  anchorsSupported: false,
  referenceSpaceType: 'local-floor',
  lightEstimationActive: false,
  loadingModel: false,
  glbLoadStatus: 'idle',
  arSessionState: 'idle',
  initStage: 'idle',
  webglInfo: null,
  featureProbe: {
    bareImmersiveAR: 'untested',
    hitTestRequired: 'untested',
    hitTestWithDomOverlay: 'untested',
  },
  domOverlayActive: false,
};

function formatError(err: unknown): string {
  if (err instanceof DOMException) {
    return `${err.name}: ${err.message || 'DOMException during AR session startup'}`;
  }
  if (err instanceof Error) {
    return `${err.name}: ${err.message}`;
  }
  return String(err);
}

export function ARProductLauncher({
  product,
  initialCapabilities = null,
  onClose,
}: ARProductLauncherProps) {
  const modelViewerRef = useRef<ModelViewerElement | null>(null);
  const webxrCanvasContainerRef = useRef<HTMLDivElement | null>(null);
  const webxrOverlayRef = useRef<HTMLDivElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const sessionManagerRef = useRef<WebXRARSessionManager | null>(null);
  const cameraManagerRef = useRef<CameraFallbackManager | null>(null);

  const capabilitiesRef = useRef<ARCapabilityReport | null>(initialCapabilities);
  const modelLoadedRef = useRef(false);
  const phaseRef = useRef<ARLaunchPhase>('checking');
  const autoLaunchAttemptedRef = useRef(false);

  const [capabilities, setCapabilities] = useState<ARCapabilityReport | null>(
    initialCapabilities
  );
  const [phase, setPhase] = useState<ARLaunchPhase>('checking');
  const [statusMessage, setStatusMessage] = useState<string>(
    'Checking device AR support and spatial tracking capabilities…'
  );
  const [viewerRegistered, setViewerRegistered] = useState(false);
  const [quickLookModelLoaded, setQuickLookModelLoaded] = useState(false);
  const [useQuickLook, setUseQuickLook] = useState(false);

  // Diagnostic state
  const [glbStatus, setGlbStatus] = useState<GLBLoadStatus>('idle');
  const [sessionState, setSessionState] = useState<WebXRSessionState>('idle');
  const [initStage, setInitStage] = useState<string>('idle');
  const [webglInfo, setWebglInfo] = useState<WebGLDiagnosticInfo | null>(null);
  const [featureProbe, setFeatureProbe] = useState<WebXRFeatureProbeResults | null>(null);
  const [probingFeatures, setProbingFeatures] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  // Live WebXR session UI state
  const [activeWebXRProduct, setActiveWebXRProduct] = useState<Product>(product);
  const [arSessionStatus, setArSessionStatus] =
    useState<ARSessionStatusSnapshot>(INITIAL_STATUS);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('move');

  const updatePhase = useCallback((nextPhase: ARLaunchPhase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  const stopWebXRSession = useCallback(async () => {
    if (sessionManagerRef.current) {
      await sessionManagerRef.current.stop();
      sessionManagerRef.current = null;
    }
    if (cameraManagerRef.current) {
      cameraManagerRef.current.stop();
      cameraManagerRef.current = null;
    }
    if (webxrCanvasContainerRef.current) {
      webxrCanvasContainerRef.current.innerHTML = '';
    }
  }, []);

  const handleClose = useCallback(async () => {
    await stopWebXRSession();
    onClose();
  }, [onClose, stopWebXRSession]);

  const startCameraFallback = useCallback(
    async (isAutoAttempt = false) => {
      const video = cameraVideoRef.current;
      const container = webxrCanvasContainerRef.current;
      const overlayRoot = webxrOverlayRef.current;
      if (!video || !container || !overlayRoot) {
        updatePhase('error');
        setStatusMessage('Camera preview container is not ready.');
        return;
      }

      await stopWebXRSession();

      const freshCanvas = document.createElement('canvas');
      freshCanvas.className = 'h-full w-full block';
      container.appendChild(freshCanvas);

      const prepareCameraState = () => {
        setLastError(null);
        setActiveWebXRProduct(product);
        setInteractionMode('move');
        setArSessionStatus({
          ...INITIAL_STATUS,
          surfaceState: 'detected',
          surfaceMessage: `Opening camera & loading ${product.name}…`,
          arSessionState: 'active',
          initStage: 'camera-fallback',
        });
        setSessionState('active');
        setInitStage('camera-fallback');
        updatePhase('presenting-camera');
      };

      if (isAutoAttempt) {
        prepareCameraState();
      } else {
        flushSync(prepareCameraState);
      }

      const camManager = new CameraFallbackManager(product, {
        onStatusChange: (snapshot) => {
          setArSessionStatus(snapshot);
          setGlbStatus(snapshot.glbLoadStatus);
          setSessionState(snapshot.arSessionState);
          setInitStage(snapshot.initStage);
        },
        onError: (msg) => {
          console.error('[ARSpace Camera] Error:', msg);
          setLastError(msg);
        },
        onSessionEnd: () => {
          cameraManagerRef.current = null;
          onClose();
        },
      });
      cameraManagerRef.current = camManager;

      try {
        await camManager.start(video, freshCanvas, overlayRoot);
      } catch (err) {
        const errText = formatError(err);
        console.error('[ARSpace Camera] Failed to open camera:', err);
        camManager.stop();
        cameraManagerRef.current = null;
        if (webxrCanvasContainerRef.current) {
          webxrCanvasContainerRef.current.innerHTML = '';
        }
        setSessionState('failed');
        setLastError(errText);

        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          updatePhase('permission-denied');
          setStatusMessage(
            'Camera permission was denied. Allow camera access in Chrome site settings and tap Retry.'
          );
        } else {
          updatePhase('error');
          setStatusMessage(`Could not open rear camera (${errText}).`);
        }
      }
    },
    [onClose, product, stopWebXRSession, updatePhase]
  );

  const startCustomWebXRSession = useCallback(
    async (isAutoAttempt = false) => {
      const container = webxrCanvasContainerRef.current;
      const overlayRoot = webxrOverlayRef.current;
      if (!container || !overlayRoot) {
        const msg = 'WebXR DOM containers are not mounted.';
        console.error('[ARSpace WebXR]', msg);
        setLastError(msg);
        updatePhase('error');
        return;
      }

      await stopWebXRSession();

      // Create a fresh canvas for every WebXR session to avoid stale WebGL contexts
      const freshCanvas = document.createElement('canvas');
      freshCanvas.className = 'h-full w-full block';
      container.appendChild(freshCanvas);

      const prepareLaunchState = () => {
        setLastError(null);
        setActiveWebXRProduct(product);
        setInteractionMode('move');
        setArSessionStatus({
          ...INITIAL_STATUS,
          arSessionState: 'requesting-session',
          initStage: 'requestSession',
        });
        setSessionState('requesting-session');
        setInitStage('requestSession');
        setWebglInfo(null);
        setGlbStatus('idle');
        updatePhase('launching-webxr');
        setStatusMessage('Requesting WebXR spatial tracking and camera access…');
      };

      // Only flushSync during an explicit click handler, never from lifecycle effects
      if (isAutoAttempt) {
        prepareLaunchState();
      } else {
        flushSync(prepareLaunchState);
      }

      const manager = new WebXRARSessionManager(product, {
        onStatusChange: (snapshot) => {
          setArSessionStatus(snapshot);
          setGlbStatus(snapshot.glbLoadStatus);
          setSessionState(snapshot.arSessionState);
          setInitStage(snapshot.initStage);
          setWebglInfo(snapshot.webglInfo);
          setFeatureProbe(snapshot.featureProbe);
        },
        onError: (msg) => {
          console.error('[ARSpace WebXR] Runtime error:', msg);
          setLastError(msg);
        },
        onSessionEnd: () => {
          console.info('[ARSpace WebXR] XRSession ended.');
          sessionManagerRef.current = null;
          setSessionState('ended');
          if (webxrCanvasContainerRef.current) {
            webxrCanvasContainerRef.current.innerHTML = '';
          }
          onClose();
        },
      });
      sessionManagerRef.current = manager;

      try {
        await manager.start(freshCanvas, overlayRoot);
        setSessionState('active');
        updatePhase('presenting-webxr');
      } catch (err) {
        const errText = formatError(err);
        const diag = manager.getDiagnosticsSnapshot();
        console.error('[ARSpace WebXR] Session startup failed at stage:', diag.initStage, err);

        setInitStage(diag.initStage);
        setWebglInfo(diag.webglInfo);
        setFeatureProbe(diag.featureProbe);

        await manager.stop();
        sessionManagerRef.current = null;
        if (webxrCanvasContainerRef.current) {
          webxrCanvasContainerRef.current.innerHTML = '';
        }

        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          const msgLower = (err.message || '').toLowerCase();
          if (
            isAutoAttempt &&
            (msgLower.includes('activation') || msgLower.includes('gesture'))
          ) {
            setSessionState('idle');
            setInitStage('idle');
            setLastError(null);
            updatePhase('ready-webxr');
            setStatusMessage(
              `Tap "Start AR Camera" below to start WebXR placement for ${product.name}.`
            );
            return;
          }
          setSessionState('failed');
          setLastError(errText);
          updatePhase('permission-denied');
          setStatusMessage(
            'Camera or WebXR spatial tracking permission was denied. Allow camera access in browser settings and retry.'
          );
          return;
        }

        if (err instanceof DOMException && err.name === 'SecurityError') {
          setSessionState('failed');
          setLastError(errText);
          updatePhase('unsupported');
          setStatusMessage('WebXR requires a secure HTTPS connection (or localhost).');
          return;
        }

        setSessionState('failed');
        setLastError(errText);

        // On mobile devices where WebXR immersive-ar is rejected (e.g. non-ARCore phone),
        // launch live rear-camera + 3D product overlay directly so user sees the product in their camera.
        const canUseLiveCamera =
          Boolean(capabilitiesRef.current?.isMobile) &&
          typeof navigator !== 'undefined' &&
          Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

        if (canUseLiveCamera) {
          console.warn(
            '[ARSpace] WebXR rejected on this device; switching to Live Camera View:',
            errText
          );
          await startCameraFallback(isAutoAttempt);
          return;
        }

        updatePhase('error');
        if (
          diag.featureProbe.bareImmersiveAR === 'passed' &&
          diag.featureProbe.hitTestRequired === 'failed'
        ) {
          setStatusMessage(
            `Base immersive-ar is supported, but required feature "hit-test" was rejected (${errText}). Check that Google Play Services for AR (ARCore) is installed/updated.`
          );
        } else if (
          diag.featureProbe.hitTestRequired === 'passed' &&
          diag.featureProbe.hitTestWithDomOverlay === 'failed'
        ) {
          setStatusMessage(
            `Hit-test works, but "dom-overlay" configuration failed (${errText}).`
          );
        } else {
          setStatusMessage(
            `WebXR session failed at stage "${diag.initStage}" (${errText}).`
          );
        }
      }
    },
    [onClose, product, startCameraFallback, stopWebXRSession, updatePhase]
  );

  const handleRunFeatureProbe = useCallback(async () => {
    setProbingFeatures(true);
    setLastError(null);
    try {
      const results = await WebXRARSessionManager.runProgressiveFeatureProbe(
        webxrOverlayRef.current
      );
      setFeatureProbe(results);
      if (results.domOverlayError) {
        setLastError(results.domOverlayError);
      } else if (results.hitTestError) {
        setLastError(results.hitTestError);
      } else if (results.bareError) {
        setLastError(results.bareError);
      }
    } finally {
      setProbingFeatures(false);
    }
  }, []);

  const triggerQuickLook = useCallback(async () => {
    const mv = modelViewerRef.current;
    if (!mv) return;

    console.info('[ARSpace Diagnostics] Attempting Apple AR Quick Look launch…');
    if (!mv.canActivateAR) {
      updatePhase('ready-quicklook');
      setStatusMessage('Tap "Open AR Quick Look" below to launch native iOS AR.');
      return;
    }

    try {
      setSessionState('requesting-session');
      updatePhase('launching-quicklook');
      setStatusMessage('Opening Apple AR Quick Look…');
      await mv.activateAR();
    } catch (err) {
      const errText = formatError(err);
      console.error('[ARSpace QuickLook] activateAR failed:', err);
      setSessionState('failed');
      setLastError(errText);
      updatePhase('error');
      setStatusMessage(`Could not launch Apple AR Quick Look (${errText}).`);
    }
  }, [updatePhase]);

  // Probe capabilities and initialize selected AR backend
  useEffect(() => {
    let active = true;
    modelLoadedRef.current = false;
    setQuickLookModelLoaded(false);
    setUseQuickLook(false);
    setLastError(null);
    setGlbStatus('idle');
    setSessionState('idle');

    const applyCapabilityReport = (report: ARCapabilityReport) => {
      if (!active) return;
      capabilitiesRef.current = report;
      setCapabilities(report);

      console.info(
        `[ARSpace Diagnostics] Product=${product.id}, Mode=${report.preferredBackend}, Browser=${report.browserName}, Secure=${report.isSecureContext}, xr=${report.hasNavigatorXR}, immersive-ar=${report.supportsWebXR}, hit-test=${report.supportsHitTest}`
      );

      if (!report.isSupported) {
        setSessionState('failed');
        setLastError(report.reason ?? 'No supported WebXR or Quick Look backend.');
        updatePhase('unsupported');
        setStatusMessage(
          report.reason ||
            'WebXR AR placement is not supported on this device or browser.'
        );
        return;
      }

      if (report.preferredBackend === 'custom-webxr') {
        if (report.cameraPermission === 'denied') {
          setSessionState('failed');
          setLastError('Camera permission denied in browser settings.');
          updatePhase('permission-denied');
          setStatusMessage(
            report.reason ||
              'Camera access is blocked. Allow camera permission in browser settings.'
          );
          return;
        }

        updatePhase('ready-webxr');
        setStatusMessage(
          `WebXR Hit Test ready for ${product.name}. Tap "Start AR Camera" to begin surface detection.`
        );

        if (!autoLaunchAttemptedRef.current) {
          autoLaunchAttemptedRef.current = true;
          queueMicrotask(() => {
            if (active) {
              void startCustomWebXRSession(true);
            }
          });
        }
      } else if (report.preferredBackend === 'quick-look') {
        setUseQuickLook(true);
        setGlbStatus('loading');
        void ensureModelViewerLoaded().then(() => {
          if (active) setViewerRegistered(true);
        });
        updatePhase('loading-quicklook');
        setStatusMessage(`Loading ${product.name} GLB for Apple AR Quick Look…`);
      }
    };

    if (initialCapabilities) {
      applyCapabilityReport(initialCapabilities);
    } else {
      updatePhase('checking');
      detectARCapabilities()
        .then(applyCapabilityReport)
        .catch((err) => {
          if (!active) return;
          const errText = formatError(err);
          console.error('[ARSpace Diagnostics] Detection error:', err);
          setLastError(errText);
          updatePhase('error');
          setStatusMessage(`Unable to detect AR capabilities (${errText}).`);
        });
    }

    return () => {
      active = false;
      void stopWebXRSession();
    };
  }, [initialCapabilities, product, startCustomWebXRSession, stopWebXRSession, updatePhase]);

  // Attach model-viewer listeners ONLY when iOS Quick Look is active
  useEffect(() => {
    const mv = modelViewerRef.current;
    if (!useQuickLook || !viewerRegistered || !mv) return;

    const handleLoad = () => {
      modelLoadedRef.current = true;
      setQuickLookModelLoaded(true);
      setGlbStatus('loaded');
      console.info('[ARSpace QuickLook] GLB loaded:', product.modelUrl);
      updatePhase('ready-quicklook');
      setStatusMessage(
        '3D model loaded. Tap below to open Apple AR Quick Look.'
      );
    };

    const handleError = (event: Event) => {
      const msg = `Failed to load 3D model at ${product.modelUrl}.`;
      console.error('[ARSpace QuickLook] Model load error:', event);
      setGlbStatus('failed');
      setLastError(msg);
      updatePhase('error');
      setStatusMessage(msg);
    };

    const handleARStatus = (event: Event) => {
      const status =
        (event as CustomEvent<{ status?: string }>).detail?.status ??
        'not-presenting';
      console.info('[ARSpace QuickLook] ar-status:', status);
      if (status === 'session-started' || status === 'object-placed') {
        setSessionState('active');
        updatePhase('presenting-quicklook');
      } else if (status === 'failed') {
        setSessionState('failed');
        setLastError('Apple AR Quick Look reported status=failed.');
        updatePhase('unsupported');
        setStatusMessage('Apple AR Quick Look failed to start on this device.');
      } else if (status === 'not-presenting' && modelLoadedRef.current) {
        setSessionState('ended');
        updatePhase('ready-quicklook');
      }
    };

    mv.addEventListener('load', handleLoad);
    mv.addEventListener('error', handleError);
    mv.addEventListener('ar-status', handleARStatus);

    return () => {
      mv.removeEventListener('load', handleLoad);
      mv.removeEventListener('error', handleError);
      mv.removeEventListener('ar-status', handleARStatus);
    };
  }, [useQuickLook, viewerRegistered, product, updatePhase]);

  // Escape key closes non-presenting dialog
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose]);

  const isPresentingWebXR =
    phase === 'launching-webxr' || phase === 'presenting-webxr';
  const isPresentingCamera = phase === 'presenting-camera';
  const isPresentingARView = isPresentingWebXR || isPresentingCamera;
  const isPresentingQuickLook = phase === 'presenting-quicklook';

  return (
    <div
      className={
        isPresentingARView || isPresentingQuickLook
          ? 'fixed inset-0 z-50'
          : 'fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-stone-950/70 p-4 backdrop-blur-sm'
      }
      role="dialog"
      aria-modal="true"
      aria-labelledby="ar-launcher-title"
    >
      {/* Rear Camera Video Feed for Live Camera Fallback */}
      <video
        ref={cameraVideoRef}
        playsInline
        muted
        autoPlay
        className={
          isPresentingCamera
            ? 'fixed inset-0 z-30 h-full w-full object-cover'
            : 'pointer-events-none fixed inset-0 -z-30 opacity-0'
        }
      />

      {/* WebGL Canvas Container + DOM Overlay root kept mounted for WebXR / Camera view */}
      <div
        ref={webxrCanvasContainerRef}
        className={
          isPresentingARView
            ? 'fixed inset-0 z-40 h-full w-full'
            : 'pointer-events-none fixed inset-0 -z-20 h-full w-full opacity-0'
        }
      />

      <div
        className={
          isPresentingARView
            ? 'fixed inset-0 z-50'
            : 'pointer-events-none fixed inset-0 -z-20 opacity-0'
        }
      >
        <WebXRAROverlay
          overlayRef={webxrOverlayRef}
          activeProduct={activeWebXRProduct}
          capabilities={capabilities}
          status={arSessionStatus}
          interactionMode={interactionMode}
          errorMessage={lastError}
          onClose={() => void handleClose()}
          onSelectActiveProduct={(nextProduct) => {
            setActiveWebXRProduct(nextProduct);
            setLastError(null);
            if (cameraManagerRef.current) {
              void cameraManagerRef.current.setActiveProduct(nextProduct);
            } else {
              void sessionManagerRef.current?.setActiveProduct(nextProduct);
            }
          }}
          onChangeInteractionMode={(mode) => {
            setInteractionMode(mode);
            cameraManagerRef.current?.setInteractionMode(mode);
            sessionManagerRef.current?.setInteractionMode(mode);
          }}
          onResetSelected={() => {
            cameraManagerRef.current?.resetSelectedObject();
            sessionManagerRef.current?.resetSelectedObject();
          }}
          onRemoveSelected={() => {
            cameraManagerRef.current?.removeSelectedObject();
            sessionManagerRef.current?.removeSelectedObject();
          }}
        />
      </div>

      {/* Model-Viewer ONLY for WebXR/QuickLook (Scene Viewer intentionally excluded) */}
      {useQuickLook && viewerRegistered && (
        <div
          className={
            isPresentingQuickLook
              ? 'fixed inset-0 z-50 bg-transparent'
              : 'pointer-events-none fixed inset-0 -z-10 opacity-0'
          }
          aria-hidden={!isPresentingQuickLook}
        >
          <model-viewer
            ref={(el: ModelViewerElement | null) => {
              modelViewerRef.current = el;
            }}
            src={product.modelUrl}
            {...(product.iosModelUrl ? { 'ios-src': product.iosModelUrl } : {})}
            poster={product.image}
            ar
            ar-modes="webxr quick-look"
            ar-placement={product.placementType === 'vertical' ? 'wall' : 'floor'}
            ar-scale="fixed"
            camera-controls
            touch-action="pan-y"
            interaction-prompt="none"
            loading="eager"
            alt={`${product.name} 3D model`}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
      )}

      {/* Pre-launch / Diagnostics / Unsupported Card */}
      {!isPresentingARView && !isPresentingQuickLook && (
        <div className="relative my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-stone-100 px-6 py-4">
            <button
              type="button"
              onClick={() => void handleClose()}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 transition hover:text-stone-950"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Catalogue
            </button>
            <button
              type="button"
              onClick={() => void handleClose()}
              aria-label="Close AR launcher"
              className="rounded-full p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-6">
            <div className="flex items-center gap-4">
              <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                <Image
                  src={product.image}
                  alt={product.name}
                  fill
                  sizes="96px"
                  className="object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-xs font-medium uppercase tracking-wider text-stone-500">
                  {product.category}
                </span>
                <h2
                  id="ar-launcher-title"
                  className="truncate text-lg font-semibold text-stone-900"
                >
                  {product.name}
                </h2>
                <p className="text-sm font-medium text-stone-700">
                  {formatPrice(product.price)}
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-stone-50 p-3.5 text-xs">
              <div>
                <p className="text-stone-500">Real-world dimensions</p>
                <p className="mt-0.5 font-medium text-stone-900">
                  {formatDimensions(product.width, product.height, product.depth)}
                </p>
              </div>
              <div>
                <p className="text-stone-500">Target surface</p>
                <p className="mt-0.5 font-medium capitalize text-stone-900">
                  {product.surfaceTarget === 'wall'
                    ? 'Vertical Wall'
                    : product.surfaceTarget === 'table'
                      ? 'Desk / Table Surface'
                      : 'Floor Surface'}
                </p>
              </div>
            </div>

            {/* Status Panel */}
            <div className="mt-5 rounded-xl border border-stone-200 p-4">
              {(phase === 'checking' ||
                phase === 'loading-quicklook' ||
                phase === 'launching-quicklook') && (
                <div className="flex items-start gap-3">
                  <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-stone-900" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">
                      {phase === 'checking'
                        ? 'Checking AR Capabilities'
                        : phase === 'loading-quicklook'
                          ? 'Loading 3D Asset'
                          : 'Opening Apple AR Quick Look'}
                    </p>
                    <p className="mt-1 text-sm text-stone-600">{statusMessage}</p>
                  </div>
                </div>
              )}

              {phase === 'ready-webxr' && (
                <div className="flex items-start gap-3">
                  <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">
                      WebXR Surface Placement Ready
                    </p>
                    <p className="mt-1 text-sm text-stone-600">{statusMessage}</p>
                  </div>
                </div>
              )}

              {phase === 'ready-quicklook' && (
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">
                      Apple AR Quick Look Ready
                    </p>
                    <p className="mt-1 text-sm text-stone-600">{statusMessage}</p>
                  </div>
                </div>
              )}

              {phase === 'unsupported' && (
                <div className="flex items-start gap-3">
                  <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">
                      WebXR AR Unavailable on This Browser
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-stone-600">
                      {statusMessage}
                    </p>
                    <ul className="mt-3 space-y-1 text-xs text-stone-500">
                      <li>
                        • Android: Open this HTTPS link directly in{' '}
                        <strong>Google Chrome</strong> (not an in-app browser)
                        with <strong>Google Play Services for AR</strong> installed.
                      </li>
                      <li>
                        • iPhone / iPad: Open in <strong>Safari</strong> for Apple
                        AR Quick Look.
                      </li>
                    </ul>
                  </div>
                </div>
              )}

              {phase === 'permission-denied' && (
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">
                      Camera &amp; Spatial Access Required
                    </p>
                    <p className="mt-1 text-sm text-stone-600">{statusMessage}</p>
                  </div>
                </div>
              )}

              {phase === 'error' && (
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">
                      WebXR Session Error
                    </p>
                    <p className="mt-1 text-sm text-stone-600">{statusMessage}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Temporary AR Diagnostic Panel */}
            <ARDiagnosticPanel
              capabilities={capabilities}
              glbStatus={glbStatus}
              sessionState={sessionState}
              initStage={initStage}
              webglInfo={webglInfo}
              featureProbe={featureProbe}
              probingFeatures={probingFeatures}
              onRunFeatureProbe={() => void handleRunFeatureProbe()}
              lastError={lastError}
            />

            {/* Actions */}
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
              {(phase === 'ready-webxr' ||
                phase === 'error' ||
                (phase === 'permission-denied' &&
                  capabilities?.preferredBackend === 'custom-webxr')) && (
                <button
                  type="button"
                  onClick={() => void startCustomWebXRSession(false)}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-stone-800"
                >
                  <Camera className="h-4 w-4" />
                  {phase === 'permission-denied' || phase === 'error'
                    ? 'Retry AR Camera'
                    : 'Start AR Camera'}
                </button>
              )}

              {capabilities?.isMobile &&
                (phase === 'unsupported' ||
                  phase === 'error' ||
                  phase === 'permission-denied') && (
                  <button
                    type="button"
                    onClick={() => void startCameraFallback(false)}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
                  >
                    <Camera className="h-4 w-4" />
                    Open Live Camera View
                  </button>
                )}

              {useQuickLook &&
                (phase === 'ready-quicklook' || phase === 'loading-quicklook') && (
                  <button
                    type="button"
                    disabled={!quickLookModelLoaded}
                    onClick={() => void triggerQuickLook()}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-stone-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Camera className="h-4 w-4" />
                    Open AR Quick Look
                  </button>
                )}

              <button
                type="button"
                onClick={() => void handleClose()}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white px-5 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-50"
              >
                Back to Catalogue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
