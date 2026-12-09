
import {
  calculateNTC,
  ntcResistance
} from "./ntc";

import type {
  NTCACParameters
} from "./ntc-ac";

export interface NTCThermalParameters
  extends NTCACParameters {

  ambientTemperature: number;
  thermalResistance: number;
  thermalCapacitance: number;
}

export interface NTCThermalPoint {
  time: number;
  rectifiedVoltage: number;
  capacitorVoltage: number;
  current: number;
  temperature: number;
  resistance: number;
  power: number;
  energy: number;
}

export function calculateNTCThermal(
  p: NTCThermalParameters
) {

  const base = calculateNTC(p);

  if (
    !Object.values(p).every(Number.isFinite) ||
    ![50, 60].includes(p.frequency) ||
    p.phase < 0 ||
    p.phase > 360 ||
    p.duration <= 0 ||
    p.duration > 1 ||
    p.ambientTemperature <= -273.15 ||
    p.thermalResistance <= 0 ||
    p.thermalCapacitance <= 0
  ) {
    throw new Error("Invalid thermal parameters.");
  }

  const capacitance = p.capacitance * 1e-6;

  const peakVoltage = base.peakVoltage;

  const omega = 2 * Math.PI * p.frequency;

  const phase = p.phase * Math.PI / 180;

  const thermalTimeConstant =
    p.thermalResistance *
    p.thermalCapacitance;

  const maxStep = Math.min(
    1 / (p.frequency * 2000),
    base.timeConstant / 50,
    thermalTimeConstant / 100
  );

  const steps = Math.ceil(
    p.duration / maxStep
  );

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

  const points: NTCThermalPoint[] = [];

  let capacitorVoltage = p.initialVoltage;

  let temperature = p.temperature;

  let peakCurrent = 0;
  let peakCurrentTime = 0;

  let peakTemperature = temperature;

  let minimumResistance = base.resistance;

  let peakPower = 0;

  let ntcEnergy = 0;
  let seriesEnergy = 0;

  for (let n = 0; n <= steps; n++) {

    const time = n * dt;

    // Temperature-dependent NTC resistance
    const resistance = ntcResistance(
      p.r25,
      p.beta,
      temperature
    );

    const totalResistance =
      resistance + p.seriesResistance;

    const tau =
      totalResistance * capacitance;

    if (
      !Number.isFinite(resistance) ||
      resistance <= 0 ||
      !Number.isFinite(tau) ||
      tau <= 0 ||
      !Number.isFinite(temperature) ||
      temperature <= -273.15
    ) {
      throw new Error("Invalid thermal state.");
    }

    // Ideal full-wave rectified voltage
    const rectifiedVoltage =
      peakVoltage *
      Math.abs(
        Math.sin(omega * time + phase)
      );

    const deltaVoltage = Math.max(
      0,
      rectifiedVoltage - capacitorVoltage
    );

    const current =
      deltaVoltage / totalResistance;

    const power =
      current ** 2 * resistance;

    if (current > peakCurrent) {
      peakCurrent = current;
      peakCurrentTime = time;
    }

    peakTemperature = Math.max(
      peakTemperature,
      temperature
    );

    minimumResistance = Math.min(
      minimumResistance,
      resistance
    );

    peakPower = Math.max(
      peakPower,
      power
    );

    if (
      n % sampleInterval === 0 ||
      n === steps
    ) {
      points.push({
        time,
        rectifiedVoltage,
        capacitorVoltage,
        current,
        temperature,
        resistance,
        power,
        energy: ntcEnergy
      });
    }

    if (n === steps) break;

    // Electrical update with frozen resistance
    const voltageRise =
      deltaVoltage *
      (-Math.expm1(-dt / tau));

    // Total resistive energy during this step
    const dissipatedEnergy =
      0.5 *
      capacitance *
      deltaVoltage ** 2 *
      (-Math.expm1(-2 * dt / tau));

    const ntcStepEnergy =
      dissipatedEnergy *
      resistance / totalResistance;

    const seriesStepEnergy =
      dissipatedEnergy *
      p.seriesResistance / totalResistance;

    ntcEnergy += ntcStepEnergy;

    seriesEnergy += seriesStepEnergy;

    capacitorVoltage += voltageRise;

    // Average NTC heating power
    const averagePower =
      ntcStepEnergy / dt;

    // Thermal equilibrium temperature
    const equilibriumTemperature =
      p.ambientTemperature +
      averagePower * p.thermalResistance;

    // Thermal RC update
    temperature +=
      (equilibriumTemperature - temperature) *
      (-Math.expm1(
        -dt / thermalTimeConstant
      ));
  }

  const finalResistance = ntcResistance(
    p.r25,
    p.beta,
    temperature
  );

  const result = {
    peakCurrent,
    peakCurrentTime,
    peakTemperature,
    minimumResistance,
    peakPower,
    ntcEnergy,
    seriesEnergy,
    thermalTimeConstant,
    finalTemperature: temperature,
    finalResistance,
    finalCapacitorVoltage: capacitorVoltage,
    temperatureRise:
      temperature - p.temperature,
    resistanceReduction:
      (1 - finalResistance / base.resistance) * 100,
    timeStep: dt,
    meetsTarget:
      peakCurrent <= p.targetCurrent
  };

  if (
    !Object.values(result).every(
      v => typeof v === "boolean" ||
      Number.isFinite(v)
    )
  ) {
    throw new Error("Calculation range exceeded.");
  }

  return {
    ...result,
    points
  };
}

// Cooling characteristic after power-off
export function calculateNTCCooling(
  initialTemperature: number,
  ambientTemperature: number,
  thermalResistance: number,
  thermalCapacitance: number,
  elapsedTime: number
): number {

  if (
    ![
      initialTemperature,
      ambientTemperature,
      thermalResistance,
      thermalCapacitance,
      elapsedTime
    ].every(Number.isFinite) ||
    initialTemperature <= -273.15 ||
    ambientTemperature <= -273.15 ||
    thermalResistance <= 0 ||
    thermalCapacitance <= 0 ||
    elapsedTime < 0
  ) {
    throw new Error("Invalid cooling parameters.");
  }

  const tau =
    thermalResistance * thermalCapacitance;

  return ambientTemperature +
    (initialTemperature - ambientTemperature) *
    Math.exp(-elapsedTime / tau);
}
