import { HSDML_SPEC } from "../fueladjust/fuelAdjustKeys";
import { FuelAdjustCatalog } from "./FuelAdjustMatrix";

/** Danh mục HSDML — theo năm, giống hệt HS điều chỉnh NLĐM, mỗi nhóm khu vực một hệ số (2026-12-28). */
export default function HsdmlMatrix() {
  return <FuelAdjustCatalog spec={HSDML_SPEC} />;
}
