
export interface NTCParameters {
  vac: number;
  capacitance: number;
  r25: number;
  beta: number;
  temperature: number;
  seriesResistance: number;
  initialVoltage: number;
  targetCurrent: number;
}

export interface NTCTransientPoint {
  time: number;
  current: number;
  voltage: number;
  power: number;
  energy: number;
}

const T25 = 298.15;

// Resistance-temperature characteristic
export function ntcResistance(
  r25: number,
  beta: number,
  temperature: number
): number {
  const t = temperature + 273.15;

  return r25 * Math.exp(
    beta * (1 / t - 1 / T25)
  );
}

// Main calculation engine
export function calculateNTC(p: NTCParameters) {
  const values = Object.values(p);

  if (
    !values.every(Number.isFinite) ||
    p.vac <= 0 ||
    p.capacitance <= 0 ||
    p.r25 <= 0 ||
    p.beta <= 0 ||
    p.temperature <= -273.15 ||
    p.seriesResistance < 0 ||
    p.initialVoltage < 0 ||
    p.targetCurrent <= 0
  ) {
    throw new Error("Invalid design parameters.");
  }

  const capacitance = p.capacitance * 1e-6;
  const peakVoltage = p.vac * Math.SQRT2;

  const resistance = ntcResistance(
    p.r25,
    p.beta,
    p.temperature
  );

  const totalResistance =
    resistance + p.seriesResistance;

  const deltaVoltage = Math.max(
    0,
    peakVoltage - p.initialVoltage
  );

  const inrushCurrent =
    deltaVoltage / totalResistance;

  const storedEnergy =
    0.5 * capacitance * peakVoltage ** 2;

  const initialEnergy =
    0.5 * capacitance * p.initialVoltage ** 2;

  const chargingEnergy = Math.max(
    0,
    storedEnergy - initialEnergy
  );

  const requiredResistance = Math.max(
    0,
    deltaVoltage / p.targetCurrent -
    p.seriesResistance
  );

  const temperatureFactor = Math.exp(
    p.beta * (
      1 / (p.temperature + 273.15) -
      1 / T25
    )
  );

  const requiredR25 =
    requiredResistance / temperatureFactor;

  const timeConstant =
    totalResistance * capacitance;

  const initialNTCPower =
    inrushCurrent ** 2 * resistance;

  // Total resistive energy dissipation [J]
  const totalDissipatedEnergy =
    0.5 * capacitance * deltaVoltage ** 2;

  // Energy absorbed by the NTC [J]
  const ntcEnergy =
    totalDissipatedEnergy *
    resistance / totalResistance;

  // Energy absorbed by the series resistance [J]
  const seriesEnergy =
    totalDissipatedEnergy *
    p.seriesResistance / totalResistance;

  // Time to complete 90% and 99% of voltage rise [s]
  const chargeTime90 =
    deltaVoltage > 0
      ? -timeConstant * Math.log(0.1)
      : 0;

  const chargeTime99 =
    deltaVoltage > 0
      ? -timeConstant * Math.log(0.01)
      : 0;

  const result = {
    peakVoltage,
    resistance,
    totalResistance,
    inrushCurrent,
    storedEnergy,
    chargingEnergy,
    requiredResistance,
    requiredR25,
    timeConstant,
    initialNTCPower,
    totalDissipatedEnergy,
    ntcEnergy,
    seriesEnergy,
    chargeTime90,
    chargeTime99,
    meetsTarget: inrushCurrent <= p.targetCurrent
  };

  if (
    resistance <= 0 ||
    timeConstant <= 0 ||
    !Object.values(result).every(
      v => typeof v === "boolean" || Number.isFinite(v)
    )
  ) {
    throw new Error("Calculation range exceeded.");
  }

  return result;
}

// Fixed-resistance DC step transient analysis
export function calculateNTCTransient(
  p: NTCParameters,
  duration?: number,
  samples: number = 300
): NTCTransientPoint[] {

  const result = calculateNTC(p);

  const tau = result.timeConstant;

  // Default simulation duration: 6τ
  const endTime = duration ?? 6 * tau;

  if (
    !Number.isFinite(endTime) ||
    endTime <= 0 ||
    !Number.isInteger(samples) ||
    samples < 2 ||
    samples > 10000
  ) {
    throw new Error("Invalid simulation settings.");
  }

  const deltaVoltage = Math.max(
    0,
    result.peakVoltage - p.initialVoltage
  );

  const points: NTCTransientPoint[] = [];

  for (let i = 0; i <= samples; i++) {
    const time = endTime * (i / samples);

    const decay = Math.exp(-time / tau);

    const current =
      result.inrushCurrent * decay;

    const voltage =
      p.initialVoltage +
      deltaVoltage * (-Math.expm1(-time / tau));

    const power =
      current ** 2 * result.resistance;

    const energy =
      result.ntcEnergy *
      (-Math.expm1(-2 * time / tau));

    points.push({
      time,
      current,
      voltage,
      power,
      energy
    });
  }

  return points;
}
