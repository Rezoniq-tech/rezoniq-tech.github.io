
import {
  calculateNTCThermal,
  type NTCThermalParameters
} from "./ntc-thermal";

export interface NTCPhaseSweepPoint {
  phase: number;
  peakCurrent: number;
  peakCurrentTime: number;
  peakTemperature: number;
  ntcEnergy: number;
  meetsTarget: boolean;
}

export function calculateNTCPhaseSweep(
  p: NTCThermalParameters,
  phaseStep = 1
) {
  if (
    !Number.isFinite(phaseStep) ||
    phaseStep < 0.1 ||
    phaseStep > 180
  ) {
    throw new Error("Invalid phase step.");
  }

  const points: NTCPhaseSweepPoint[] = [];

  const phases: number[] = [];

  const count = Math.ceil(360 / phaseStep);

  for (let i = 0; i < count; i++) {
    phases.push(i * phaseStep);
  }

  phases.push(360);

  for (const phase of phases) {
    const result = calculateNTCThermal({
      ...p,
      phase: phase === 360 ? 0 : phase
    });

    const point: NTCPhaseSweepPoint = {
      phase,

      peakCurrent:
        result.peakCurrent,

      peakCurrentTime:
        result.peakCurrentTime,

      peakTemperature:
        result.peakTemperature,

      ntcEnergy:
        result.ntcEnergy,

      meetsTarget:
        result.peakCurrent <= p.targetCurrent
    };

    if (
      !Number.isFinite(point.peakCurrent) ||
      !Number.isFinite(point.peakCurrentTime) ||
      !Number.isFinite(point.peakTemperature) ||
      !Number.isFinite(point.ntcEnergy)
    ) {
      throw new Error(
        `Invalid simulation result at ${phase} degrees.`
      );
    }

    points.push(point);
  }

  // Exclude duplicate endpoint from statistics
  const uniquePoints = points.filter(
    point => point.phase < 360
  );

  // Maximum peak current
  const worstCurrent = uniquePoints.reduce(
    (a, b) =>
      b.peakCurrent > a.peakCurrent ? b : a
  );

  // Minimum peak current
  const bestCurrent = uniquePoints.reduce(
    (a, b) =>
      b.peakCurrent < a.peakCurrent ? b : a
  );

  // Maximum NTC temperature
  const worstTemperature = uniquePoints.reduce(
    (a, b) =>
      b.peakTemperature > a.peakTemperature ? b : a
  );

  // Maximum absorbed energy
  const worstEnergy = uniquePoints.reduce(
    (a, b) =>
      b.ntcEnergy > a.ntcEnergy ? b : a
  );

  // Average peak current across sampled phases
  const averagePeakCurrent =
    uniquePoints.reduce(
      (sum, point) => sum + point.peakCurrent,
      0
    ) / uniquePoints.length;

  // Current variation across turn-on phases
  const currentVariation =
    bestCurrent.peakCurrent > 0
      ? (
          worstCurrent.peakCurrent /
          bestCurrent.peakCurrent - 1
        ) * 100
      : null;

  // Current target compliance
  const passingPoints = uniquePoints.filter(
    point => point.meetsTarget
  );

  const complianceRate =
    passingPoints.length /
    uniquePoints.length * 100;

  return {
    phaseStep,

    simulationCount:
      uniquePoints.length,

    maximumPeakCurrent:
      worstCurrent.peakCurrent,

    criticalCurrentPhase:
      worstCurrent.phase,

    criticalCurrentTime:
      worstCurrent.peakCurrentTime,

    minimumPeakCurrent:
      bestCurrent.peakCurrent,

    minimumCurrentPhase:
      bestCurrent.phase,

    averagePeakCurrent,

    currentVariation,

    maximumTemperature:
      worstTemperature.peakTemperature,

    criticalTemperaturePhase:
      worstTemperature.phase,

    maximumNTCEnergy:
      worstEnergy.ntcEnergy,

    criticalEnergyPhase:
      worstEnergy.phase,

    complianceRate,

    meetsTarget:
      worstCurrent.peakCurrent <= p.targetCurrent,

    points
  };
}
