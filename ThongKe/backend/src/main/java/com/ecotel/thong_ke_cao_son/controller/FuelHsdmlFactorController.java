package com.ecotel.thong_ke_cao_son.controller;

import com.ecotel.thong_ke_cao_son.annotation.RequirePermission;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.service.FuelNormFactorService;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Danh mục HSDML: NLĐM đã ĐCHS theo tháng = HSDML × Tổng NLĐM hiện hành_Ngthu (2026-12-28). */
@RestController
@RequestMapping("/api/fuel-hsdml-factors")
@RequirePermission(resource = "fuel-hsdml-factors")
public class FuelHsdmlFactorController extends FuelNormFactorControllerBase {

    public FuelHsdmlFactorController(FuelNormFactorService service) {
        super(service, FuelNormFactorKind.HSDML);
    }
}
