import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Product } from '@/types/product';
import {
  clearProductModelCache,
  instantiateProductClone,
  loadProductModelTemplate,
  NormalizedModelTemplate,
} from '@/lib/webxr/model-cache';
import {
  ARSessionCallbacks,
  ARSessionStatusSnapshot,
  GLBLoadStatus,
  InteractionMode,
} from '@/lib/webxr/ar-session-manager';

interface CameraPlacedRecord {
  id: string;
  product: Product;
  rootGroup: THREE.Group;
  modelGroup: THREE.Group;
  selectionRing: THREE.Mesh;
  shadowPlane: THREE.Mesh | null;
  initialPosition: THREE.Vector3;
  userYaw: number;
  userScale: number;
}

const MIN_SCALE = 0.4;
const MAX_SCALE = 2.2;

export class CameraFallbackManager {
  private readonly callbacks: ARSessionCallbacks;
  private activeProduct: Product;
  private loadingModel = false;
  private glbLoadStatus: GLBLoadStatus = 'idle';

  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private placedObjects = new Map<string, CameraPlacedRecord>();
  private selectedId: string | null = null;
  private interactionMode: InteractionMode = 'move';
  private placementCounter = 0;
  private rafId: number | null = null;
  private disposed = false;

  // Touch gesture state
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

  public async start(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    overlayRoot: HTMLElement
  ): Promise<void> {
    if (this.disposed) return;

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      throw new Error(
        'Camera API (navigator.mediaDevices.getUserMedia) is unavailable in this browser.'
      );
    }

    this.videoElement = video;
    this.overlayElement = overlayRoot;

