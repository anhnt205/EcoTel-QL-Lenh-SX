package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.service.FuelNormFactorService;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Danh mục Hệ số than quy đổi: M3 than quy đổi = Tổng KLVC (tấn) ÷ hệ số (2026-12-27). */
@RestController
@RequestMapping("/api/fuel-coal-convert-factors")
@RequirePermission(resource = "fuel-coal-convert-factors")
public class FuelCoalConvertFactorController extends FuelNormFactorControllerBase {

    public FuelCoalConvertFactorController(FuelNormFactorService service) {
        super(service, FuelNormFactorKind.COAL_CONVERT);
    }
}
