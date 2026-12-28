import { lazy, Suspense } from "react";
import { Navigate, Route, useParams } from "react-router-dom";
import { ROUTES } from "@/constants/routes";
import { ProtectedRoute } from "@/components/protected-route";
import { RoleGuard as ModuleRoleGuard } from "@/modules/auth/components/RoleGuard";
import { MainLayout } from "@/layouts/main-layout";

import { statisticsRoutes } from "@/modules/dataentry/router";
import { ENTRY_CONFIGS } from "@/modules/deptentry/entryConfigs";

const TransportEntryPage = lazy(() =>
  import("@/modules/dataentry/pages/TransportEntryPage").then((m) => ({
    default: m.TransportEntryPage,
  }))
);
const MiningEntryPage = lazy(() =>
  import("@/modules/dataentry/pages/MiningEntryPage").then((m) => ({
    default: m.MiningEntryPage,
  }))
);
// Nhập liệu phân xưởng (2026-12-09): MỘT trang dùng chung, mỗi route truyền cấu hình riêng (modules/deptentry/entryConfigs.ts)
const DeptEntryPage = lazy(() => import("@/modules/deptentry/DeptEntryPage"));
const TheKhoPage = lazy(() => import("@/modules/deptentry/TheKhoPage"));
const ReconciliationPage = lazy(() =>
  import("@/modules/reconciliation/pages/ReconciliationPage").then((m) => ({
    default: m.ReconciliationPage,
  }))
);
const SangTuyenReconciliationPage = lazy(() => import("@/modules/reconciliation/pages/SangTuyenReconciliationPage"));
const StandardTripReportPage = lazy(() =>
  import("@/modules/reconciliation/pages/StandardTripReportPage").then((m) => ({
    default: m.StandardTripReportPage,
  }))
);

const DepartmentsPage = lazy(() => import("@/modules/departments/Departments"));
const VehiclesPage = lazy(() => import("@/modules/vehicles/Vehicles"));
const MachinePage = lazy(() => import("@/modules/machine/Machine"));
const ShiftsPage = lazy(() => import("@/modules/shifts/Shifts"));
const UsersPage = lazy(() => import("@/modules/users/Users"));
const PositionsPage = lazy(() => import("@/modules/positions/Positions"));

