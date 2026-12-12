import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Product } from '@/types/product';
import {
  instantiateProductClone,
  loadProductModelTemplate,
  clearProductModelCache,
  NormalizedModelTemplate,
} from '@/lib/webxr/model-cache';

export type InteractionMode = 'move' | 'rotate';

export type SurfaceDetectionState =
  | 'scanning'
  | 'detected'
  | 'vertical-unavailable';

export type GLBLoadStatus = 'idle' | 'loading' | 'loaded' | 'failed';
export type WebXRSessionState =
  | 'idle'
  | 'requesting-session'
  | 'active'
  | 'ended'
  | 'failed';

export type FeatureTestStatus = 'untested' | 'passed' | 'failed';

export interface WebXRFeatureProbeResults {
  bareImmersiveAR: FeatureTestStatus;
  bareError?: string;
  hitTestRequired: FeatureTestStatus;
  hitTestError?: string;
  hitTestWithDomOverlay: FeatureTestStatus;
  domOverlayError?: string;
}

export interface WebGLDiagnosticInfo {
  contextType: string;
  xrCompatible: boolean;
  contextLost: boolean;
  rendererXREnabled: boolean;
  sessionAttached: boolean;
  animationLoopActive: boolean;
}

export interface ARSessionStatusSnapshot {
  surfaceState: SurfaceDetectionState;
  surfaceMessage: string;
  trackingLost: boolean;
  placedCount: number;
  selectedId: string | null;
  selectedProductName: string | null;
  selectedProductPrice: number | null;
  totalPlacedPrice: number;
  selectedScale: number;
  anchorsSupported: boolean;
  referenceSpaceType: 'local-floor' | 'local';
  lightEstimationActive: boolean;
  loadingModel: boolean;
  glbLoadStatus: GLBLoadStatus;
  arSessionState: WebXRSessionState;
  initStage: string;
  webglInfo: WebGLDiagnosticInfo | null;
  featureProbe: WebXRFeatureProbeResults;
  domOverlayActive: boolean;
}

export interface ARSessionCallbacks {
  onStatusChange: (snapshot: ARSessionStatusSnapshot) => void;
  onError: (message: string) => void;
  onSessionEnd: () => void;
}

interface PlacedObjectRecord {
  id: string;
  product: Product;
  anchorGroup: THREE.Group;
  modelGroup: THREE.Group;
  selectionRing: THREE.Mesh;
  shadowPlane: THREE.Mesh | null;
  anchor: XRAnchor | null;
  initialPosition: THREE.Vector3;
  initialQuaternion: THREE.Quaternion;
  wallNormal: THREE.Vector3 | null;
  userYaw: number;
  userScale: number;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 1.6;
const VERTICAL_WARNING_DELAY_MS = 6000;
const MAX_DRAG_DISTANCE_METERS = 5.0;

export class WebXRARSessionManager {
  private readonly callbacks: ARSessionCallbacks;
  private activeProduct: Product;
  private activeTemplate: NormalizedModelTemplate | null = null;
  private loadingModel = false;
  private glbLoadStatus: GLBLoadStatus = 'idle';
  private arSessionState: WebXRSessionState = 'idle';
  private initStage = 'idle';
  private webglInfo: WebGLDiagnosticInfo | null = null;
  private domOverlayActive = false;
  private featureProbe: WebXRFeatureProbeResults = {
    bareImmersiveAR: 'untested',
    hitTestRequired: 'untested',
    hitTestWithDomOverlay: 'untested',
  };

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private xrCamera = new THREE.PerspectiveCamera();
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private directionalLight: THREE.DirectionalLight | null = null;
  private hemisphereLight: THREE.HemisphereLight | null = null;

  private reticle: THREE.Group | null = null;
  private reticleRingMat: THREE.MeshBasicMaterial | null = null;
  private reticleDotMat: THREE.MeshBasicMaterial | null = null;

  private xrSession: XRSession | null = null;
  private referenceSpace: XRReferenceSpace | null = null;
  private referenceSpaceType: 'local-floor' | 'local' = 'local-floor';
  private hitTestSource: XRHitTestSource | null = null;
  private lightProbe: XRLightProbe | null = null;
  private anchorsSupported = false;

  private lastHitResult: XRHitTestResult | null = null;
  private lastHitPosition = new THREE.Vector3();
  private lastHitQuaternion = new THREE.Quaternion();
  private lastHitWallNormal = new THREE.Vector3(0, 0, 1);
  private hasValidHit = false;

  private surfaceState: SurfaceDetectionState = 'scanning';
  private trackingLost = false;
  private verticalScanStartedAt = 0;
  private sawHorizontalDuringVerticalScan = false;

  private placedObjects = new Map<string, PlacedObjectRecord>();
  private selectedId: string | null = null;
  private interactionMode: InteractionMode = 'move';
  private placementCounter = 0;
  private disposed = false;

  // Gesture state
  private overlayElement: HTMLElement | null = null;
  private singleTouchActive = false;
  private multiTouchActive = false;
  private touchStartX = 0;
  private touchStartY = 0;
  private lastTouchX = 0;
  private lastTouchY = 0;
  private touchMoved = false;
  private pinchStartDist = 0;
  private pinchStartScale = 1;
  private pinchLastAngle = 0;
  private raycaster = new THREE.Raycaster();

