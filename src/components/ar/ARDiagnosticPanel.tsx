'use client';

import React from 'react';
import { Bug, FlaskConical, Loader2 } from 'lucide-react';
import { ARCapabilityReport } from '@/lib/ar-capabilities';
import {
  GLBLoadStatus,
  WebGLDiagnosticInfo,
  WebXRFeatureProbeResults,
  WebXRSessionState,
} from '@/lib/webxr/ar-session-manager';

interface ARDiagnosticPanelProps {
  capabilities: ARCapabilityReport | null;
  glbStatus: GLBLoadStatus;
  sessionState: WebXRSessionState;
  initStage?: string;
  webglInfo?: WebGLDiagnosticInfo | null;
  featureProbe?: WebXRFeatureProbeResults | null;
  probingFeatures?: boolean;
  onRunFeatureProbe?: () => void;
  lastError: string | null;
  compact?: boolean;
}

export function ARDiagnosticPanel({
  capabilities,
  glbStatus,
  sessionState,
  initStage = 'idle',
  webglInfo = null,
  featureProbe = null,
  probingFeatures = false,
  onRunFeatureProbe,
  lastError,
  compact = false,
}: ARDiagnosticPanelProps) {
  const rows: Array<{ label: string; value: string; tone?: 'ok' | 'warn' | 'err' }> = [
    {
      label: 'Browser',
      value: capabilities?.browserName ?? 'Detecting…',
    },
    {
      label: 'Secure Context',
      value: capabilities
        ? capabilities.isSecureContext
          ? 'Yes (HTTPS / localhost)'
          : 'No (Insecure HTTP)'
        : 'Checking…',
      tone: capabilities?.isSecureContext ? 'ok' : 'err',
    },
    {
      label: 'navigator.xr',
      value: capabilities
        ? capabilities.hasNavigatorXR
          ? 'Available'
          : 'Missing'
        : 'Checking…',
      tone: capabilities?.hasNavigatorXR ? 'ok' : 'err',
    },
    {
      label: 'immersive-ar (API)',
      value: capabilities
        ? capabilities.supportsWebXR
          ? 'Supported'
          : 'Unsupported'
        : 'Checking…',
      tone: capabilities?.supportsWebXR ? 'ok' : 'warn',
    },
    {
      label: 'hit-test (API)',
      value: capabilities
        ? capabilities.supportsHitTest
          ? 'Prototype Present'
          : 'Unsupported'
        : 'Checking…',
      tone: capabilities?.supportsHitTest ? 'ok' : 'warn',
    },
    {
      label: 'Selected AR Mode',
      value: capabilities?.preferredBackend ?? 'detecting',
      tone: capabilities?.isSupported ? 'ok' : 'warn',
    },
    {
      label: 'GLB Status',
      value: glbStatus,
      tone: glbStatus === 'loaded' ? 'ok' : glbStatus === 'failed' ? 'err' : undefined,
    },
    {
      label: 'AR Session / Stage',
      value: `${sessionState} (${initStage})`,
      tone:
        sessionState === 'active'
          ? 'ok'
          : sessionState === 'failed'
            ? 'err'
            : undefined,
    },
  ];

  const toneClass = (tone?: 'ok' | 'warn' | 'err') => {
    if (tone === 'ok') return compact ? 'text-emerald-300' : 'text-emerald-700';
    if (tone === 'warn') return compact ? 'text-amber-300' : 'text-amber-700';
    if (tone === 'err') return compact ? 'text-rose-300' : 'text-rose-700';
    return compact ? 'text-stone-200' : 'text-stone-800';
  };

  const probeTone = (status: 'untested' | 'passed' | 'failed') =>
    status === 'passed' ? 'ok' : status === 'failed' ? 'err' : undefined;

  return (
    <div
      data-ar-interactive="true"
      className={
        compact
          ? 'rounded-2xl border border-white/15 bg-stone-950/90 p-3 text-[11px] text-white shadow-xl backdrop-blur-md'
          : 'mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700'
      }
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold">
          <Bug className="h-3.5 w-3.5 shrink-0" />
          <span>AR Diagnostics</span>
        </div>

        {onRunFeatureProbe && capabilities?.hasNavigatorXR && !compact && (
          <button
            type="button"
            disabled={probingFeatures}
            onClick={onRunFeatureProbe}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-800 transition hover:bg-stone-100 disabled:opacity-50"
          >
            {probingFeatures ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <FlaskConical className="h-3 w-3" />
            )}
            Test WebXR Features
          </button>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt
              className={
                compact ? 'text-[10px] text-stone-400' : 'text-[11px] text-stone-500'
              }
            >
              {row.label}
            </dt>
            <dd className={`truncate font-mono font-medium ${toneClass(row.tone)}`}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      {webglInfo && (
        <div
          className={`mt-2 border-t pt-2 font-mono text-[10px] ${
            compact ? 'border-white/10 text-stone-300' : 'border-stone-200 text-stone-600'
          }`}
        >
          WebGL: {webglInfo.contextType} • xrCompatible={String(webglInfo.xrCompatible)} •
          xr.enabled={String(webglInfo.rendererXREnabled)} • attached=
          {String(webglInfo.sessionAttached)} • loop={String(webglInfo.animationLoopActive)}
        </div>
      )}

      {featureProbe &&
        (featureProbe.bareImmersiveAR !== 'untested' ||
          featureProbe.hitTestRequired !== 'untested' ||
          featureProbe.hitTestWithDomOverlay !== 'untested') && (
          <div
            className={`mt-2 space-y-1 border-t pt-2 text-[11px] ${
              compact ? 'border-white/10' : 'border-stone-200'
            }`}
          >
            <p className={compact ? 'text-stone-400' : 'text-stone-500'}>
              Progressive Session Feature Tests:
            </p>
            <div className="font-mono">
              <span className={toneClass(probeTone(featureProbe.bareImmersiveAR))}>
                1. immersive-ar ({}): {featureProbe.bareImmersiveAR}
              </span>
              {featureProbe.bareError && (
                <span className="block text-[10px] text-rose-600">
                  {featureProbe.bareError}
                </span>
              )}
            </div>
            <div className="font-mono">
              <span className={toneClass(probeTone(featureProbe.hitTestRequired))}>
                2. + hit-test: {featureProbe.hitTestRequired}
              </span>
              {featureProbe.hitTestError && (
                <span className="block text-[10px] text-rose-600">
                  {featureProbe.hitTestError}
                </span>
              )}
            </div>
            <div className="font-mono">
              <span className={toneClass(probeTone(featureProbe.hitTestWithDomOverlay))}>
                3. + hit-test + dom-overlay: {featureProbe.hitTestWithDomOverlay}
              </span>
              {featureProbe.domOverlayError && (
                <span className="block text-[10px] text-rose-600">
                  {featureProbe.domOverlayError}
                </span>
              )}
            </div>
          </div>
        )}

      <div
        className={`mt-2.5 border-t pt-2 ${
          compact ? 'border-white/10' : 'border-stone-200'
        }`}
      >
        <span
          className={
            compact ? 'text-[10px] text-stone-400' : 'text-[11px] text-stone-500'
          }
        >
          Last Error:{' '}
        </span>
        <span
          className={`break-words font-mono ${
            lastError
              ? compact
                ? 'text-rose-300'
                : 'text-rose-700'
              : compact
                ? 'text-stone-300'
                : 'text-stone-600'
          }`}
        >
          {lastError ?? 'None'}
        </span>
      </div>
    </div>
  );
}
