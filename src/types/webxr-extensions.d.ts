interface XRLightProbe {
  readonly probeSpace: XRSpace;
}

interface XRLightEstimate {
  readonly primaryLightDirection?: DOMPointReadOnly;
  readonly primaryLightIntensity?: DOMPointReadOnly;
}

interface XRSession {
  requestLightProbe?: (options?: { reflectionFormat?: 'srgba8' | 'rgba16f' }) => Promise<XRLightProbe>;
}

interface XRFrame {
  getLightEstimate?: (lightProbe: XRLightProbe) => XRLightEstimate | null;
}
