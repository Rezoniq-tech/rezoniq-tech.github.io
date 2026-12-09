
import {
  calculateNTC,
  ntcResistance
} from "./ntc";

import {
  calculateNTCThermal,
  calculateNTCCooling,
  type NTCThermalParameters
} from "./ntc-thermal";

export interface NTCRestartParameters
  extends NTCThermalParameters {

  shutdownTemperature: number;
  shutdownVoltage: number;
  offTime: number;
  dischargeResistance: number;
}

export interface NTCCoolingPoint {
  time: number;
  temperature: number;
  resistance: number;
  capacitorVoltage: number;
  initialInrushCurrent: number;
}

export function calculateNTCRestart(
  p: NTCRestartParameters
) {

  calculateNTC(p);

  if (
    !Object.values(p).every(Number.isFinite) ||
    p.shutdownTemperature <= -273.15 ||
    p.shutdownVoltage < 0 ||
    p.offTime < 0 ||
    p.dischargeResistance <= 0 ||
    p.thermalResistance <= 0 ||
    p.thermalCapacitance <= 0 ||
    p.ambientTemperature <= -273.15
  ) {
    throw new Error("Invalid restart parameters.");
  }

  const capacitance =
    p.capacitance * 1e-6;

  const peakVoltage =
    p.vac * Math.SQRT2;

  const thermalTimeConstant =
    p.thermalResistance *
    p.thermalCapacitance;

  const dischargeTimeConstant =
    p.dischargeResistance *
    capacitance;

  function stateAt(
    time: number
  ): NTCCoolingPoint {

    const temperature = calculateNTCCooling(
      p.shutdownTemperature,
      p.ambientTemperature,
      p.thermalResistance,
      p.thermalCapacitance,
      time
    );

    const resistance = ntcResistance(
      p.r25,
      p.beta,
      temperature
    );

    const capacitorVoltage =
      p.shutdownVoltage *
      Math.exp(
        -time / dischargeTimeConstant
      );

    const initialInrushCurrent =
      Math.max(
        0,
        peakVoltage - capacitorVoltage
      ) /
      (resistance + p.seriesResistance);

    const point = {
      time,
      temperature,
      resistance,
      capacitorVoltage,
      initialInrushCurrent
    };

    if (
      resistance <= 0 ||
      !Object.values(point).every(Number.isFinite)
    ) {
      throw new Error("Invalid cooling state.");
    }

    return point;
  }

  // State immediately before restart
  const restart = stateAt(p.offTime);

  // Electrothermal simulation after restart
  const simulation = calculateNTCThermal({
    ...p,
    temperature: restart.temperature,
    initialVoltage: restart.capacitorVoltage
  });

  // Reference resistance at ambient temperature
  const ambientResistance = ntcResistance(
    p.r25,
    p.beta,
    p.ambientTemperature
  );

  const resistanceRecovery =
    restart.resistance /
    ambientResistance * 100;

  // Cold-start reference with discharged capacitor
  const coldStart = calculateNTCThermal({
    ...p,
    temperature: p.ambientTemperature,
    initialVoltage: 0
  });

  const peakCurrentChange =
    coldStart.peakCurrent > 0
      ? (
          simulation.peakCurrent /
          coldStart.peakCurrent - 1
        ) * 100
      : null;

  // Cooling and discharge chart
  const chartDuration = Math.max(
    thermalTimeConstant * 5,
    dischargeTimeConstant * 5,
    p.offTime,
    1
  );

  if (!Number.isFinite(chartDuration)) {
    throw new Error("Invalid chart duration.");
  }

  const points: NTCCoolingPoint[] = [];

  const samples = 500;

  for (let i = 0; i <= samples; i++) {

    const time =
      chartDuration * i / samples;

    points.push(stateAt(time));
  }

  // Include the selected restart time
  points.push(restart);

  points.sort(
    (a, b) => a.time - b.time
  );

  return {
    restartTemperature:
      restart.temperature,

    restartResistance:
      restart.resistance,

    residualVoltage:
      restart.capacitorVoltage,

    worstPhaseInitialCurrent:
      restart.initialInrushCurrent,

    resistanceRecovery,

    peakCurrent:
      simulation.peakCurrent,

    peakCurrentTime:
      simulation.peakCurrentTime,

    peakTemperature:
      simulation.peakTemperature,

    ntcEnergy:
      simulation.ntcEnergy,

    coldStartPeakCurrent:
      coldStart.peakCurrent,

    peakCurrentChange,

    thermalTimeConstant,

    dischargeTimeConstant,

    chartDuration,

    meetsTarget:
      simulation.peakCurrent <= p.targetCurrent,

    points,

    restartPoints:
      simulation.points
  };
}
