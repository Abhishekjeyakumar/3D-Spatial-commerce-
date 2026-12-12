let loaderPromise: Promise<void> | null = null;

export function ensureModelViewerLoaded(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (customElements.get('model-viewer')) {
    return Promise.resolve();
  }
  if (!loaderPromise) {
    loaderPromise = import('@google/model-viewer').then(() => undefined);
  }
  return loaderPromise;
}