// 5 danh mục dùng chung CatalogPage (cấu hình trong modules/catalog/configs.ts)
const ExcavationAreasPage = lazy(() => import("@/modules/catalog/pages/ExcavationAreas"));
const ReceivingPointsPage = lazy(() => import("@/modules/catalog/pages/ReceivingPoints"));
const UnloadingPointsPage = lazy(() => import("@/modules/catalog/pages/UnloadingPoints"));
const PickupPointsPage = lazy(() => import("@/modules/catalog/pages/PickupPoints"));
const DrillingPointsPage = lazy(() => import("@/modules/catalog/pages/DrillingPoints"));
const WarehouseExportGroupsPage = lazy(() => import("@/modules/catalog/pages/WarehouseExportGroups"));
const WarehouseImportGroupsPage = lazy(() => import("@/modules/catalog/pages/WarehouseImportGroups"));
const ImportFloorsPage = lazy(() => import("@/modules/catalog/pages/ImportFloors"));
const CargoTypesCatalogPage = lazy(() => import("@/modules/catalog/pages/CargoTypesCatalog"));
const CargoGroupsCatalogPage = lazy(() => import("@/modules/catalog/pages/CargoGroupsCatalog"));
const ClassificationsPage = lazy(() => import("@/modules/catalog/pages/Classifications"));
const SuffixesPage = lazy(() => import("@/modules/catalog/pages/Suffixes"));
const MudMarksPage = lazy(() => import("@/modules/catalog/pages/MudMarks"));
const AcceptanceProductsPage = lazy(() => import("@/modules/catalog/pages/AcceptanceProducts"));
const TtlClhItemsPage = lazy(() => import("@/modules/catalog/pages/TtlClhItems"));
const ClhMau5aItemsPage = lazy(() => import("@/modules/catalog/pages/ClhMau5aItems"));
const ClhMau4aItemsPage = lazy(() => import("@/modules/catalog/pages/ClhMau4aItems"));
const SeamGroupsPage = lazy(() => import("@/modules/catalog/pages/SeamGroups"));
const VehicleTypesPage = lazy(() => import("@/modules/catalog/pages/VehicleTypes"));
const MachineTypesPage = lazy(() => import("@/modules/catalog/pages/MachineTypes"));
const ExcavatorTypesPage = lazy(() => import("@/modules/catalog/pages/ExcavatorTypes"));
const VehicleFuelClassesPage = lazy(() => import("@/modules/catalog/pages/VehicleFuelClasses"));
const ReportHeadsPage = lazy(() => import("@/modules/catalog/pages/ReportHeads"));
const ReportWorkspacePage = lazy(() => import("@/modules/report/ReportWorkspace"));
/** 2026-12-20: mục "Báo cáo thống kê" bỏ — các biểu nằm trong Đầu báo cáo; đường dẫn cũ chuyển sang đó (giữ mã biểu). */
function StatReportRedirect() {
  const { code } = useParams();
  return <Navigate replace to={code ? `${ROUTES.BAO_CAO.DAU_BAO_CAO}/${code}` : ROUTES.BAO_CAO.DAU_BAO_CAO} />;
}
const VehicleRankGroupsPage = lazy(() => import("@/modules/catalog/pages/VehicleRankGroups"));
const VehicleRanksPage = lazy(() => import("@/modules/catalog/pages/VehicleRanks"));
const CoefficientsPage = lazy(() => import("@/modules/catalog/pages/Coefficients"));
const CoalCoefficientsPage = lazy(() => import("@/modules/catalog/pages/CoalCoefficients"));
const WasteRockCoefficientsPage = lazy(() => import("@/modules/catalog/pages/WasteRockCoefficients"));
const RockDeductionCoefficientsPage = lazy(() => import("@/modules/catalog/pages/RockDeductionCoefficients"));
const VehicleRankPeriodsPage = lazy(() => import("@/modules/catalog/rankperiod/VehicleRankPeriodsPage"));
const KhaiThacCatalogPages = { xit: lazy(() => import("@/modules/catalog/pages/XitCoefficients")), norm: lazy(() => import("@/modules/catalog/pages/ShiftNorms")), ddlt: lazy(() => import("@/modules/catalog/pages/DdltCoefficients")), xuc966: lazy(() => import("@/modules/catalog/pages/ExcavatorProductivity966")) };
const FuelSeasonFactorsPage = lazy(() => import("@/modules/catalog/pages/FuelFactorPages").then((m) => ({ default: m.FuelSeasonFactors })));
const FuelRankFactorsPage = lazy(() => import("@/modules/catalog/pages/FuelFactorPages").then((m) => ({ default: m.FuelRankFactors })));
const FuelRenovationFactorsPage = lazy(() => import("@/modules/catalog/pages/FuelFactorPages").then((m) => ({ default: m.FuelRenovationFactors })));
const FuelCoalFactorsPage = lazy(() => import("@/modules/catalog/pages/FuelFactorPages").then((m) => ({ default: m.FuelCoalFactors })));
const FuelCoalConvertFactorsPage = lazy(() => import("@/modules/catalog/pages/FuelFactorPages").then((m) => ({ default: m.FuelCoalConvertFactors })));
const HsdmlMatrixPage = lazy(() => import("@/modules/catalog/pages/HsdmlMatrix"));
const FuelBsnlFactorsPage = lazy(() => import("@/modules/catalog/pages/FuelFactorPages").then((m) => ({ default: m.FuelBsnlFactors })));
const ReportPeriodsPage = lazy(() => import("@/modules/catalog/pages/ReportPeriods"));
const EditLockSettingsPage = lazy(() => import("@/modules/catalog/pages/EditLockSettings"));
const IntegrationTokensPage = lazy(() => import("@/modules/catalog/pages/IntegrationTokens"));
const ModelMatrixPage = lazy(() => import("@/modules/catalog/pages/ModelMatrix"));
const ModelPeriodsPage = lazy(() => import("@/modules/catalog/model/ModelPeriodsPage"));
const FuelNormMatrixPage = lazy(() => import("@/modules/catalog/pages/FuelNormMatrix"));
const FuelNormYearsPage = lazy(() => import("@/modules/catalog/fuelnorm/FuelNormYearsPage"));
const FuelNormAddPage = lazy(() => import("@/modules/catalog/fuelnorm/FuelNormAddPage"));
import { VEHICLE_OUTPUT_966 } from "@/modules/catalog/vehicleoutput/vehicleOutputKeys";
const VehicleOutputMatrixPage = lazy(() => import("@/modules/catalog/pages/VehicleOutputMatrix"));
const FuelAdjustMatrixPage = lazy(() => import("@/modules/catalog/pages/FuelAdjustMatrix"));
const DensityParametersPage = lazy(() => import("@/modules/catalog/pages/DensityParameters"));
const SurveyStandardDatCnPage = lazy(() => import("@/modules/catalog/pages/SurveyStandardDatCn"));
const SurveyStandardDatSxPage = lazy(() => import("@/modules/catalog/pages/SurveyStandardDatSx"));
const AreaApplicationReportPage = lazy(() => import("@/modules/production/AreaApplicationReportPage"));
const VehicleProductionAttrsPage = lazy(() => import("@/modules/catalog/pages/VehicleProductionAttrs"));
const MachineProductionAttrsPage = lazy(() => import("@/modules/catalog/pages/MachineProductionAttrs"));

