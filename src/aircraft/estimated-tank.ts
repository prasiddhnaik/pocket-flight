import type { FuelTank } from "../flight/fuel-loading";

export function estimatedTank(
  id: string,
  name: string,
  kg: number,
  center: number[],
  size: number[],
): FuelTank {
  const densityKgPerLitre = 0.8;
  const inertia = (height: number) => [
    (height ** 2 + size[2] ** 2) / 12,
    0,
    0,
    0,
    (size[0] ** 2 + size[2] ** 2) / 12,
    0,
    0,
    0,
    (size[0] ** 2 + height ** 2) / 12,
  ];
  const unusableLitres = 25;
  return {
    id,
    name,
    densityKgPerLitre,
    fillPriority: 1,
    assumptions:
      "Estimated equivalent box: no measured tank envelope, slosh or feed-system model.",
    envelopeLitres: kg / densityKgPerLitre + unusableLitres,
    displacementLitres: 0,
    expansionLitres: 0,
    usableLitres: kg / densityKgPerLitre,
    unusableLitres,
    size,
    samples: Array.from({ length: 17 }, (_, i) => {
      const fraction = i / 16;
      return {
        fraction,
        level: center[1] - size[1] / 2 + size[1] * fraction,
        center: [
          center[0],
          center[1] - (size[1] * (1 - fraction)) / 2,
          center[2],
        ],
        inertiaPerKg: inertia(size[1] * fraction),
      };
    }),
    residual: {
      center: [center[0], center[1] - size[1] / 2 + 0.01, center[2]],
      inertiaPerKg: inertia(0.02),
    },
  };
}