  constructor(initialProduct: Product, callbacks: ARSessionCallbacks) {
    this.activeProduct = initialProduct;
    this.callbacks = callbacks;
  }

  private static formatErr(err: unknown): string {
    if (err instanceof DOMException) {
      return `${err.name}: ${err.message || 'DOMException'}`;
    }
    if (err instanceof Error) {
      return `${err.name}: ${err.message}`;
    }
    return String(err);
  }

  private static async settleBetweenSessions(ms = 120): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Sequentially probes 3 progressive WebXR configurations, ending each
   * successful test session cleanly before attempting the next.
   */
  public static async runProgressiveFeatureProbe(
    overlayRoot: HTMLElement | null
  ): Promise<WebXRFeatureProbeResults> {
    const results: WebXRFeatureProbeResults = {
      bareImmersiveAR: 'untested',
      hitTestRequired: 'untested',
      hitTestWithDomOverlay: 'untested',
    };

    const nav = navigator as Navigator & { xr?: XRSystem };
    if (!nav.xr) {
      const msg = 'navigator.xr is unavailable';
      results.bareImmersiveAR = 'failed';
      results.bareError = msg;
      results.hitTestRequired = 'failed';
      results.hitTestError = msg;
      results.hitTestWithDomOverlay = 'failed';
      results.domOverlayError = msg;
      return results;
    }

    // Test 1: immersive-ar with no additional features
    try {
      console.info('[ARSpace Probe 1/3] Testing immersive-ar with {}');
      const s1 = await nav.xr.requestSession('immersive-ar', {});
      results.bareImmersiveAR = 'passed';
      console.info('[ARSpace Probe 1/3] PASSED');
      await s1.end();
      await WebXRARSessionManager.settleBetweenSessions();
    } catch (err) {
      results.bareImmersiveAR = 'failed';
      results.bareError = WebXRARSessionManager.formatErr(err);
      console.error('[ARSpace Probe 1/3] FAILED:', err);
    }

    // Test 2: immersive-ar with requiredFeatures: ['hit-test']
    try {
      const opts2: XRSessionInit = { requiredFeatures: ['hit-test'] };
      console.info('[ARSpace Probe 2/3] Testing:', opts2);
      const s2 = await nav.xr.requestSession('immersive-ar', opts2);
      results.hitTestRequired = 'passed';
      console.info('[ARSpace Probe 2/3] PASSED');
      await s2.end();
      await WebXRARSessionManager.settleBetweenSessions();
    } catch (err) {
      results.hitTestRequired = 'failed';
      results.hitTestError = WebXRARSessionManager.formatErr(err);
      console.error('[ARSpace Probe 2/3] FAILED:', err);
    }

    // Test 3: immersive-ar with hit-test + dom-overlay
    try {
      const rootValid = Boolean(overlayRoot && overlayRoot.isConnected);
      const opts3: XRSessionInit = {
        requiredFeatures: ['hit-test'],
        optionalFeatures: ['dom-overlay'],
        ...(rootValid && overlayRoot ? { domOverlay: { root: overlayRoot } } : {}),
      };
      console.info('[ARSpace Probe 3/3] Testing:', {
        ...opts3,
        domOverlayConnected: rootValid,
      });
      const s3 = await nav.xr.requestSession('immersive-ar', opts3);
      results.hitTestWithDomOverlay = 'passed';
      console.info('[ARSpace Probe 3/3] PASSED');
      await s3.end();
    } catch (err) {
      results.hitTestWithDomOverlay = 'failed';
      results.domOverlayError = WebXRARSessionManager.formatErr(err);
      console.error('[ARSpace Probe 3/3] FAILED:', err);
    }

    return results;
  }

  public getDiagnosticsSnapshot(): {
    initStage: string;
    webglInfo: WebGLDiagnosticInfo | null;
    featureProbe: WebXRFeatureProbeResults;
  } {
    return {
      initStage: this.initStage,
      webglInfo: this.webglInfo,
      featureProbe: this.featureProbe,
    };
  }