const ProductionReportPage = lazy(() => import("@/modules/production/ProductionReportPage"));
const FuelSettlementPage = lazy(() => import("@/modules/production/FuelSettlementPage"));
const SignApprovalPage = lazy(() => import("@/modules/sign/SignApprovalPage"));
// Dashboard (2026-12-19): hai tab — Dashboard sản lượng + Bảng điều hành
const ProductionDashboardPage = lazy(() => import("@/modules/production/dashboard/DashboardTabsPage"));

const PageLoader = () => (
  <div className="flex h-screen w-full items-center justify-center bg-background/50 backdrop-blur-xs">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
  </div>
);

export const mainRoutes = (
  <Route element={<ProtectedRoute />}>
    <Route element={<MainLayout />}>
      {/* Module Thống Kê (Vận tải - Khai thác - Đối chiếu) */}
      {/* key khác nhau: hai màn dùng chung trang, đổi màn phải dựng lại (bộ lọc, ô tick không mang sang) */}
      <Route
        path={ROUTES.DATA_ENTRY.TRANSPORT_OUTSOURCED}
        element={
          <ModuleRoleGuard allowedRoles={["ROLE_TRANSPORT"]}>
            <Suspense fallback={<PageLoader />}>
              <TransportEntryPage key="outsourced" />
            </Suspense>
          </ModuleRoleGuard>
        }
      />
      <Route
        path={ROUTES.DATA_ENTRY.TRANSPORT}
        element={
          <ModuleRoleGuard allowedRoles={["ROLE_TRANSPORT"]}>
            <Suspense fallback={<PageLoader />}>
              <TransportEntryPage key="company" />
            </Suspense>
          </ModuleRoleGuard>
        }
      />
      <Route
        path={ROUTES.DATA_ENTRY.MINING}
        element={
          <ModuleRoleGuard allowedRoles={["ROLE_MINING"]}>
            <Suspense fallback={<PageLoader />}>
              <MiningEntryPage />
            </Suspense>
          </ModuleRoleGuard>
        }
      />
      {/* Nhập liệu phân xưởng: Sàng tuyển tiêu thụ / Khoan / Cơ khí cầu đường — cùng một trang, khác cấu hình */}
      {ENTRY_CONFIGS.map((config) => (
        <Route
          key={config.slug}
          path={config.route}
          element={
            <ModuleRoleGuard allowedRoles={["ROLE_TRANSPORT"]}>
              <Suspense fallback={<PageLoader />}>
                {config.slug === "the-kho" ? <TheKhoPage key={config.slug} config={config} /> : <DeptEntryPage key={config.slug} config={config} />}
              </Suspense>
            </ModuleRoleGuard>
          }
        />
      ))}
      <Route
        path="/nhap-lieu/doi-chieu/sang-tuyen"
        element={
          <ModuleRoleGuard allowedRoles={["ROLE_STATISTICIAN"]}>
            <Suspense fallback={<PageLoader />}>
              <SangTuyenReconciliationPage />
            </Suspense>
          </ModuleRoleGuard>
        }
      />
      <Route
        path={ROUTES.DATA_ENTRY.RECONCILIATION}
        element={
          <ModuleRoleGuard allowedRoles={["ROLE_STATISTICIAN"]}>
            <Suspense fallback={<PageLoader />}>
              <ReconciliationPage />
            </Suspense>
          </ModuleRoleGuard>
        }
      />
      <Route
        path={ROUTES.RECONCILIATION.TRIP_REPORT}
        element={
          <ModuleRoleGuard allowedRoles={["ROLE_STATISTICIAN"]}>
            <Suspense fallback={<PageLoader />}>
              <StandardTripReportPage />
            </Suspense>
          </ModuleRoleGuard>
        }
      />

      {/* Statistics */}
      {statisticsRoutes}

      {/* 8 Danh mục chuẩn hóa theo Backend */}
      <Route
        path={ROUTES.DANH_MUC.DON_VI}
        element={
          <Suspense fallback={<PageLoader />}>
            <DepartmentsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.THONG_TIN_XE}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehiclesPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.THONG_TIN_MAY}
        element={
          <Suspense fallback={<PageLoader />}>
            <MachinePage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CA_LAM_VIEC}
        element={
          <Suspense fallback={<PageLoader />}>
            <ShiftsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NGUOI_DUNG}
        element={
          <Suspense fallback={<PageLoader />}>
            <UsersPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CHUC_VU}
        element={
          <Suspense fallback={<PageLoader />}>
            <PositionsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.KHU_VUC_XUC}
        element={
          <Suspense fallback={<PageLoader />}>
            <ExcavationAreasPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NOI_NHAN_TAI}
        element={
          <Suspense fallback={<PageLoader />}>
            <ReceivingPointsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NOI_DO_TAI}
        element={
          <Suspense fallback={<PageLoader />}>
            <UnloadingPointsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NOI_CHAT_TAI}
        element={
          <Suspense fallback={<PageLoader />}>
            <PickupPointsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.VI_TRI_KHOAN}
        element={
          <Suspense fallback={<PageLoader />}>
            <DrillingPointsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NHOM_KHO_XUAT}
        element={
          <Suspense fallback={<PageLoader />}>
            <WarehouseExportGroupsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NHOM_KHO_NHAP}
        element={
          <Suspense fallback={<PageLoader />}>
            <WarehouseImportGroupsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.TANG_NHAP}
        element={
          <Suspense fallback={<PageLoader />}>
            <ImportFloorsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CHUNG_LOAI_HANG}
        element={
          <Suspense fallback={<PageLoader />}>
            <CargoTypesCatalogPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NHOM_CHUNG_LOAI_HANG}
        element={
          <Suspense fallback={<PageLoader />}>
            <CargoGroupsCatalogPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.PHAN_LOAI}
        element={
          <Suspense fallback={<PageLoader />}>
            <ClassificationsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.KY_HIEU_BUN}
        element={
          <Suspense fallback={<PageLoader />}>
            <MudMarksPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HAU_TO}
        element={
          <Suspense fallback={<PageLoader />}>
            <SuffixesPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.SAN_PHAM_NGHIEM_THU}
        element={
          <Suspense fallback={<PageLoader />}>
            <AcceptanceProductsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.TTL_CLH}
        element={
          <Suspense fallback={<PageLoader />}>
            <TtlClhItemsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CLH_MAU_5A}
        element={
          <Suspense fallback={<PageLoader />}>
            <ClhMau5aItemsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CLH_MAU_4A}
        element={
          <Suspense fallback={<PageLoader />}>
            <ClhMau4aItemsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NHOM_VIA}
        element={
          <Suspense fallback={<PageLoader />}>
            <SeamGroupsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CHUNG_LOAI_XE}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehicleTypesPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CHUNG_LOAI_MAY}
        element={
          <Suspense fallback={<PageLoader />}>
            <MachineTypesPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CHUNG_LOAI_MAY_XUC}
        element={
          <Suspense fallback={<PageLoader />}>
            <ExcavatorTypesPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.CHUNG_LOAI_XE_NL}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehicleFuelClassesPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NHOM_HANG_XE}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehicleRankGroupsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HANG_XE}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehicleRanksPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO}
        element={
          <Suspense fallback={<PageLoader />}>
            <CoefficientsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_THAN}
        element={
          <Suspense fallback={<PageLoader />}>
            <CoalCoefficientsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_DA_THAI}
        element={
          <Suspense fallback={<PageLoader />}>
            <WasteRockCoefficientsPage />
          </Suspense>
        }
      />
      <Route path={ROUTES.DANH_MUC.HE_SO_TRU_DA} element={<Suspense fallback={<PageLoader />}><RockDeductionCoefficientsPage /></Suspense>} />
      <Route path={ROUTES.DANH_MUC.HANG_XE_THEO_THOI_GIAN} element={<Suspense fallback={<PageLoader />}><VehicleRankPeriodsPage /></Suspense>} />
      {/* 2026-11-30: 3 danh mục cho form Nhập liệu Khai thác tự tính */}
      <Route path={ROUTES.DANH_MUC.HE_SO_XIT} element={<Suspense fallback={<PageLoader />}><KhaiThacCatalogPages.xit /></Suspense>} />
      <Route path={ROUTES.DANH_MUC.DINH_MUC_CA} element={<Suspense fallback={<PageLoader />}><KhaiThacCatalogPages.norm /></Suspense>} />
      <Route path={ROUTES.DANH_MUC.HE_SO_TAN_DDLT} element={<Suspense fallback={<PageLoader />}><KhaiThacCatalogPages.ddlt /></Suspense>} />
      <Route path={ROUTES.DANH_MUC.NANG_SUAT_XUC_966} element={<Suspense fallback={<PageLoader />}><KhaiThacCatalogPages.xuc966 /></Suspense>} />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_DMNL_MUA}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelSeasonFactorsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_DMNL_HANG_XE}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelRankFactorsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_DMNL_CAI_TAO_BEN}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelRenovationFactorsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_THAN_CNNK}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelCoalFactorsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_THAN_QUY_DOI}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelCoalConvertFactorsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_HSDML}
        element={
          <Suspense fallback={<PageLoader />}>
            <HsdmlMatrixPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HE_SO_BSNL}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelBsnlFactorsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.KY_BAO_CAO}
        element={
          <Suspense fallback={<PageLoader />}>
            <ReportPeriodsPage />
          </Suspense>
        }
      />
      {/* Khoá sổ hằng tháng (2026-11-30) — dùng chung quyền Kỳ báo cáo */}
      <Route
        path={ROUTES.DANH_MUC.KHOA_SO}
        element={
          <Suspense fallback={<PageLoader />}>
            <EditLockSettingsPage />
          </Suspense>
        }
      />
      {/* Token kết nối cho Điều phối / Tài sản (2026-12-26) — chỉ quản trị (máy chủ kiểm quyền users:a) */}
      <Route
        path={ROUTES.DANH_MUC.TOKEN_KET_NOI}
        element={
          <Suspense fallback={<PageLoader />}>
            <IntegrationTokensPage />
          </Suspense>
        }
      />

      {/* Mô hình — mỗi dòng lưu riêng, xem ModelPeriodsPage. Lưới cũ (dạng
          MatrixDefinition dùng chung) giữ lại ở MO_HINH_LUOI làm fallback,
          đúng cách DMNL đã chuyển trước đó. */}
      <Route
        path={ROUTES.DANH_MUC.MO_HINH}
        element={
          <Suspense fallback={<PageLoader />}>
            <ModelPeriodsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.MO_HINH_LUOI}
        element={
          <Suspense fallback={<PageLoader />}>
            <ModelMatrixPage />
          </Suspense>
        }
      />
      {/* Định mức nhiên liệu — bespoke, có lưới cũ fallback (như trên) */}
      <Route
        path={ROUTES.DANH_MUC.DINH_MUC_NHIEN_LIEU}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelNormYearsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.DINH_MUC_NHIEN_LIEU_THEM_MOI}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelNormAddPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.DINH_MUC_NHIEN_LIEU_LUOI}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelNormMatrixPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NANG_SUAT_XE}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehicleOutputMatrixPage key="3305" />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.NANG_SUAT_XE_966}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehicleOutputMatrixPage key="966" variant={VEHICLE_OUTPUT_966} />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.HS_DIEU_CHINH_NLDM}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelAdjustMatrixPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.TY_TRONG}
        element={
          <Suspense fallback={<PageLoader />}>
            <DensityParametersPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.STD_DAT_CN}
        element={
          <Suspense fallback={<PageLoader />}>
            <SurveyStandardDatCnPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.STD_DAT_SX}
        element={
          <Suspense fallback={<PageLoader />}>
            <SurveyStandardDatSxPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.AP_TRAC_DIA}
        element={
          <Suspense fallback={<PageLoader />}>
            <AreaApplicationReportPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.AP_TKM}
        element={
          <Suspense fallback={<PageLoader />}>
            <AreaApplicationReportPage key="tkm" mode="tkm" />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.TTSL_XE}
        element={
          <Suspense fallback={<PageLoader />}>
            <VehicleProductionAttrsPage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.DANH_MUC.TTSL_MAY}
        element={
          <Suspense fallback={<PageLoader />}>
            <MachineProductionAttrsPage />
          </Suspense>
        }
      />

      {/* Đầu ra cuối cùng — tương ứng sheet `tinh toan` của bảng tính gốc */}
      <Route
        path={ROUTES.BAO_CAO.THONG_KE}
        element={
          <Suspense fallback={<PageLoader />}>
            <ProductionReportPage />
          </Suspense>
        }
      />
      {/* Quyết toán nhiên liệu các phân xưởng vận tải (2026-12-16) — cộng từ Sản lượng thống kê, Thực hiện nhập tay */}
      <Route
        path={ROUTES.BAO_CAO.QUYET_TOAN_NHIEN_LIEU}
        element={
          <Suspense fallback={<PageLoader />}>
            <FuelSettlementPage />
          </Suspense>
        }
      />
      {/* Ký duyệt báo cáo (2026-12-27): ai đăng nhập cũng vào được, máy chủ chỉ trả biên bản của chính họ */}
      <Route
        path={ROUTES.BAO_CAO.KY_DUYET}
        element={
          <Suspense fallback={<PageLoader />}>
            <SignApprovalPage />
          </Suspense>
        }
      />
      {/* Dashboard sản lượng (2026-12-05) — thẻ + biểu đồ từ số liệu Sản lượng thống kê */}
      <Route
        path={ROUTES.BAO_CAO.DAU_BAO_CAO}
        element={
          <Suspense fallback={<PageLoader />}>
            <ReportWorkspacePage />
          </Suspense>
        }
      />
      <Route
        path={ROUTES.BAO_CAO.QUAN_LY}
        element={
          <Suspense fallback={<PageLoader />}>
            <ReportHeadsPage />
          </Suspense>
        }
      />
      <Route
        path={`${ROUTES.BAO_CAO.DAU_BAO_CAO}/:id`}
        element={
          <Suspense fallback={<PageLoader />}>
            <ReportWorkspacePage />
          </Suspense>
        }
      />
      {/* Báo cáo thống kê (2026-12-19) → từ 2026-12-20 là các thư mục I–IV trong Đầu báo cáo; đường dẫn cũ chuyển hướng */}
      <Route path={ROUTES.BAO_CAO.BAO_CAO_THONG_KE} element={<StatReportRedirect />} />
      <Route path={`${ROUTES.BAO_CAO.BAO_CAO_THONG_KE}/:code`} element={<StatReportRedirect />} />
      <Route
        path={ROUTES.BAO_CAO.DASHBOARD}
        element={
          <Suspense fallback={<PageLoader />}>
            <ProductionDashboardPage />
          </Suspense>
        }
      />
    </Route>
  </Route>
);
