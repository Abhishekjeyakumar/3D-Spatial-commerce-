export type ARPlatform = 'ios' | 'android' | 'desktop' | 'unknown';

export type CameraPermissionState =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported'
  | 'unknown';

export type ARBackend = 'custom-webxr' | 'quick-look' | 'none';

export interface WebXRFeatureFlags {
  hasNavigatorXR: boolean;
  immersiveAR: boolean;
  hitTest: boolean;
  anchors: boolean;
  lightEstimation: boolean;
  domOverlay: boolean;
}

export interface ARCapabilityReport {
  browserName: string;
  platform: ARPlatform;
  isSecureContext: boolean;
  isMobile: boolean;
  hasNavigatorXR: boolean;
  supportsWebXR: boolean;
  supportsHitTest: boolean;
  supportsQuickLook: boolean;
  webxrFeatures: WebXRFeatureFlags;
  preferredBackend: ARBackend;
  isSupported: boolean;
  cameraPermission: CameraPermissionState;
  reason?: string;
}

export function detectBrowserName(): string {
  if (typeof navigator === 'undefined') return 'Unknown (SSR)';
  const ua = navigator.userAgent || '';

  if (/SamsungBrowser\/([\d.]+)/i.test(ua)) {
    const m = ua.match(/SamsungBrowser\/([\d.]+)/i);
    return `Samsung Internet ${m?.[1] ?? ''}`.trim();
  }
  if (/EdgA\/([\d.]+)/i.test(ua) || /Edg\/([\d.]+)/i.test(ua)) {
    const m = ua.match(/EdgA?\/([\d.]+)/i);
    return `Microsoft Edge ${m?.[1] ?? ''}`.trim();
  }
  if (/CriOS\/([\d.]+)/i.test(ua)) {
    const m = ua.match(/CriOS\/([\d.]+)/i);
    return `Chrome iOS ${m?.[1] ?? ''}`.trim();
  }
  if (/FxiOS\/([\d.]+)/i.test(ua)) {
    const m = ua.match(/FxiOS\/([\d.]+)/i);
    return `Firefox iOS ${m?.[1] ?? ''}`.trim();
  }
  if (/Firefox\/([\d.]+)/i.test(ua)) {
    const m = ua.match(/Firefox\/([\d.]+)/i);
    return `Firefox ${m?.[1] ?? ''}`.trim();
  }
  if (/wv\)/i.test(ua) || /Instagram|FBAN|FBAV|Line\/|MicroMessenger/i.test(ua)) {
    return 'In-App WebView';
  }
  if (/Chrome\/([\d.]+)/i.test(ua) && !/Chromium/i.test(ua)) {
    const m = ua.match(/Chrome\/([\d.]+)/i);
    return `Chrome ${m?.[1] ?? ''}`.trim();
  }
  if (/Version\/([\d.]+).*Safari/i.test(ua) && /Safari/i.test(ua)) {
    const m = ua.match(/Version\/([\d.]+)/i);
    return `Safari ${m?.[1] ?? ''}`.trim();
  }
  return ua.slice(0, 48) || 'Unknown Browser';
}

export function detectPlatform(): ARPlatform {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'unknown';
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);

  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua) && maxTouchPoints === 0) {
    return 'desktop';
  }
  return maxTouchPoints > 0 ? 'unknown' : 'desktop';
}

export function checkQuickLookSupport(): boolean {
  if (typeof document === 'undefined') return false;
  const anchor = document.createElement('a');
  return Boolean(anchor.relList && anchor.relList.supports('ar'));
}

export async function checkWebXRSupport(): Promise<WebXRFeatureFlags> {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      hasNavigatorXR: false,
      immersiveAR: false,
      hitTest: false,
      anchors: false,
      lightEstimation: false,
      domOverlay: false,
    };
  }

  const nav = navigator as Navigator & {
    xr?: { isSessionSupported: (mode: string) => Promise<boolean> };
  };
  const hasNavigatorXR = Boolean(
    nav.xr && typeof nav.xr.isSessionSupported === 'function'
  );

  if (!hasNavigatorXR || !nav.xr) {
    return {
      hasNavigatorXR: false,
      immersiveAR: false,
      hitTest: false,
      anchors: false,
      lightEstimation: false,
      domOverlay: false,
    };
  }

  let immersiveAR = false;
  try {
    immersiveAR = await nav.xr.isSessionSupported('immersive-ar');
  } catch (err) {
    console.warn('[ARSpace Diagnostics] isSessionSupported("immersive-ar") threw:', err);
    immersiveAR = false;
  }

  const xrSessionProto =
    typeof XRSession !== 'undefined'
      ? (XRSession.prototype as unknown as Record<string, unknown>)
      : null;
  const xrHitTestProto =
    typeof XRHitTestResult !== 'undefined'
      ? (XRHitTestResult.prototype as unknown as Record<string, unknown>)
      : null;

  const hitTest = Boolean(
    immersiveAR &&
      xrSessionProto &&
      typeof xrSessionProto.requestHitTestSource === 'function'
  );
  const anchors = Boolean(
    immersiveAR &&
      xrHitTestProto &&
      typeof xrHitTestProto.createAnchor === 'function'
  );
  const lightEstimation = Boolean(
    immersiveAR &&
      xrSessionProto &&
      typeof xrSessionProto.requestLightProbe === 'function'
  );
  const domOverlay = immersiveAR && typeof HTMLElement !== 'undefined';

  return {
    hasNavigatorXR,
    immersiveAR,
    hitTest,
    anchors,
    lightEstimation,
    domOverlay,
  };
}