  public async start(
    canvas: HTMLCanvasElement,
    overlayRoot: HTMLElement
  ): Promise<void> {
    if (this.disposed) return;

    const nav = navigator as Navigator & { xr?: XRSystem };
    if (!nav.xr) {
      this.initStage = 'check-navigator-xr';
      throw new Error('WebXR Device API (navigator.xr) is unavailable in this browser.');
    }

    this.overlayElement = overlayRoot;
    this.arSessionState = 'requesting-session';
    this.initStage = 'isSessionSupported';
    this.emitStatus();

    console.info('[ARSpace WebXR] Stage=isSessionSupported("immersive-ar")');
    const supported = await nav.xr.isSessionSupported('immersive-ar');
    console.info('[ARSpace WebXR] immersive-ar supported:', supported);
    if (!supported) {
      this.arSessionState = 'failed';
      this.emitStatus();
      throw new Error(
        'WebXR immersive-ar is not supported on this device/browser. Ensure Google Chrome and Google Play Services for AR (ARCore) are installed.'
      );
    }

    const domOverlayConnected = Boolean(overlayRoot && overlayRoot.isConnected);
    console.info('[ARSpace WebXR] domOverlay.root connected:', domOverlayConnected, overlayRoot);

    this.initStage = 'requestSession';
    this.emitStatus();

    const attemptConfigs: Array<{
      label: string;
      usesDomOverlay: boolean;
      options: XRSessionInit;
    }> = [
      {
        label: 'minimal-hit-test-with-optional-features',
        usesDomOverlay: domOverlayConnected,
        options: {
          requiredFeatures: ['hit-test'],
          optionalFeatures: ['dom-overlay', 'local-floor', 'anchors', 'light-estimation'],
          ...(domOverlayConnected ? { domOverlay: { root: overlayRoot } } : {}),
        } as XRSessionInit,
      },
      {
        label: 'strict-minimal-hit-test-dom-overlay',
        usesDomOverlay: domOverlayConnected,
        options: {
          requiredFeatures: ['hit-test'],
          optionalFeatures: ['dom-overlay'],
          ...(domOverlayConnected ? { domOverlay: { root: overlayRoot } } : {}),
        } as XRSessionInit,
      },
      {
        label: 'hit-test-only-no-dom-overlay',
        usesDomOverlay: false,
        options: {
          requiredFeatures: ['hit-test'],
        },
      },
    ];

    let session: XRSession | null = null;
    let lastAttemptErr: unknown = null;

    for (let idx = 0; idx < attemptConfigs.length; idx++) {
      const cfg = attemptConfigs[idx];
      console.info(
        `[ARSpace WebXR] Attempt ${idx + 1}/${attemptConfigs.length} (${cfg.label}) options:`,
        {
          requiredFeatures: cfg.options.requiredFeatures,
          optionalFeatures: cfg.options.optionalFeatures,
          hasDomOverlay: Boolean((cfg.options as { domOverlay?: unknown }).domOverlay),
          domOverlayRootConnected: domOverlayConnected,
        }
      );

      try {
        session = await nav.xr.requestSession('immersive-ar', cfg.options);
        this.domOverlayActive = cfg.usesDomOverlay;
        if (cfg.usesDomOverlay) {
          this.featureProbe.hitTestWithDomOverlay = 'passed';
        }
        this.featureProbe.hitTestRequired = 'passed';
        console.info(`[ARSpace WebXR] Session created via "${cfg.label}".`);
        break;
      } catch (err) {
        lastAttemptErr = err;
        const formatted = WebXRARSessionManager.formatErr(err);
        console.error(
          `[ARSpace WebXR] Attempt "${cfg.label}" failed [${formatted}]:`,
          err
        );

        if (cfg.usesDomOverlay) {
          this.featureProbe.hitTestWithDomOverlay = 'failed';
          this.featureProbe.domOverlayError = formatted;
        } else {
          this.featureProbe.hitTestRequired = 'failed';
          this.featureProbe.hitTestError = formatted;
        }

        // Stop retrying if permission/activation was rejected
        if (
          err instanceof DOMException &&
          (err.name === 'NotAllowedError' || err.name === 'SecurityError')
        ) {
          this.arSessionState = 'failed';
          this.emitStatus();
          throw err;
        }
      }
    }

    if (!session) {
      // Check bare immersive-ar without hit-test ONLY to pinpoint unsupported feature
      try {
        console.info('[ARSpace WebXR] Testing bare immersive-ar without hit-test for diagnosis…');
        const bare = await nav.xr.requestSession('immersive-ar', {});
        this.featureProbe.bareImmersiveAR = 'passed';
        await bare.end();
        console.warn(
          '[ARSpace WebXR] Bare immersive-ar PASSED while hit-test FAILED. Hit-test is unsupported on this device/browser.'
        );
      } catch (bareErr) {
        this.featureProbe.bareImmersiveAR = 'failed';
        this.featureProbe.bareError = WebXRARSessionManager.formatErr(bareErr);
        console.error('[ARSpace WebXR] Bare immersive-ar also FAILED:', bareErr);
      }

      this.arSessionState = 'failed';
      this.emitStatus();
      throw lastAttemptErr instanceof Error
        ? lastAttemptErr
        : new Error(WebXRARSessionManager.formatErr(lastAttemptErr));
    }

    this.xrSession = session;
    session.addEventListener('end', this.handleSessionEnded);

    // 2. Create explicit XR-compatible WebGL context & transparent WebGLRenderer
    this.initStage = 'webgl-context';
    this.emitStatus();

    let gl: WebGL2RenderingContext | WebGLRenderingContext | null =
      canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        xrCompatible: true,
      }) as WebGL2RenderingContext | null;
    let contextType = 'webgl2';

