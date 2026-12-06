// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

export type EquilibriumPhaseId = 'setup' | 'reconcile' | 'closing';

interface SampleCardNode {
  id: string;
  code: string;
  shortLabel: string;
  fullName: string;
  playerLabel: 'P1' | 'P2';
  syntheticDigits?: string;
  annualFee: number;
  rescued: Record<EquilibriumPhaseId, number>;
  nextDeadline: Record<EquilibriumPhaseId, string>;
}

interface EquilibriumPhase {
  id: EquilibriumPhaseId;
  label: string;
  shortLabel: string;
  activeTool: string;
  statusWord: string;
  extensionFactor: number;
}

const PHASES: readonly EquilibriumPhase[] = [
  {
    id: 'setup',
    label: 'Wallet Setup',
    shortLabel: 'Setup',
    activeTool: 'ingest_benefit_status',
    statusWord: 'COMPRESSED',
    extensionFactor: 0,
  },
  {
    id: 'reconcile',
    label: 'Reconcile Statement',
    shortLabel: 'Reconcile',
    activeTool: 'reconcile_statement_lines',
    statusWord: 'EXTENDING',
    extensionFactor: 0.56,
  },
  {
    id: 'closing',
    label: 'Closing Dec 31',
    shortLabel: 'Dec 31',
    activeTool: 'export_expiring_ics',
    statusWord: 'BALANCED',
    extensionFactor: 1,
  },
];

// Clearly labeled synthetic sample wallet matching real 2026 catalog annual fees.
// Digits 10001 and 20002 are purely synthetic placeholders.
const SAMPLE_NODES: readonly SampleCardNode[] = [
  {
    id: 'plat-10001',
    code: 'N05',
    shortLabel: 'PLAT 10001',
    fullName: 'Amex Plat ·····10001',
    playerLabel: 'P1',
    syntheticDigits: '10001',
    annualFee: 895,
    rescued: { setup: 300, reconcile: 720, closing: 1045 },
    nextDeadline: {
      setup: 'Saks H2 $50 · Safe by Dec 24',
      reconcile: 'Resy Q4 $100 · Safe by Dec 27',
      closing: 'All Q4 & H2 credits rescued',
    },
  },
  {
    id: 'plat-20002',
    code: 'N04',
    shortLabel: 'PLAT 20002',
    fullName: 'Amex Plat ·····20002',
    playerLabel: 'P2',
    syntheticDigits: '20002',
    annualFee: 895,
    rescued: { setup: 185, reconcile: 615, closing: 940 },
    nextDeadline: {
      setup: 'Hotel FHR H2 $300 · Safe by Dec 24',
      reconcile: 'Airline Fee $200 · Safe by Dec 24',
      closing: 'All Q4 & H2 credits rescued',
    },
  },
  {
    id: 'sapphire-reserve',
    code: 'N03',
    shortLabel: 'SAPPHIRE RES',
    fullName: 'Sapphire Reserve',
    playerLabel: 'P1',
    annualFee: 795,
    rescued: { setup: 200, reconcile: 550, closing: 850 },
    nextDeadline: {
      setup: 'Annual Travel $100 left · Open',
      reconcile: 'Dining & Edit H2 $250 · Safe by Dec 24',
      closing: 'Annual & H2 credits rescued',
    },
  },
  {
    id: 'hilton-aspire',
    code: 'N02',
    shortLabel: 'ASPIRE',
    fullName: 'Hilton Honors Aspire',
    playerLabel: 'P1',
    annualFee: 550,
    rescued: { setup: 0, reconcile: 330, closing: 650 },
    nextDeadline: {
      setup: 'Hilton Resort H2 $200 · Safe by Dec 24',
      reconcile: 'Flight Credit Q4 $50 · Safe by Dec 24',
      closing: 'Resort, flight & CLEAR rescued',
    },
  },
  {
    id: 'venture-x',
    code: 'N01',
    shortLabel: 'VENTURE X',
    fullName: 'Capital One Venture X',
    playerLabel: 'P2',
    annualFee: 395,
    rescued: { setup: 0, reconcile: 300, closing: 400 },
    nextDeadline: {
      setup: 'Travel Portal $300 · Card anniversary',
      reconcile: '10k Anniversary Miles · Scheduled',
      closing: 'Portal credit & miles captured',
    },
  },
];

