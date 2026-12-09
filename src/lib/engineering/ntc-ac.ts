
import {
  calculateNTC,
  type NTCParameters
} from "./ntc";

export interface NTCACParameters extends NTCParameters {
  frequency: number;
  phase: number;
  duration: number;
}

export interface NTCACPoint {
  time: number;
  inputVoltage: number;
  rectifiedVoltage: number;
  capacitorVoltage: number;
  current: number;
  ntcPower: number;
  ntcEnergy: number;
}

export function calculateNTCAC(p: NTCACParameters) {

  const base = calculateNTC(p);

  if (
    ![50, 60].includes(p.frequency) ||
    !Number.isFinite(p.phase) ||
    p.phase < 0 ||
    p.phase > 360 ||
    !Number.isFinite(p.duration) ||
    p.duration <= 0 ||
    p.duration > 1
  ) {
    throw new Error("Invalid AC simulation parameters.");
  }

  const capacitance = p.capacitance * 1e-6;
  const resistance = base.resistance;
  const totalResistance = base.totalResistance;
  const peakVoltage = base.peakVoltage;
  const tau = base.timeConstant;

  const omega = 2 * Math.PI * p.frequency;
  const phase = p.phase * Math.PI / 180;

  // Adaptive time-step selection
  const maxStep = Math.min(
    1 / (p.frequency * 2000),
    tau / 50
  );

  const steps = Math.ceil(p.duration / maxStep);

  if (
    !Number.isFinite(steps) ||
    steps < 1 ||
    steps > 1000000
  ) {
    throw new Error("Simulation range exceeded.");
  }

  const dt = p.duration / steps;

  const sampleInterval = Math.max(
    1,
    Math.ceil(steps / 1500)
  );

  const points: NTCACPoint[] = [];

  let capacitorVoltage = p.initialVoltage;
  let peakCurrent = 0;
  let peakCurrentTime = 0;
  let peakPower = 0;
  let ntcEnergy = 0;
  let seriesEnergy = 0;

  for (let n = 0; n <= steps; n++) {

    const time = n * dt;

    const inputVoltage =
      peakVoltage * Math.sin(omega * time + phase);

    const rectifiedVoltage =
      Math.abs(inputVoltage);

    // Ideal bridge rectifier conduction
    const deltaVoltage = Math.max(
      0,
      rectifiedVoltage - capacitorVoltage
    );

    const current =
      deltaVoltage / totalResistance;

    const ntcPower =
      current ** 2 * resistance;

    if (current > peakCurrent) {
      peakCurrent = current;
      peakCurrentTime = time;
    }

    peakPower = Math.max(peakPower, ntcPower);

    if (
      n % sampleInterval === 0 ||
      n === steps
    ) {
      points.push({
        time,
        inputVoltage,
        rectifiedVoltage,
        capacitorVoltage,
        current,
        ntcPower,
        ntcEnergy
      });
    }

    if (n === steps) break;

    // Exact RC update within each time step,
    // assuming constant source voltage.
    const voltageRise =
      deltaVoltage * (-Math.expm1(-dt / tau));

    // Resistive energy dissipated during this step
    const dissipatedEnergy =
      0.5 * capacitance * deltaVoltage ** 2 *
      (-Math.expm1(-2 * dt / tau));

    ntcEnergy +=
      dissipatedEnergy *
      resistance / totalResistance;

    seriesEnergy +=
      dissipatedEnergy *
      p.seriesResistance / totalResistance;

    capacitorVoltage += voltageRise;
  }

  const result = {
    peakCurrent,
    peakCurrentTime,
    peakPower,
    ntcEnergy,
    seriesEnergy,
    finalCapacitorVoltage: capacitorVoltage,
    initialResistance: resistance,
    timeStep: dt,
    meetsTarget: peakCurrent <= p.targetCurrent
  };

  if (
    !Object.values(result).every(
      v => typeof v === "boolean" || Number.isFinite(v)
    )
  ) {
    throw new Error("Calculation range exceeded.");
  }

  return {
    ...result,
    points
  };
}