    if (!gl) {
      contextType = 'webgl';
      gl = canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        xrCompatible: true,
      }) as WebGLRenderingContext | null;
    }

    if (!gl) {
      throw new Error('Could not initialize a WebGL2/WebGL context for WebXR.');
    }

    this.initStage = 'makeXRCompatible';
    const glWithXR = gl as WebGLRenderingContext & {
      makeXRCompatible?: () => Promise<void>;
    };
    if (typeof glWithXR.makeXRCompatible === 'function') {
      await glWithXR.makeXRCompatible();
    }

    const glAttrs = gl.getContextAttributes();
    this.webglInfo = {
      contextType,
      xrCompatible: Boolean(glAttrs?.xrCompatible),
      contextLost: gl.isContextLost(),
      rendererXREnabled: true,
      sessionAttached: false,
      animationLoopActive: false,
    };
    console.info('[ARSpace WebXR] WebGL context ready:', this.webglInfo);

    const renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.xr.enabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    this.renderer = renderer;

    // 3. Setup Three.js Scene + realistic PBR lighting
    const scene = new THREE.Scene();
    this.scene = scene;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator = pmremGenerator;
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 0.9);
    scene.add(hemiLight);
    this.hemisphereLight = hemiLight;

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight.position.set(1.5, 4.0, 2.0);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.camera.near = 0.2;
    dirLight.shadow.camera.far = 12;
    dirLight.shadow.camera.left = -2.5;
    dirLight.shadow.camera.right = 2.5;
    dirLight.shadow.camera.top = 2.5;
    dirLight.shadow.camera.bottom = -2.5;
    scene.add(dirLight);
    this.directionalLight = dirLight;

    this.createReticle(scene);

    // 4. Acquire reference space BEFORE renderer.xr.setSession so setReferenceSpaceType matches
    this.initStage = 'reference-space';
    try {
      this.referenceSpace = await session.requestReferenceSpace('local-floor');
      this.referenceSpaceType = 'local-floor';
    } catch {
      this.referenceSpace = await session.requestReferenceSpace('local');
      this.referenceSpaceType = 'local';
    }
    renderer.xr.setReferenceSpaceType(this.referenceSpaceType);
    console.info('[ARSpace WebXR] Reference space acquired:', this.referenceSpaceType);

    // 5. Bind XR session to Three.js renderer
    this.initStage = 'renderer-setSession';
    console.info('[ARSpace WebXR] Binding XRSession to Three.js renderer…');
    await renderer.xr.setSession(session);
    if (this.webglInfo) {
      this.webglInfo = { ...this.webglInfo, sessionAttached: true };
    }

    // 6. Initialize Hit Test Source on viewer space
    this.initStage = 'hit-test-source';
    const viewerSpace = await session.requestReferenceSpace('viewer');
    if (typeof session.requestHitTestSource !== 'function') {
      throw new Error('WebXR Hit Test API is not supported on this browser.');
    }
    this.hitTestSource =
      (await session.requestHitTestSource({ space: viewerSpace })) ?? null;
    if (!this.hitTestSource) {
      throw new Error('Could not acquire a WebXR hit-test source.');
    }
    console.info('[ARSpace WebXR] Hit-test source acquired.');

    // 7. Optional anchors & light estimation checks
    this.anchorsSupported =
      typeof XRHitTestResult !== 'undefined' &&
      typeof (XRHitTestResult.prototype as unknown as Record<string, unknown>)
        .createAnchor === 'function';

    if (typeof session.requestLightProbe === 'function') {
      try {
        this.lightProbe = await session.requestLightProbe();
      } catch {
        this.lightProbe = null;
      }
    }

    // 8. Bind touch gestures on overlay root
    this.bindTouchGestures(overlayRoot);

    // 9. Lazy-load initial selected product GLB
    this.initStage = 'active';
    this.arSessionState = 'active';
    this.verticalScanStartedAt = performance.now();
    this.sawHorizontalDuringVerticalScan = false;

    // 10. Start WebXR animation loop
    renderer.setAnimationLoop(this.onXRFrame);
    if (this.webglInfo) {
      this.webglInfo = { ...this.webglInfo, animationLoopActive: true };
    }
    console.info('[ARSpace WebXR] XR animation loop started. WebGL state:', this.webglInfo);

    this.emitStatus();
    void this.setActiveProduct(this.activeProduct);
  }

  public async setActiveProduct(product: Product): Promise<void> {
    this.activeProduct = product;
    this.activeTemplate = null;
    this.loadingModel = true;
    this.glbLoadStatus = 'loading';
    this.hasValidHit = false;
    if (this.reticle) this.reticle.visible = false;

    if (product.placementType === 'vertical') {
      this.verticalScanStartedAt = performance.now();
      this.sawHorizontalDuringVerticalScan = false;
    }
    this.surfaceState = 'scanning';
    this.emitStatus();

    console.info('[ARSpace WebXR] Loading GLB model:', product.modelUrl);
    try {
      const template = await loadProductModelTemplate(product);
      if (this.disposed || this.activeProduct.id !== product.id) return;
      this.activeTemplate = template;
      this.loadingModel = false;
      this.glbLoadStatus = 'loaded';
      console.info('[ARSpace WebXR] GLB loaded & normalized:', product.id, template);
      this.emitStatus();
    } catch (err) {
      if (this.disposed) return;
      this.loadingModel = false;
      this.glbLoadStatus = 'failed';
      this.emitStatus();
      console.error('[ARSpace WebXR] GLB load failed:', err);
      const message =
        err instanceof Error
          ? err.message
          : `Could not load 3D model for ${product.name}.`;
      this.callbacks.onError(message);
    }
  }

  public setInteractionMode(mode: InteractionMode): void {
    this.interactionMode = mode;
  }

  public resetSelectedObject(): void {
    if (!this.selectedId) return;
    const record = this.placedObjects.get(this.selectedId);
    if (!record) return;

    if (record.anchor) {
      record.anchor.delete();
      record.anchor = null;
    }

    record.anchorGroup.position.copy(record.initialPosition);
    record.anchorGroup.quaternion.copy(record.initialQuaternion);
    record.userYaw = 0;
    record.userScale = 1;
    record.modelGroup.rotation.set(0, 0, 0);
    record.modelGroup.scale.setScalar(1);
    record.selectionRing.scale.setScalar(1);
    if (record.shadowPlane) {
      record.shadowPlane.scale.setScalar(1);
    }
    this.emitStatus();
  }

  public removeSelectedObject(): void {
    if (!this.selectedId) return;
    const record = this.placedObjects.get(this.selectedId);
    if (!record || !this.scene) return;

    if (record.anchor) {
      record.anchor.delete();
      record.anchor = null;
    }

    this.scene.remove(record.anchorGroup);
    record.selectionRing.geometry.dispose();
    (record.selectionRing.material as THREE.Material).dispose();
    if (record.shadowPlane) {
      record.shadowPlane.geometry.dispose();
      (record.shadowPlane.material as THREE.Material).dispose();
    }

    this.placedObjects.delete(record.id);
    const remainingIds = Array.from(this.placedObjects.keys());
    this.selectedId =
      remainingIds.length > 0 ? remainingIds[remainingIds.length - 1] : null;
    this.updateSelectionVisuals();
    this.emitStatus();
  }

  public async stop(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;

    this.unbindTouchGestures();

    if (this.renderer) {
      this.renderer.setAnimationLoop(null);
    }

    if (this.hitTestSource) {
      try {
        this.hitTestSource.cancel();
      } catch {
        // ignore already canceled source
      }
      this.hitTestSource = null;
    }

    if (this.xrSession) {
      this.xrSession.removeEventListener('end', this.handleSessionEnded);
      try {
        await this.xrSession.end();
      } catch {
        // ignore if already ended
      }
      this.xrSession = null;
    }

    this.cleanupSceneResources();
  }

  private handleSessionEnded = () => {
    if (!this.disposed) {
      this.disposed = true;
      this.arSessionState = 'ended';
      this.unbindTouchGestures();
      if (this.renderer) {
        this.renderer.setAnimationLoop(null);
      }
      this.cleanupSceneResources();
      this.callbacks.onSessionEnd();
    }
  };

  private cleanupSceneResources(): void {
    this.placedObjects.forEach((record) => {
      if (record.anchor) {
        try {
          record.anchor.delete();
        } catch {
          // ignore
        }
      }
      record.selectionRing.geometry.dispose();
      (record.selectionRing.material as THREE.Material).dispose();
      if (record.shadowPlane) {
        record.shadowPlane.geometry.dispose();
        (record.shadowPlane.material as THREE.Material).dispose();
      }
      if (this.scene) {
        this.scene.remove(record.anchorGroup);
      }
    });
    this.placedObjects.clear();
    this.selectedId = null;

    if (this.reticle) {
      this.reticle.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          child.geometry.dispose();
        }
      });
      this.reticleRingMat?.dispose();
      this.reticleDotMat?.dispose();
      this.reticle = null;
    }

    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    this.pmremGenerator?.dispose();
    this.pmremGenerator = null;

    clearProductModelCache();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    this.scene = null;
  }

  private createReticle(scene: THREE.Scene): void {
    const group = new THREE.Group();
    group.matrixAutoUpdate = true;
    group.visible = false;

    const ringGeo = new THREE.RingGeometry(0.11, 0.135, 48).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);

    const dotGeo = new THREE.CircleGeometry(0.024, 24).rotateX(-Math.PI / 2);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
    });
    const dotMesh = new THREE.Mesh(dotGeo, dotMat);
    dotMesh.position.y = 0.001;

    group.add(ringMesh, dotMesh);
    scene.add(group);

    this.reticle = group;
    this.reticleRingMat = ringMat;
    this.reticleDotMat = dotMat;
  }

  private onXRFrame = (_timestamp: number, frame?: XRFrame): void => {
    if (
      this.disposed ||
      !frame ||
      !this.renderer ||
      !this.scene ||
      !this.referenceSpace
    ) {
      return;
    }

    // Check tracking stability
    const viewerPose = frame.getViewerPose(this.referenceSpace);
    const isTrackingLost = !viewerPose || Boolean(viewerPose.emulatedPosition);
    if (isTrackingLost !== this.trackingLost) {
      this.trackingLost = isTrackingLost;
      this.emitStatus();
    }

    if (viewerPose && viewerPose.views.length > 0) {
      const view = viewerPose.views[0];
      this.xrCamera.matrixWorldInverse.fromArray(view.transform.inverse.matrix);
      this.xrCamera.matrixWorld.fromArray(view.transform.matrix);
      this.xrCamera.matrixWorld.decompose(
        this.xrCamera.position,
        this.xrCamera.quaternion,
        this.xrCamera.scale
      );
      this.xrCamera.projectionMatrix.fromArray(view.projectionMatrix);
      this.xrCamera.projectionMatrixInverse
        .copy(this.xrCamera.projectionMatrix)
        .invert();
    }

    // Update light estimation when supported
    if (
      this.lightProbe &&
      this.directionalLight &&
      this.hemisphereLight &&
      typeof frame.getLightEstimate === 'function'
    ) {
      try {
        const estimate = frame.getLightEstimate(this.lightProbe);
        if (estimate) {
          if (estimate.primaryLightDirection) {
            const d = estimate.primaryLightDirection;
            this.directionalLight.position.set(d.x * 4, Math.max(d.y * 4, 1.2), d.z * 4);
          }
          if (estimate.primaryLightIntensity) {
            const p = estimate.primaryLightIntensity;
            const lum = Math.max(0.4, Math.min(2.2, (p.x + p.y + p.z) / 3));
            this.directionalLight.intensity = lum;
            this.hemisphereLight.intensity = Math.max(0.55, lum * 0.7);
          }
        }
      } catch {
        // ignore transient light estimate error
      }
    }

    // Update anchored objects for spatial stability
    this.placedObjects.forEach((record) => {
      if (!record.anchor || !this.referenceSpace) return;
      const anchorPose = frame.getPose(record.anchor.anchorSpace, this.referenceSpace);
      if (anchorPose) {
        const m = new THREE.Matrix4().fromArray(anchorPose.transform.matrix);
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        m.decompose(pos, quat, scale);
        record.anchorGroup.position.copy(pos);
        if (record.product.placementType === 'horizontal') {
          // Keep furniture/electronics upright on horizontal anchor
          record.anchorGroup.quaternion.identity();
        }
      }
    });

    // Hit testing
    if (this.hitTestSource && this.reticle && !isTrackingLost) {
      const hitResults = frame.getHitTestResults(this.hitTestSource);
      this.processHitResults(hitResults);
    } else if (this.reticle) {
      this.reticle.visible = false;
      this.hasValidHit = false;
    }

    this.renderer.render(this.scene, this.xrCamera);
  };

  private processHitResults(hitResults: XRHitTestResult[]): void {
    if (!this.reticle || !this.referenceSpace) return;

    let chosenHit: XRHitTestResult | null = null;
    const hitMatrix = new THREE.Matrix4();
    const normal = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    const expectsVertical = this.activeProduct.placementType === 'vertical';

    for (const hit of hitResults) {
      const pose = hit.getPose(this.referenceSpace);
      if (!pose) continue;

      hitMatrix.fromArray(pose.transform.matrix);
      normal.setFromMatrixColumn(hitMatrix, 1).normalize();

      if (expectsVertical) {
        if (Math.abs(normal.y) < 0.38) {
          chosenHit = hit;
          hitMatrix.decompose(pos, quat, scale);
          break;
        } else if (normal.y > 0.78) {
          this.sawHorizontalDuringVerticalScan = true;
        }
      } else if (normal.y > 0.78) {
        chosenHit = hit;
        hitMatrix.decompose(pos, quat, scale);
        break;
      }
    }

    if (chosenHit) {
      this.lastHitResult = chosenHit;
      this.lastHitPosition.copy(pos);
      this.lastHitQuaternion.copy(quat);
      if (expectsVertical) {
        this.lastHitWallNormal.set(normal.x, 0, normal.z);
        if (this.lastHitWallNormal.lengthSq() < 0.01) {
          this.lastHitWallNormal.set(0, 0, 1);
        } else {
          this.lastHitWallNormal.normalize();
        }
      }

      this.reticle.position.copy(pos);
      this.reticle.quaternion.copy(quat);
      this.reticle.visible = true;
      this.hasValidHit = true;

      if (this.surfaceState !== 'detected') {
        this.surfaceState = 'detected';
        this.emitStatus();
      }
    } else {
      this.lastHitResult = null;
      this.reticle.visible = false;
      this.hasValidHit = false;

      if (
        expectsVertical &&
        this.sawHorizontalDuringVerticalScan &&
        performance.now() - this.verticalScanStartedAt > VERTICAL_WARNING_DELAY_MS
      ) {
        if (this.surfaceState !== 'vertical-unavailable') {
          this.surfaceState = 'vertical-unavailable';
          this.emitStatus();
        }
      } else if (this.surfaceState !== 'scanning') {
        this.surfaceState = 'scanning';
        this.emitStatus();
      }
    }
  }

  private async placeActiveProductAtCurrentHit(): Promise<void> {
    if (
      this.disposed ||
      !this.scene ||
      !this.hasValidHit ||
      !this.lastHitResult ||
      !this.activeTemplate
    ) {
      return;
    }

    const product = this.activeProduct;
    const template = this.activeTemplate;
    const hitResult = this.lastHitResult;
    const hitPos = this.lastHitPosition.clone();
    const wallNormal =
      product.placementType === 'vertical'
        ? this.lastHitWallNormal.clone()
        : null;

    // Create anchor before mutating scene if supported
    let anchor: XRAnchor | null = null;
    if (this.anchorsSupported && typeof hitResult.createAnchor === 'function') {
      try {
        anchor = (await hitResult.createAnchor()) ?? null;
      } catch {
        anchor = null;
      }
    }

    if (this.disposed || !this.scene) {
      anchor?.delete();
      return;
    }

    const id = `placed-${++this.placementCounter}`;
    const anchorGroup = new THREE.Group();
    anchorGroup.name = id;
    anchorGroup.position.copy(hitPos);

    if (wallNormal) {
      const zAxis = wallNormal.clone().normalize();
      const up = new THREE.Vector3(0, 1, 0);
      const xAxis = new THREE.Vector3().crossVectors(up, zAxis).normalize();
      const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
      const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
      anchorGroup.quaternion.setFromRotationMatrix(basis);
    } else {
      anchorGroup.quaternion.identity();
    }

    const modelGroup = instantiateProductClone(template);
    modelGroup.userData.placedId = id;
    modelGroup.traverse((child) => {
      child.userData.placedId = id;
    });

    // Selection indicator ring
    const ringRadius =
      Math.max(template.footprintWidth, template.footprintDepth) * 0.56;
    const ringGeo = new THREE.RingGeometry(
      Math.max(0.12, ringRadius - 0.02),
      ringRadius,
      48
    );
    if (!wallNormal) {
      ringGeo.rotateX(-Math.PI / 2);
    }
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    const selectionRing = new THREE.Mesh(ringGeo, ringMat);
    selectionRing.position.set(0, wallNormal ? 0 : 0.003, wallNormal ? 0.004 : 0);

    // Contact shadow receiver for horizontal products
    let shadowPlane: THREE.Mesh | null = null;
    if (!wallNormal) {
      const shadowSize =
        Math.max(template.footprintWidth, template.footprintDepth) * 1.45;
      const shadowGeo = new THREE.PlaneGeometry(shadowSize, shadowSize).rotateX(
        -Math.PI / 2
      );
      const shadowMat = new THREE.ShadowMaterial({ opacity: 0.28 });
      shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
      shadowPlane.position.y = 0.001;
      shadowPlane.receiveShadow = true;
      anchorGroup.add(shadowPlane);
    }

    anchorGroup.add(modelGroup, selectionRing);
    this.scene.add(anchorGroup);

    const record: PlacedObjectRecord = {
      id,
      product,
      anchorGroup,
      modelGroup,
      selectionRing,
      shadowPlane,
      anchor,
      initialPosition: anchorGroup.position.clone(),
      initialQuaternion: anchorGroup.quaternion.clone(),
      wallNormal,
      userYaw: 0,
      userScale: 1,
    };

    this.placedObjects.set(id, record);
    this.selectedId = id;
    this.updateSelectionVisuals();
    this.emitStatus();
  }

  private updateSelectionVisuals(): void {
    this.placedObjects.forEach((record) => {
      record.selectionRing.visible = record.id === this.selectedId;
    });
  }

  private bindTouchGestures(el: HTMLElement): void {
    el.addEventListener('touchstart', this.onTouchStart, { passive: false });
    el.addEventListener('touchmove', this.onTouchMove, { passive: false });
    el.addEventListener('touchend', this.onTouchEnd, { passive: false });
    el.addEventListener('touchcancel', this.onTouchEnd, { passive: false });
  }

  private unbindTouchGestures(): void {
    if (!this.overlayElement) return;
    this.overlayElement.removeEventListener('touchstart', this.onTouchStart);
    this.overlayElement.removeEventListener('touchmove', this.onTouchMove);
    this.overlayElement.removeEventListener('touchend', this.onTouchEnd);
    this.overlayElement.removeEventListener('touchcancel', this.onTouchEnd);
    this.overlayElement = null;
  }

  private isInteractiveHUDTarget(target: EventTarget | null): boolean {
    return (
      target instanceof Element &&
      Boolean(target.closest('[data-ar-interactive="true"]'))
    );
  }

  private getRaycastHitPlacedId(clientX: number, clientY: number): string | null {
    if (this.placedObjects.size === 0) return null;
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.xrCamera);

    const candidateRoots: THREE.Object3D[] = [];
    this.placedObjects.forEach((record) => candidateRoots.push(record.modelGroup));

    const hits = this.raycaster.intersectObjects(candidateRoots, true);
    if (hits.length === 0) return null;
    const placedId = hits[0].object.userData?.placedId;
    return typeof placedId === 'string' ? placedId : null;
  }

  private onTouchStart = (e: TouchEvent): void => {
    if (this.isInteractiveHUDTarget(e.target)) return;

    if (e.touches.length === 1) {
      const t = e.touches[0];
      this.singleTouchActive = true;
      this.multiTouchActive = false;
      this.touchMoved = false;
      this.touchStartX = t.clientX;
      this.touchStartY = t.clientY;
      this.lastTouchX = t.clientX;
      this.lastTouchY = t.clientY;
    } else if (e.touches.length === 2 && this.selectedId) {
      e.preventDefault();
      this.singleTouchActive = false;
      this.multiTouchActive = true;
      this.touchMoved = true;

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dx = t1.clientX - t0.clientX;
      const dy = t1.clientY - t0.clientY;
      this.pinchStartDist = Math.hypot(dx, dy) || 1;
      this.pinchLastAngle = Math.atan2(dy, dx);

      const record = this.placedObjects.get(this.selectedId);
      this.pinchStartScale = record ? record.userScale : 1;
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (this.isInteractiveHUDTarget(e.target)) return;

    if (e.touches.length === 2 && this.multiTouchActive && this.selectedId) {
      e.preventDefault();
      const record = this.placedObjects.get(this.selectedId);
      if (!record) return;

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dx = t1.clientX - t0.clientX;
      const dy = t1.clientY - t0.clientY;
      const dist = Math.hypot(dx, dy) || 1;
      const angle = Math.atan2(dy, dx);

      // Pinch-to-scale within realistic limits
      const nextScale = THREE.MathUtils.clamp(
        this.pinchStartScale * (dist / this.pinchStartDist),
        MIN_SCALE,
        MAX_SCALE
      );
      record.userScale = nextScale;
      record.modelGroup.scale.setScalar(nextScale);
      record.selectionRing.scale.setScalar(nextScale);
      if (record.shadowPlane) {
        record.shadowPlane.scale.setScalar(nextScale);
      }

      // 2-finger twist rotation
      let deltaAngle = angle - this.pinchLastAngle;
      if (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
      if (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
      this.pinchLastAngle = angle;

      record.userYaw -= deltaAngle * 1.1;
      if (record.wallNormal) {
        record.modelGroup.rotation.z = record.userYaw;
      } else {
        record.modelGroup.rotation.y = record.userYaw;
      }

      this.emitStatus();
      return;
    }

    if (e.touches.length === 1 && this.singleTouchActive) {
      const t = e.touches[0];
      const totalDist = Math.hypot(
        t.clientX - this.touchStartX,
        t.clientY - this.touchStartY
      );
      if (totalDist > 8) {
        this.touchMoved = true;
      }

      if (this.touchMoved && this.selectedId) {
        e.preventDefault();
        const record = this.placedObjects.get(this.selectedId);
        if (!record) return;

        const deltaX = t.clientX - this.lastTouchX;
        this.lastTouchX = t.clientX;
        this.lastTouchY = t.clientY;

        if (this.interactionMode === 'rotate') {
          record.userYaw += deltaX * 0.012;
          if (record.wallNormal) {
            record.modelGroup.rotation.z = record.userYaw;
          } else {
            record.modelGroup.rotation.y = record.userYaw;
          }
        } else {
          this.moveRecordAlongSurface(record, t.clientX, t.clientY);
        }
      }
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    if (this.isInteractiveHUDTarget(e.target)) return;

    if (e.touches.length === 0) {
      if (this.singleTouchActive && !this.touchMoved && !this.multiTouchActive) {
        const tappedId = this.getRaycastHitPlacedId(
          this.touchStartX,
          this.touchStartY
        );
        if (tappedId) {
          this.selectedId = tappedId;
          this.updateSelectionVisuals();
          this.emitStatus();
        } else if (this.hasValidHit && !this.loadingModel) {
          void this.placeActiveProductAtCurrentHit();
        }
      }
      this.singleTouchActive = false;
      this.multiTouchActive = false;
      this.touchMoved = false;
    }
  };

  private moveRecordAlongSurface(
    record: PlacedObjectRecord,
    clientX: number,
    clientY: number
  ): void {
    // Detach stale anchor when user explicitly drags object to a new location
    if (record.anchor) {
      record.anchor.delete();
      record.anchor = null;
    }

    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.xrCamera);

    const surfacePlane = record.wallNormal
      ? new THREE.Plane().setFromNormalAndCoplanarPoint(
          record.wallNormal,
          record.anchorGroup.position
        )
      : new THREE.Plane(
          new THREE.Vector3(0, 1, 0),
          -record.anchorGroup.position.y
        );

    const intersection = new THREE.Vector3();
    if (this.raycaster.ray.intersectPlane(surfacePlane, intersection)) {
      const distFromCam = intersection.distanceTo(this.xrCamera.position);
      if (distFromCam <= MAX_DRAG_DISTANCE_METERS) {
        record.anchorGroup.position.copy(intersection);
      }
    }
  }

  private getSurfaceMessage(): string {
    if (this.loadingModel) {
      return `Loading ${this.activeProduct.name} 3D model…`;
    }
    if (this.trackingLost) {
      return 'Spatial tracking interrupted — move your phone slowly toward a lit area.';
    }
    if (this.surfaceState === 'vertical-unavailable') {
      return 'Vertical wall detection unavailable or no wall plane found. Aim at a textured well-lit wall or choose a floor/table item.';
    }
    if (this.surfaceState === 'detected') {
      return `Surface detected — tap to place ${this.activeProduct.name}`;
    }

    if (this.activeProduct.surfaceTarget === 'wall') {
      return 'Slowly scan a well-lit vertical wall…';
    }
    if (this.activeProduct.surfaceTarget === 'table') {
      return 'Point camera at a desk or tabletop surface…';
    }
    return 'Slowly scan the floor to detect a surface…';
  }

  private emitStatus(): void {
    const selected = this.selectedId
      ? this.placedObjects.get(this.selectedId)
      : null;

    let totalPlacedPrice = 0;
    this.placedObjects.forEach((record) => {
      totalPlacedPrice += record.product.price;
    });

    this.callbacks.onStatusChange({
      surfaceState: this.surfaceState,
      surfaceMessage: this.getSurfaceMessage(),
      trackingLost: this.trackingLost,
      placedCount: this.placedObjects.size,
      selectedId: this.selectedId,
      selectedProductName: selected ? selected.product.name : null,
      selectedProductPrice: selected ? selected.product.price : null,
      totalPlacedPrice,
      selectedScale: selected ? selected.userScale : 1,
      anchorsSupported: this.anchorsSupported,
      referenceSpaceType: this.referenceSpaceType,
      lightEstimationActive: Boolean(this.lightProbe),
      loadingModel: this.loadingModel,
      glbLoadStatus: this.glbLoadStatus,
      arSessionState: this.arSessionState,
      initStage: this.initStage,
      webglInfo: this.webglInfo,
      featureProbe: { ...this.featureProbe },
      domOverlayActive: this.domOverlayActive,
    });
  }
}