    // 1. Open rear camera stream
    console.info('[ARSpace Camera] Requesting rear camera stream…');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    if (this.disposed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.stream = stream;
    video.srcObject = stream;
    video.setAttribute('playsinline', 'true');
    video.muted = true;
    await video.play();
    console.info('[ARSpace Camera] Live rear camera stream started.');

    // 2. Initialize transparent Three.js renderer on top of video
    const width = window.innerWidth || 390;
    const height = window.innerHeight || 844;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    this.renderer = renderer;

    const scene = new THREE.Scene();
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(52, width / height, 0.05, 30);
    camera.position.set(0, 1.05, 2.3);
    camera.lookAt(0, 0.35, 0);
    this.camera = camera;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.pmremGenerator = pmremGenerator;
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8d8d8d, 0.95);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.35);
    dirLight.position.set(1.5, 4.0, 2.5);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    scene.add(dirLight);

    window.addEventListener('resize', this.handleResize);
    this.bindTouchGestures(overlayRoot);

    this.emitStatus();
    await this.placeProductInView(this.activeProduct);

    const renderLoop = () => {
      if (this.disposed || !this.renderer || !this.scene || !this.camera) return;
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(renderLoop);
    };
    this.rafId = requestAnimationFrame(renderLoop);
  }

  public async setActiveProduct(product: Product): Promise<void> {
    this.activeProduct = product;
    await this.placeProductInView(product);
  }

  private async placeProductInView(product: Product): Promise<void> {
    if (this.disposed || !this.scene || !this.camera) return;

    this.loadingModel = true;
    this.glbLoadStatus = 'loading';
    this.emitStatus();

    try {
      const template: NormalizedModelTemplate =
        await loadProductModelTemplate(product);
      if (this.disposed || !this.scene) return;

      this.loadingModel = false;
      this.glbLoadStatus = 'loaded';

      const id = `cam-${++this.placementCounter}`;
      const rootGroup = new THREE.Group();
      rootGroup.name = id;

      // Position object comfortably in view based on product size & placement type
      const maxDim = Math.max(
        template.footprintWidth,
        template.height,
        template.footprintDepth
      );
      const offsetX =
        this.placedObjects.size === 0
          ? 0
          : ((this.placedObjects.size % 3) - 1) * 0.55;

      if (product.placementType === 'vertical') {
        const distZ = Math.max(0.2, 1.35 - maxDim * 0.45);
        rootGroup.position.set(offsetX, 0.45, distZ);
      } else {
        const distZ = Math.max(-0.6, 1.45 - maxDim * 0.65);
        rootGroup.position.set(offsetX, 0, distZ);
      }

      const modelGroup = instantiateProductClone(template);
      modelGroup.userData.placedId = id;
      modelGroup.traverse((child) => {
        child.userData.placedId = id;
      });

      const ringRadius =
        Math.max(template.footprintWidth, template.footprintDepth) * 0.56;
      const ringGeo = new THREE.RingGeometry(
        Math.max(0.1, ringRadius - 0.018),
        ringRadius,
        48
      );
      if (product.placementType !== 'vertical') {
        ringGeo.rotateX(-Math.PI / 2);
      }
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      const selectionRing = new THREE.Mesh(ringGeo, ringMat);
      selectionRing.position.set(
        0,
        product.placementType === 'vertical' ? 0 : 0.003,
        product.placementType === 'vertical' ? 0.004 : 0
      );

      let shadowPlane: THREE.Mesh | null = null;
      if (product.placementType !== 'vertical') {
        const shadowSize =
          Math.max(template.footprintWidth, template.footprintDepth) * 1.4;
        const shadowGeo = new THREE.PlaneGeometry(
          shadowSize,
          shadowSize
        ).rotateX(-Math.PI / 2);
        const shadowMat = new THREE.ShadowMaterial({ opacity: 0.25 });
        shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
        shadowPlane.position.y = 0.001;
        shadowPlane.receiveShadow = true;
        rootGroup.add(shadowPlane);
      }

      rootGroup.add(modelGroup, selectionRing);
      this.scene.add(rootGroup);

      this.placedObjects.set(id, {
        id,
        product,
        rootGroup,
        modelGroup,
        selectionRing,
        shadowPlane,
        initialPosition: rootGroup.position.clone(),
        userYaw: 0,
        userScale: 1,
      });
      this.selectedId = id;
      this.updateSelectionVisuals();
      this.emitStatus();
    } catch (err) {
      if (this.disposed) return;
      this.loadingModel = false;
      this.glbLoadStatus = 'failed';
      this.emitStatus();
      const message =
        err instanceof Error
          ? err.message
          : `Failed to load 3D model for ${product.name}.`;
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

    record.rootGroup.position.copy(record.initialPosition);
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
    if (!this.selectedId || !this.scene) return;
    const record = this.placedObjects.get(this.selectedId);
    if (!record) return;

    this.scene.remove(record.rootGroup);
    record.selectionRing.geometry.dispose();
    (record.selectionRing.material as THREE.Material).dispose();
    if (record.shadowPlane) {
      record.shadowPlane.geometry.dispose();
      (record.shadowPlane.material as THREE.Material).dispose();
    }

    this.placedObjects.delete(record.id);
    const remaining = Array.from(this.placedObjects.keys());
    this.selectedId =
      remaining.length > 0 ? remaining[remaining.length - 1] : null;
    this.updateSelectionVisuals();
    this.emitStatus();
  }

  public stop(): void {
    if (this.disposed) return;
    this.disposed = true;

    window.removeEventListener('resize', this.handleResize);
    this.unbindTouchGestures();

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
      this.videoElement = null;
    }

    this.placedObjects.forEach((record) => {
      record.selectionRing.geometry.dispose();
      (record.selectionRing.material as THREE.Material).dispose();
      if (record.shadowPlane) {
        record.shadowPlane.geometry.dispose();
        (record.shadowPlane.material as THREE.Material).dispose();
      }
      this.scene?.remove(record.rootGroup);
    });
    this.placedObjects.clear();
    this.selectedId = null;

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
    this.camera = null;
  }

  private handleResize = () => {
    if (!this.renderer || !this.camera) return;
    const width = window.innerWidth || 390;
    const height = window.innerHeight || 844;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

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
    if (!this.camera || this.placedObjects.size === 0) return null;
    const ndc = new THREE.Vector2(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const roots: THREE.Object3D[] = [];
    this.placedObjects.forEach((r) => roots.push(r.modelGroup));
    const hits = this.raycaster.intersectObjects(roots, true);
    if (hits.length === 0) return null;
    const id = hits[0].object.userData?.placedId;
    return typeof id === 'string' ? id : null;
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

      let deltaAngle = angle - this.pinchLastAngle;
      if (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
      if (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
      this.pinchLastAngle = angle;

      record.userYaw -= deltaAngle * 1.1;
      record.modelGroup.rotation.y = record.userYaw;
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

        const dx = t.clientX - this.lastTouchX;
        const dy = t.clientY - this.lastTouchY;
        this.lastTouchX = t.clientX;
        this.lastTouchY = t.clientY;

        if (this.interactionMode === 'rotate') {
          record.userYaw += dx * 0.012;
          record.modelGroup.rotation.y = record.userYaw;
        } else {
          // Move smoothly in view space
          record.rootGroup.position.x = THREE.MathUtils.clamp(
            record.rootGroup.position.x + dx * 0.0045,
            -2.2,
            2.2
          );
          if (record.product.placementType === 'vertical') {
            record.rootGroup.position.y = THREE.MathUtils.clamp(
              record.rootGroup.position.y - dy * 0.0045,
              -0.6,
              1.6
            );
          } else {
            record.rootGroup.position.z = THREE.MathUtils.clamp(
              record.rootGroup.position.z + dy * 0.0055,
              -2.5,
              1.7
            );
          }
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
        }
      }
      this.singleTouchActive = false;
      this.multiTouchActive = false;
      this.touchMoved = false;
    }
  };

  private emitStatus(): void {
    const selected = this.selectedId
      ? this.placedObjects.get(this.selectedId)
      : null;

    let totalPlacedPrice = 0;
    this.placedObjects.forEach((record) => {
      totalPlacedPrice += record.product.price;
    });

    const snapshot: ARSessionStatusSnapshot = {
      surfaceState: 'detected',
      surfaceMessage: this.loadingModel
        ? `Loading ${this.activeProduct.name} 3D model…`
        : 'Live Camera View (ARCore WebXR unavailable on device) — Drag to position, pinch to scale',
      trackingLost: false,
      placedCount: this.placedObjects.size,
      selectedId: this.selectedId,
      selectedProductName: selected ? selected.product.name : null,
      selectedProductPrice: selected ? selected.product.price : null,
      totalPlacedPrice,
      selectedScale: selected ? selected.userScale : 1,
      anchorsSupported: false,
      referenceSpaceType: 'local',
      lightEstimationActive: false,
      loadingModel: this.loadingModel,
      glbLoadStatus: this.glbLoadStatus,
      arSessionState: 'active',
      initStage: 'camera-fallback-active',
      webglInfo: null,
      featureProbe: {
        bareImmersiveAR: 'failed',
        hitTestRequired: 'failed',
        hitTestWithDomOverlay: 'failed',
      },
      domOverlayActive: true,
    };

    this.callbacks.onStatusChange(snapshot);
  }
}