export async function queryCameraPermission(): Promise<CameraPermissionState> {
  if (typeof navigator === 'undefined') return 'unknown';
  if (!navigator.permissions || typeof navigator.permissions.query !== 'function') {
    return 'unknown';
  }
  try {
    const status = await navigator.permissions.query({
      name: 'camera' as PermissionName,
    });
    if (
      status.state === 'granted' ||
      status.state === 'prompt' ||
      status.state === 'denied'
    ) {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function detectARCapabilities(): Promise<ARCapabilityReport> {
  const browserName = detectBrowserName();
  const platform = detectPlatform();
  const isSecureContext =
    typeof window !== 'undefined' ? window.isSecureContext : false;
  const isMobile = platform === 'ios' || platform === 'android';

  const [webxrFeatures, cameraPermission] = await Promise.all([
    isSecureContext
      ? checkWebXRSupport()
      : Promise.resolve<WebXRFeatureFlags>({
          hasNavigatorXR:
            typeof navigator !== 'undefined' &&
            Boolean((navigator as Navigator & { xr?: unknown }).xr),
          immersiveAR: false,
          hitTest: false,
          anchors: false,
          lightEstimation: false,
          domOverlay: false,
        }),
    queryCameraPermission(),
  ]);

  const hasNavigatorXR = webxrFeatures.hasNavigatorXR;
  const supportsWebXR = webxrFeatures.immersiveAR;
  const supportsHitTest = webxrFeatures.immersiveAR && webxrFeatures.hitTest;
  const supportsQuickLook = platform === 'ios' && checkQuickLookSupport();

  // Prioritize WebXR on Android/WebXR browsers; preserve Quick Look on iOS.
  // Do NOT fall back to external Scene Viewer.
  let preferredBackend: ARBackend = 'none';
  if (supportsWebXR && supportsHitTest) {
    preferredBackend = 'custom-webxr';
  } else if (supportsQuickLook) {
    preferredBackend = 'quick-look';
  }

  const isSupported = preferredBackend !== 'none';

  let reason: string | undefined;
  if (!isSecureContext && isMobile) {
    reason =
      'WebXR requires a secure HTTPS connection (or localhost). Open this app over HTTPS to enable AR camera placement.';
  } else if (!isSupported) {
    if (platform === 'desktop') {
      reason =
        'Desktop browsers do not support mobile AR camera placement. Open the HTTPS URL on an ARCore-supported Android phone (Google Chrome) or iPhone/iPad (Safari).';
    } else if (platform === 'ios') {
      reason =
        'Apple AR Quick Look is unavailable in this browser. Open this HTTPS URL in Safari on iOS/iPadOS.';
    } else if (platform === 'android') {
      if (!hasNavigatorXR) {
        reason =
          `Your browser (${browserName}) does not expose navigator.xr (WebXR). Open this URL in Google Chrome on Android (avoid in-app WebViews).`;
      } else if (!supportsWebXR) {
        reason =
          `navigator.xr exists in ${browserName}, but immersive-ar is unsupported on this device/browser. Ensure "Google Play Services for AR" (ARCore) is installed and updated, and use Google Chrome.`;
      } else if (!supportsHitTest) {
        reason =
          `WebXR immersive-ar is available, but the WebXR Hit Test API (requestHitTestSource) is unsupported in ${browserName}. Update Google Chrome and Google Play Services for AR.`;
      }
    } else {
      reason =
        'This device or browser does not support WebXR immersive-ar with Hit Test or Apple AR Quick Look.';
    }
  } else if (preferredBackend === 'custom-webxr' && cameraPermission === 'denied') {
    reason =
      'Camera permission is currently blocked for this site. Allow camera access in your browser site settings so WebXR can start.';
  }

  const report: ARCapabilityReport = {
    browserName,
    platform,
    isSecureContext,
    isMobile,
    hasNavigatorXR,
    supportsWebXR,
    supportsHitTest,
    supportsQuickLook,
    webxrFeatures,
    preferredBackend,
    isSupported,
    cameraPermission,
    reason,
  };

  console.info('[ARSpace Diagnostics] Capability report:', report);
  return report;
}
