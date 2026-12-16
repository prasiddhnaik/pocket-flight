import { estimatedTank } from "../estimated-tank";
import { tomcatSystems } from "./systems";

export const tomcatFuel = {
  asset: "tomcat-205.glb",
  assetRevision: "Tomcat 205, estimated internal tank volumes",
  hardware: tomcatSystems,
  tanks: [
    estimatedTank(
      "fuselage",
      "Fuselage cells",
      4600,
      [0, 0, -0.5],
      [1.5, 0.8, 5],
    ),
    estimatedTank(
      "left",
      "Left root cells",
      1200,
      [-1.7, 0, 1.25],
      [1.3, 0.4, 3],
    ),
    estimatedTank(
      "right",
      "Right root cells",
      1200,
      [1.7, 0, 1.25],
      [1.3, 0.4, 3],
    ),
  ],
  installations: [],
  usableFuelKg: 7000,
  unusableFuelKg: 60,
  emptyMassIncludingResidual: 18000,
  maxTakeoffMass: 25200,
  defaultLoading: { fuel: 0.65, payload: 1 },
  validity:
    "Conceptual tank locations, equal fractional burn, no slosh or transfer model.",
};