interface Point {
  x: number;
  y: number;
}

interface StrutGeometry {
  node: SampleCardNode;
  a: Point; // Left/lower bearing pin
  b: Point; // Right/upper bearing pin
  leaderAnchorY: number;
  coverage: number;
}

function lerp(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

function formatUsdSigned(amount: number): string {
  const abs = Math.abs(amount).toLocaleString('en-US');
  if (amount > 0) return `+$${abs}`;
  if (amount < 0) return `-$${abs}`;
  return '$0';
}

/**
 * Deterministic constraint-graph layout for the 5-strut tensegrity column.
 * As rescued credits counteract annual-fee compression (`extension` 0 -> 1),
 * the column elongates smoothly along the dashed vertical equilibrium axis
 * and struts rotate into taut suspension.
 */
function computeColumnGeometry(
  phaseId: EquilibriumPhaseId,
  extension: number,
): {
  struts: StrutGeometry[];
  axisTopY: number;
  axisBottomY: number;
} {
  const topAnchorY = lerp(84, 52, extension);
  const bottomAnchorY = lerp(380, 404, extension);
  const stepY = (bottomAnchorY - topAnchorY) / 4;

  // Alternating counter-pitched carbon struts (/ \ / \ /) suspended in pure tension.
  const specs = [
    // N05 (top): wide upper cantilever pitching up-right (/)
    { ax: 196, bx: 330, tiltCompressed: 28, tiltTaut: 42, shiftX: 3, dir: 1 },
    // N04: counter-pitched diagonal pitching down-right (\)
    { ax: 192, bx: 314, tiltCompressed: 32, tiltTaut: 46, shiftX: -3, dir: -1 },
    // N03: mid-column cross-stabilizer pitching up-right (/)
    { ax: 204, bx: 332, tiltCompressed: 26, tiltTaut: 40, shiftX: 4, dir: 1 },
    // N02: lower-mid counter-pitched diagonal pitching down-right (\)
    { ax: 194, bx: 316, tiltCompressed: 30, tiltTaut: 44, shiftX: -4, dir: -1 },
    // N01 (base): grounded wide diagonal base strut pitching up-right (/)
    { ax: 200, bx: 328, tiltCompressed: 24, tiltTaut: 36, shiftX: 2, dir: 1 },
  ] as const;

  const struts: StrutGeometry[] = SAMPLE_NODES.map((node, index) => {
    const spec = specs[index];
    const rescued = node.rescued[phaseId];
    const coverage = Math.min(1.3, rescued / node.annualFee);
    const localLift = Math.min(1, coverage) * 5;
    const centerY = topAnchorY + index * stepY - localLift * 0.3;
    const halfRise = lerp(spec.tiltCompressed, spec.tiltTaut, extension) * 0.5;
    const xDrift = lerp(0, spec.shiftX, extension);

    const a: Point = {
      x: spec.ax + xDrift,
      y: centerY + halfRise * spec.dir,
    };
    const b: Point = {
      x: spec.bx + xDrift,
      y: centerY - halfRise * spec.dir,
    };

    return {
      node,
      a,
      b,
      leaderAnchorY: topAnchorY + index * stepY,
      coverage,
    };
  });

  return {
    struts,
    axisTopY: Math.max(16, topAnchorY - 30),
    axisBottomY: Math.min(434, bottomAnchorY + 24),
  };
}

export default function TensegrityHeroColumn() {
  const [phaseId, setPhaseId] = useState<EquilibriumPhaseId>('closing');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [animatedExtension, setAnimatedExtension] = useState<number>(1);
  const extensionRef = useRef<number>(1);
  const rafRef = useRef<number | null>(null);

  const activePhase = PHASES.find((phase) => phase.id === phaseId) ?? PHASES[2];

  useEffect(() => {
    return () => {
      if (rafRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleSelectPhase = (nextPhaseId: EquilibriumPhaseId) => {
    setPhaseId(nextPhaseId);
    const nextPhase = PHASES.find((phase) => phase.id === nextPhaseId) ?? PHASES[2];
    const target = nextPhase.extensionFactor;
    const startValue = extensionRef.current;

    if (rafRef.current !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (Math.abs(target - startValue) < 0.001) {
      return;
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (
      prefersReducedMotion ||
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function'
    ) {
      extensionRef.current = target;
      setAnimatedExtension(target);
      return;
    }

    const durationMs = 260;
    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) {
        startTime = now;
      }
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Exponential ease-out for crisp mechanical settlement
      const eased = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const next = lerp(startValue, target, eased);
      extensionRef.current = next;
      setAnimatedExtension(next);
      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
  };

  const { struts, axisTopY, axisBottomY } = useMemo(
    () => computeColumnGeometry(phaseId, animatedExtension),
    [phaseId, animatedExtension],
  );

  const walletTotals = useMemo(() => {
    const totalFees = SAMPLE_NODES.reduce((sum, node) => sum + node.annualFee, 0);
    const totalRescued = SAMPLE_NODES.reduce((sum, node) => sum + node.rescued[phaseId], 0);
    return {
      annualFees: totalFees,
      rescuedYtd: totalRescued,
      netBalance: totalRescued - totalFees,
    };
  }, [phaseId]);

  const selectedNode =
    SAMPLE_NODES.find((node) => node.id === selectedNodeId) ?? null;

  const displayedFees = selectedNode ? selectedNode.annualFee : walletTotals.annualFees;
  const displayedRescued = selectedNode
    ? selectedNode.rescued[phaseId]
    : walletTotals.rescuedYtd;
  const displayedNet = displayedRescued - displayedFees;

  const toggleNode = (nodeId: string) => {
    setSelectedNodeId((current) => (current === nodeId ? null : nodeId));
  };

  // Precompute force-trajectory points across the 3 phases for the readout graph
  const trajectoryPoints = useMemo(() => {
    return PHASES.map((phase, idx) => {
      const rescued = SAMPLE_NODES.reduce((sum, n) => sum + n.rescued[phase.id], 0);
      const ratio = rescued / 4000;
      return {
        phaseId: phase.id,
        x: 12 + idx * 66,
        y: 34 - ratio * 26,
      };
    });
  }, []);

  return (
    <div
      className="tensegrity-panel flex h-full flex-col overflow-hidden"
      data-active={selectedNode ? 'true' : undefined}
    >
      {/* Top instrument control strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/55 px-3 py-2">
        <div className="flex items-center gap-1.5 font-mono text-[0.65rem] font-semibold tracking-wider text-muted-foreground uppercase whitespace-nowrap">
          <span className="tensegrity-node tensegrity-node-active" aria-hidden="true" />
          <span>Sample · 5 cards</span>
        </div>

        <div
          role="group"
          aria-label="Equilibrium simulation phase"
          className="inline-flex flex-wrap items-center gap-1"
        >
          {PHASES.map((phase) => {
            const active = phase.id === phaseId;
            return (
              <button
                key={phase.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPhase(phase.id)}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-[2px] border px-2 text-[0.7rem] font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'border-stamp bg-primary text-primary-foreground font-semibold'
                    : 'border-border bg-card text-muted-foreground hover:border-foreground/50 hover:text-foreground'
                }`}
              >
                <span>{phase.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main instrument canvas + Equilibrium Readout */}
      <div className="grid flex-1 grid-cols-1 divide-y divide-border sm:grid-cols-[minmax(0,1fr)_212px] sm:divide-x sm:divide-y-0">
        {/* Interactive Tensegrity SVG Column */}
        <div className="relative flex items-center justify-center bg-card/70 px-2 py-2.5 sm:px-2.5">
          {/* Corner calibration ticks */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2 left-2 h-2.5 w-2.5 border-t border-l border-border"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 border-t border-r border-border"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-2 left-2 h-2.5 w-2.5 border-b border-l border-border"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-2 bottom-2 h-2.5 w-2.5 border-r border-b border-border"
          />

          <svg
            viewBox="0 0 348 444"
            role="img"
            aria-label={`Interactive tensegrity force column showing ${activePhase.label}: ${formatUsdSigned(
              walletTotals.rescuedYtd,
            )} rescued against $${walletTotals.annualFees.toLocaleString('en-US')} in annual fees.`}
            className="mx-auto block h-auto w-full max-w-[410px] select-none"
          >
            {/* Vertical dashed equilibrium axis */}
            <line
              x1={262}
              y1={axisTopY}
              x2={262}
              y2={axisBottomY}
              stroke="var(--stamp)"
              strokeWidth={1.1}
              strokeDasharray="4 4"
              strokeOpacity={0.7}
            />
            {/* Top and bottom equilibrium arrowheads */}
            <polygon
              points={`262,${axisTopY - 7} 258.5,${axisTopY} 265.5,${axisTopY}`}
              fill="var(--stamp)"
            />
            <polygon
              points={`262,${axisBottomY + 7} 258.5,${axisBottomY} 265.5,${axisBottomY}`}
              fill="var(--stamp)"
            />

            {/* Slack-ash outer vertical structural cables */}
            {struts.slice(0, -1).map((upper, idx) => {
              const lower = struts[idx + 1];
              const isRelated =
                !selectedNodeId ||
                selectedNodeId === upper.node.id ||
                selectedNodeId === lower.node.id;
              const cableOpacity = isRelated ? 0.62 : 0.16;

              return (
                <g key={`slack-${upper.node.id}-${lower.node.id}`} opacity={cableOpacity}>
                  {/* Outer left & right vertical containment cables */}
                  <line
                    x1={upper.a.x}
                    y1={upper.a.y}
                    x2={lower.a.x}
                    y2={lower.a.y}
                    stroke="var(--slack-ash)"
                    strokeWidth={1}
                  />
                  <line
                    x1={upper.b.x}
                    y1={upper.b.y}
                    x2={lower.b.x}
                    y2={lower.b.y}
                    stroke="var(--slack-ash)"
                    strokeWidth={1}
                  />
                  {/* Secondary diagonal stay when not yet under full credit tension */}
                  <line
                    x1={upper.a.x}
                    y1={upper.a.y}
                    x2={lower.b.x}
                    y2={lower.b.y}
                    stroke="var(--slack-ash)"
                    strokeWidth={0.9}
                    strokeDasharray="2.5 2.5"
                  />
                </g>
              );
            })}

            {/* Active braided tension-red cords representing rescued statement credits */}
            {struts.slice(0, -1).map((upper, idx) => {
              const lower = struts[idx + 1];
              const pairCoverage = (upper.coverage + lower.coverage) / 2;
              const isHighlighted =
                selectedNodeId === upper.node.id || selectedNodeId === lower.node.id;
              const isDimmed = Boolean(selectedNodeId) && !isHighlighted;

              const primaryTaut = pairCoverage >= 0.18;
              const crossTaut = pairCoverage >= 0.62;
              const fullStayTaut = pairCoverage >= 0.95;

              const baseOpacity = isDimmed ? 0.16 : isHighlighted ? 1 : 0.9;
              const cordWidth = isHighlighted ? 2.1 : 1.5;

              return (
                <g key={`tension-${upper.node.id}-${lower.node.id}`} opacity={baseOpacity}>
                  {primaryTaut && (
                    <>
                      <line
                        x1={upper.b.x}
                        y1={upper.b.y}
                        x2={lower.a.x}
                        y2={lower.a.y}
                        stroke="var(--stamp)"
                        strokeWidth={cordWidth}
                      />
                      <line
                        x1={upper.b.x}
                        y1={upper.b.y}
                        x2={lower.a.x}
                        y2={lower.a.y}
                        stroke="var(--card)"
                        strokeWidth={0.55}
                        strokeDasharray="2 3"
                        strokeOpacity={0.5}
                      />
                    </>
                  )}
                  {crossTaut && (
                    <line
                      x1={upper.a.x}
                      y1={upper.a.y}
                      x2={lower.b.x}
                      y2={lower.b.y}
                      stroke="var(--stamp)"
                      strokeWidth={isHighlighted ? 1.8 : 1.25}
                      strokeOpacity={0.9}
                    />
                  )}
                  {fullStayTaut && (
                    <line
                      x1={idx % 2 === 0 ? upper.b.x : upper.a.x}
                      y1={idx % 2 === 0 ? upper.b.y : upper.a.y}
                      x2={idx % 2 === 0 ? lower.b.x : lower.a.x}
                      y2={idx % 2 === 0 ? lower.b.y : lower.a.y}
                      stroke="var(--stamp)"
                      strokeWidth={1.15}
                      strokeOpacity={0.78}
                    />
                  )}
                </g>
              );
            })}

            {/* Top & base counter-tension tie-back cords */}
            {struts.length >= 2 && (
              <g opacity={selectedNodeId ? 0.35 : 0.82}>
                <line
                  x1={struts[0].a.x}
                  y1={struts[0].a.y}
                  x2={262}
                  y2={axisTopY + 12}
                  stroke={struts[0].coverage >= 0.4 ? 'var(--stamp)' : 'var(--slack-ash)'}
                  strokeWidth={1.15}
                />
                <line
                  x1={struts[struts.length - 1].b.x}
                  y1={struts[struts.length - 1].b.y}
                  x2={262}
                  y2={axisBottomY - 8}
                  stroke={
                    struts[struts.length - 1].coverage >= 0.6
                      ? 'var(--stamp)'
                      : 'var(--slack-ash)'
                  }
                  strokeWidth={1.15}
                />
              </g>
            )}

            {/* 5 Alternating-Pitch Matte-Carbon Card Struts + Leader-Line Annotations */}
            {struts.map((strut) => {
              const { node, a, b, leaderAnchorY, coverage } = strut;
              const isSelected = selectedNodeId === node.id;
              const isDimmed = Boolean(selectedNodeId) && !isSelected;
              const rescuedVal = node.rescued[phaseId];
              const isBalanced = rescuedVal >= node.annualFee;

              // Elbow point for the crisp architectural leader line
              const elbowX = 160;
              const labelX = 6;

              // Perpendicular unit normal toward upper rod bevel so both / and \ catch light
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const len = Math.hypot(dx, dy) || 1;
              const nx = (dy / len) * 2.1;
              const ny = (-dx / len) * 2.1;

              return (
                <g
                  key={node.id}
                  onClick={() => toggleNode(node.id)}
                  className="cursor-pointer"
                  opacity={isDimmed ? 0.36 : 1}
                >
                  {/* Leader line from left bearing pin out to callout shelf */}
                  <polyline
                    points={`${labelX},${leaderAnchorY + 2} ${elbowX},${leaderAnchorY + 2} ${a.x},${a.y}`}
                    fill="none"
                    stroke={isSelected ? 'var(--stamp)' : 'var(--muted-foreground)'}
                    strokeWidth={isSelected ? 1.25 : 0.85}
                    strokeOpacity={isSelected ? 0.95 : 0.55}
                  />

                  {/* Small circular elbow anchor matching CAD blueprint */}
                  <circle
                    cx={elbowX}
                    cy={leaderAnchorY + 2}
                    r={2.5}
                    fill={isSelected ? 'var(--stamp)' : 'var(--card)'}
                    stroke={isSelected ? 'var(--stamp)' : 'var(--muted-foreground)'}
                    strokeWidth={1}
                  />

                  {/* Leader-line annotation text */}
                  <text
                    x={labelX}
                    y={leaderAnchorY - 5}
                    fill={isSelected ? 'var(--stamp-text)' : 'var(--foreground)'}
                    fontSize="11.6"
                    fontWeight={isSelected ? '700' : '600'}
                    fontFamily="var(--font-mono)"
                  >
                    {node.code} · {node.shortLabel}
                  </text>
                  <text
                    x={labelX}
                    y={leaderAnchorY + 16}
                    fill={
                      isSelected
                        ? 'var(--stamp-text)'
                        : isBalanced
                          ? 'var(--visa)'
                          : 'var(--muted-foreground)'
                    }
                    fontSize="11"
                    fontWeight="500"
                    fontFamily="var(--font-mono)"
                  >
                    {`+$${rescuedVal.toLocaleString('en-US')} / -$${node.annualFee} AF`}
                  </text>

                  {/* Invisible expanded hit area for effortless clicking */}
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="transparent"
                    strokeWidth={22}
                    strokeLinecap="round"
                  />

                  {/* Matte-carbon cylindrical compression rod (calibrated for light & dark contrast) */}
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    className="stroke-[#141418] dark:stroke-[#63636d]"
                    strokeWidth={12.5}
                    strokeLinecap="round"
                  />
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    className="stroke-[#1d1d22] dark:stroke-[#2b2b33]"
                    strokeWidth={10.2}
                    strokeLinecap="round"
                  />
                  {/* Directional top-bevel chamfer sheen perpendicular to rod slope */}
                  <line
                    x1={a.x + nx}
                    y1={a.y + ny}
                    x2={b.x + nx}
                    y2={b.y + ny}
                    className="stroke-[#4a4a54] dark:stroke-[#8e8e9c]"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeOpacity={0.78}
                  />
                  {/* Active selection precision outline on strut */}
                  {isSelected && (
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="var(--stamp)"
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      strokeDasharray="6 4"
                    />
                  )}

                  {/* Left metallic bearing end-pin */}
                  <circle
                    cx={a.x}
                    cy={a.y}
                    r={5}
                    fill="var(--card)"
                    stroke={isSelected || coverage >= 0.5 ? 'var(--stamp)' : 'var(--foreground)'}
                    strokeWidth={1.6}
                  />
                  <circle
                    cx={a.x}
                    cy={a.y}
                    r={1.9}
                    fill={isSelected || coverage >= 0.5 ? 'var(--stamp)' : 'var(--foreground)'}
                  />

                  {/* Right metallic bearing end-pin */}
                  <circle
                    cx={b.x}
                    cy={b.y}
                    r={5}
                    fill="var(--card)"
                    stroke={isSelected || coverage >= 0.25 ? 'var(--stamp)' : 'var(--foreground)'}
                    strokeWidth={1.6}
                  />
                  <circle
                    cx={b.x}
                    cy={b.y}
                    r={1.9}
                    fill={isSelected || coverage >= 0.25 ? 'var(--stamp)' : 'var(--foreground)'}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Compact Side Equilibrium Readout Pane */}
        <div className="flex flex-col justify-between bg-card">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-border px-3.5 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="tensegrity-node tensegrity-node-active"
                  aria-hidden="true"
                />
                <span className="font-display truncate text-sm font-bold tracking-wide text-foreground uppercase">
                  {selectedNode ? selectedNode.shortLabel : activePhase.statusWord}
                </span>
              </div>
              {selectedNode ? (
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="shrink-0 cursor-pointer font-mono text-[0.6875rem] font-medium text-stamp-text underline decoration-stamp/40 hover:decoration-stamp"
                >
                  All 5
                </button>
              ) : (
                <span className="shrink-0 font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
                  5 CARDS
                </span>
              )}
            </div>

            {/* 4 Hairline-divided Readout Metrics */}
            <dl className="grid grid-cols-2 divide-y divide-hairline sm:grid-cols-1">
              <div className="border-r border-hairline px-3.5 py-3 sm:border-r-0">
                <dt className="field-label">Annual Fees</dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-foreground">
                  -{`$${displayedFees.toLocaleString('en-US')}`}
                </dd>
              </div>
              <div className="px-3.5 py-3">
                <dt className="field-label">Rescued YTD</dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tabular-nums text-visa">
                  +{`$${displayedRescued.toLocaleString('en-US')}`}
                </dd>
              </div>
              <div className="border-r border-hairline px-3.5 py-3 sm:border-r-0">
                <dt className="field-label">Net Balance</dt>
                <dd
                  className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
                    displayedNet >= 0 ? 'text-visa' : 'text-stamp-text'
                  }`}
                >
                  {formatUsdSigned(displayedNet)}
                </dd>
              </div>
              <div className="px-3.5 py-3">
                <dt className="field-label">Active Tool</dt>
                <dd className="mt-0.5 font-mono text-[0.72rem] leading-4 font-medium text-foreground break-words">
                  {activePhase.activeTool}
                </dd>
              </div>
            </dl>
          </div>

          {/* Bottom trajectory / active node deadline detail */}
          <div className="border-t border-border bg-background/45 px-3.5 py-3">
            {selectedNode ? (
              <div>
                <div className="field-label">Next Deadline</div>
                <p className="mt-1 font-mono text-[0.72rem] leading-4 text-foreground">
                  {selectedNode.nextDeadline[phaseId]}
                </p>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between">
                  <span className="field-label">Cycle Trajectory</span>
                  <span className="font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
                    {Math.round((walletTotals.rescuedYtd / walletTotals.annualFees) * 100)}%
                  </span>
                </div>
                <svg
                  viewBox="0 0 156 42"
                  aria-hidden="true"
                  className="mt-1.5 h-9 w-full overflow-visible"
                >
                  {/* Zero-net equilibrium reference line */}
                  <line
                    x1={6}
                    y1={12}
                    x2={150}
                    y2={12}
                    stroke="var(--border)"
                    strokeWidth={0.9}
                    strokeDasharray="2 2"
                  />
                  <polyline
                    points={trajectoryPoints.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    fill="none"
                    stroke="var(--stamp)"
                    strokeWidth={1.5}
                  />
                  {trajectoryPoints.map((pt) => {
                    const active = pt.phaseId === phaseId;
                    return (
                      <circle
                        key={pt.phaseId}
                        cx={pt.x}
                        cy={pt.y}
                        r={active ? 3.5 : 2.3}
                        fill={active ? 'var(--stamp)' : 'var(--card)'}
                        stroke="var(--stamp)"
                        strokeWidth={1.3}
                      />
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Interactive keyboard/touch card node strip */}
      <div
        role="group"
        aria-label="Inspect sample wallet card nodes"
        className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-5"
      >
        {SAMPLE_NODES.map((node) => {
          const active = selectedNodeId === node.id;
          return (
            <button
              key={node.id}
              type="button"
              aria-pressed={active}
              onClick={() => toggleNode(node.id)}
              className={`inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 px-1.5 font-mono text-[0.65rem] whitespace-nowrap transition-colors last:col-span-2 sm:last:col-span-1 ${
                active
                  ? 'bg-stamp-wash font-semibold text-stamp-text'
                  : 'bg-card text-muted-foreground hover:bg-background hover:text-foreground'
              }`}
            >
              <span
                className={`tensegrity-node ${active ? 'tensegrity-node-active' : ''}`}
                aria-hidden="true"
              />
              <span>{node.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
