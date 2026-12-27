package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.FuelNormFactorRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.FuelNormFactorResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.enums.FuelBsnlType;
import com.ecotel.thong_ke_cao_son.enums.FuelCoalCondition;
import com.ecotel.thong_ke_cao_son.enums.FuelNormFactorKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.FuelNormFactor;
import com.ecotel.thong_ke_cao_son.model.VehicleRank;
import com.ecotel.thong_ke_cao_son.repository.AcceptanceProductRepository;
import com.ecotel.thong_ke_cao_son.repository.FuelNormFactorRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankRepository;
import com.ecotel.thong_ke_cao_son.service.production.FuelNormFactorSet;
import com.ecotel.thong_ke_cao_son.service.production.ProductionKeys;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Năm danh mục hệ số của chuỗi ĐMNL / BSNL (theo mùa, theo hạng xe, theo cải tạo ben, HS Than CN-NK, Hệ số BSNL) —
 * dùng chung một bảng, một service; mỗi danh mục là một {@link FuelNormFactorKind}. Xem {@link FuelNormFactor}.
 */
@Service
@RequiredArgsConstructor
public class FuelNormFactorService {

    private final FuelNormFactorRepository repository;
    private final VehicleRankRepository vehicleRankRepository;
    /** Hạng xe theo ngày — nạp kèm bộ hệ số cho engine nhiên liệu (2026-12-24). */
    private final VehicleRankPeriodService vehicleRankPeriodService;
    /** SPNT/CN của dòng HS Than (2026-12-25). */
    private final AcceptanceProductRepository acceptanceProductRepository;

    /** Nạp TOÀN BỘ hệ số một lần cho cả kỳ tính (bảng nhỏ) — engine gọi hàm này một lần rồi tra trong bộ nhớ. */
    @Transactional(readOnly = true)
    public FuelNormFactorSet snapshot() {
        List<FuelNormFactor> all = repository.findAll();
        return new FuelNormFactorSet(
                all.stream().filter(f -> f.getKind() != FuelNormFactorKind.HSDML).map(FuelNormFactorService::toRule).toList(),
                vehicleRankPeriodService != null ? vehicleRankPeriodService.timeline() : null)
                .withHsdml(all.stream().filter(f -> f.getKind() == FuelNormFactorKind.HSDML)
                        .map(f -> new FuelNormFactorSet.Hsdml(
                                ProductionKeys.fuelAdjustRowKey(f.getVehicleType(), f.getRankLetter(), f.getClassification()),
                                f.getEffectiveFrom(), f.getEffectiveTo(), f.getFactor(), f.getFactorCs()))
                        .toList());
    }

    private static FuelNormFactorSet.Rule toRule(FuelNormFactor e) {
        return new FuelNormFactorSet.Rule(e.getId(), e.getKind(), e.getBsnlType(), e.getEffectiveFrom(), e.getEffectiveTo(),
                e.getVehicleRank() != null ? e.getVehicleRank().getId() : null,
                e.getVehicleType(), e.getVehicleCode(), e.getCargo(), e.getAreaGroup(), e.getMaxDistanceKm(),
                e.getPriority() == null ? 0 : e.getPriority(), e.getRoundDigits(), e.getFactor(),
                e.getAcceptanceProduct() != null ? e.getAcceptanceProduct().getCode() : null, e.getDistanceOperator(),
                e.getKind() == FuelNormFactorKind.SEASON ? seasonMonthsOf(e) : null);
    }

    // ── CRUD theo nhóm ──────────────────────────────────────────────────────

    @Transactional(readOnly = true)
    public PageResponse<FuelNormFactorResponse> getAll(FuelNormFactorKind kind, String keyword, String bsnlTypeLabel,
                                                        String coalConditionLabel, Pageable pageable) {
        String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        FuelBsnlType onlyType = bsnlTypeLabel == null || bsnlTypeLabel.isBlank() ? null : FuelBsnlType.fromLabel(bsnlTypeLabel);
        FuelCoalCondition onlyCondition = coalConditionLabel == null || coalConditionLabel.isBlank()
                ? null : FuelCoalCondition.fromLabel(coalConditionLabel);
        List<FuelNormFactorResponse> all = repository.findByKind(kind).stream()
                .filter(f -> onlyType == null || f.getBsnlType() == onlyType)
                .filter(f -> onlyCondition == null || f.getCoalCondition() == onlyCondition)
                .sorted(kind == FuelNormFactorKind.SEASON
                        ? Comparator.comparing((FuelNormFactor f) -> seasonMonthsOf(f).first())
                        : Comparator.comparing(FuelNormFactor::getEffectiveFrom).reversed()
                                .thenComparing(f -> f.getPriority() == null ? 0 : f.getPriority()))
                .map(this::toResponse)
                .filter(r -> kw.isEmpty() || searchText(r).contains(kw))
                .toList();
        int from = (int) Math.min(pageable.getOffset(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());
        Page<FuelNormFactorResponse> page = new PageImpl<>(all.subList(from, to), pageable, all.size());
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public FuelNormFactorResponse getById(FuelNormFactorKind kind, Long id) {
        return toResponse(find(kind, id));
    }

    @Transactional
    public FuelNormFactorResponse create(FuelNormFactorKind kind, FuelNormFactorRequest request) {
        FuelNormFactor entity = new FuelNormFactor();
        entity.setKind(kind);
        apply(entity, request, null);
        return toResponse(repository.save(entity));
    }

    /** Tạo nhiều bản ghi trong một lần — màn "Thêm mới" cho nhập nhiều dòng. */
    @Transactional
    public List<FuelNormFactorResponse> bulkCreate(FuelNormFactorKind kind, List<FuelNormFactorRequest> requests) {
        // Theo hạng xe: một dòng chọn NHIỀU hạng (A, B, C…) + một hệ số → mỗi hạng một bản ghi (cùng thời gian, cùng hệ số)
        return requests.stream().flatMap(r -> splitRanks(kind, r).stream()).flatMap(r -> splitHsdmlTypes(kind, r).stream())
                .map(r -> create(kind, r)).toList();
    }

    /** Dòng nhóm theo hạng xe có nhiều mã hạng trong {@code vehicleRankName} → tách thành các yêu cầu một hạng. */
    private static List<FuelNormFactorRequest> splitRanks(FuelNormFactorKind kind, FuelNormFactorRequest r) {
        if (kind != FuelNormFactorKind.VEHICLE_RANK || r.getVehicleRankId() != null) return List.of(r);
        List<String> codes = splitCodes(r.getVehicleRankName());
        if (codes.size() <= 1) return List.of(r);
        return codes.stream().map(code -> {
            FuelNormFactorRequest one = new FuelNormFactorRequest();
            one.setPeriod(r.getPeriod());
            one.setVehicleRankName(code);
            one.setFactor(r.getFactor());
            one.setNote(r.getNote());
            return one;
        }).toList();
    }

    /** HSDML: một dòng chọn NHIỀU chủng loại xe cùng hệ số → mỗi chủng loại một bản ghi. */
    private static List<FuelNormFactorRequest> splitHsdmlTypes(FuelNormFactorKind kind, FuelNormFactorRequest r) {
        if (kind != FuelNormFactorKind.HSDML) return List.of(r);
        List<String> codes = splitCodes(r.getVehicleType());
        if (codes.size() <= 1) return List.of(r);
        return codes.stream().map(code -> {
            FuelNormFactorRequest one = new FuelNormFactorRequest();
            one.setPeriod(r.getPeriod());
            one.setVehicleType(code);
            one.setRankLetter(r.getRankLetter());
            one.setClassification(r.getClassification());
            one.setFactor(r.getFactor());
            one.setFactorCs(r.getFactorCs());
            one.setNote(r.getNote());
            return one;
        }).toList();
    }

    /** HSDML: khoá = Chủng loại xe (NL) + Hạng xe (A/B/C) + Phân loại; một khoá không được có hai dòng chồng thời gian. */
    private void applyHsdml(FuelNormFactor e, FuelNormFactorRequest r, Long selfId) {
        CoalCoefficientService.Period p = CoalCoefficientService.parsePeriod(r.getPeriod());
        String type = blankToNull(r.getVehicleType());
        if (type == null) throw new BadRequestException("Chủng loại xe (NL) là bắt buộc");
        if (splitCodes(type).size() > 1) throw new BadRequestException("Mỗi dòng đang sửa chỉ chọn một chủng loại xe (NL)");
        String rank = blankToNull(r.getRankLetter());
        if (rank == null) throw new BadRequestException("Hạng xe là bắt buộc");
        rank = rank.substring(0, 1).toUpperCase(Locale.ROOT);
        String raw = r.getClassification() == null ? "" : r.getClassification().trim().toLowerCase(Locale.ROOT);
        String cls = List.of("dat", "đất").contains(raw) ? ProductionKeys.CLASS_EARTH
                : List.of("than").contains(raw) ? ProductionKeys.CLASS_COAL : null;
        if (cls == null) throw new BadRequestException("Phân loại chỉ nhận Đất hoặc Than");
        if (r.getFactor() == null || r.getFactor().signum() <= 0 || r.getFactorCs() == null || r.getFactorCs().signum() <= 0) {
            throw new BadRequestException("Hệ số KC và CS phải lớn hơn 0");
        }
        String key = ProductionKeys.fuelAdjustRowKey(type, rank, cls);
        LocalDate from = p.from().atDay(1);
        LocalDate to = p.to().atDay(1);
        repository.findByKind(FuelNormFactorKind.HSDML).stream()
                .filter(o -> !Objects.equals(o.getId(), selfId))
                .filter(o -> key.equalsIgnoreCase(ProductionKeys.fuelAdjustRowKey(o.getVehicleType(), o.getRankLetter(), o.getClassification())))
                .filter(o -> !o.getEffectiveFrom().isAfter(to) && !o.getEffectiveTo().isBefore(from))
                .findFirst()
                .ifPresent(o -> {
                    throw new BadRequestException("Khoá " + key + " đã có dòng chồng thời gian " + CoalCoefficientService.format(YearMonth.from(o.getEffectiveFrom()))
                            + " - " + CoalCoefficientService.format(YearMonth.from(o.getEffectiveTo())));
                });
        e.setEffectiveFrom(from);
        e.setEffectiveTo(to);
        e.setVehicleType(type);
        e.setRankLetter(rank);
        e.setClassification(cls);
        e.setFactor(r.getFactor());
        e.setFactorCs(r.getFactorCs());
        e.setPriority(0);
        e.setNote(r.getNote());
    }

    private static List<String> splitCodes(String text) {
        List<String> out = new java.util.ArrayList<>();
        for (String part : (text == null ? "" : text).split("[,;]")) {
            String t = part.trim();
            if (!t.isEmpty() && out.stream().noneMatch(t::equalsIgnoreCase)) out.add(t);
        }
        return out;
    }

    @Transactional
    public FuelNormFactorResponse update(FuelNormFactorKind kind, Long id, FuelNormFactorRequest request) {
        FuelNormFactor entity = find(kind, id);
        apply(entity, request, id);
        return toResponse(repository.save(entity));
    }

    @Transactional
    public void delete(FuelNormFactorKind kind, Long id) {
        repository.delete(find(kind, id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(FuelNormFactorKind kind, List<Long> ids) {
        List<FuelNormFactor> found = repository.findAllById(ids).stream().filter(f -> f.getKind() == kind).toList();
        repository.deleteAll(found);
        return BulkDeleteResponse.builder().requestedCount(ids.size()).deletedCount(found.size()).build();
    }

    // ── kiểm tra + ghi ──────────────────────────────────────────────────────

    /**
     * Ghi các trường của dòng theo nhóm: cột không thuộc nhóm bị xoá trắng (không lưu dữ liệu thừa).
     * Nhóm theo mùa / theo hạng xe / theo cải tạo ben không được chồng lấn thời gian (cùng hạng xe với nhóm theo hạng xe) —
     * nếu không một tháng sẽ có hai hệ số; HS Than và BSNL cho phép nhiều dòng vì đã có thứ tự xét.
     */
    private void apply(FuelNormFactor e, FuelNormFactorRequest r, Long selfId) {
        FuelNormFactorKind kind = e.getKind();
        if (kind == FuelNormFactorKind.HSDML) {
            applyHsdml(e, r, selfId);
            return;
        }
        // Nhóm theo mùa chọn THÁNG trong năm (không có năm); các nhóm khác vẫn chọn khoảng thời gian MM/yyyy - MM/yyyy
        boolean season = kind == FuelNormFactorKind.SEASON;
        CoalCoefficientService.Period p = season ? null : CoalCoefficientService.parsePeriod(r.getPeriod());
        java.util.SortedSet<Integer> seasonMonths = season ? parseMonths(r.getMonths()) : null;
        if (r.getFactor() == null || r.getFactor().signum() < 0
                || (kind != FuelNormFactorKind.BSNL && r.getFactor().signum() == 0)) {
            throw new BadRequestException(kind == FuelNormFactorKind.BSNL
                    ? "Hệ số BSNL không được âm" : "Hệ số phải lớn hơn 0 (hệ số nhân vào định mức nhiên liệu)");
        }

        VehicleRank rank = null;
        if (kind == FuelNormFactorKind.VEHICLE_RANK) {
            if (r.getVehicleRankId() != null) {
                rank = vehicleRankRepository.findById(r.getVehicleRankId()).orElseThrow(
                        () -> new ResourceNotFoundException("Không tìm thấy hạng xe/máy với id: " + r.getVehicleRankId()));
            } else {
                // chọn theo MÃ hạng (ô chọn nhiều hạng trên giao diện): mỗi bản ghi chỉ một hạng
                List<String> codes = splitCodes(r.getVehicleRankName());
                if (codes.isEmpty()) throw new BadRequestException("Hạng xe/máy là bắt buộc");
                if (codes.size() > 1) throw new BadRequestException("Mỗi dòng đang sửa chỉ chọn một hạng xe/máy");
                rank = vehicleRankRepository.findByCode(codes.get(0)).orElseThrow(
                        () -> new ResourceNotFoundException("Không tìm thấy hạng xe/máy có mã: " + codes.get(0)));
            }
        }
        FuelBsnlType bsnlType = null;
        if (kind == FuelNormFactorKind.BSNL) {
            bsnlType = FuelBsnlType.fromLabel(r.getBsnlType());
            if (bsnlType == null) {
                throw new BadRequestException("Loại BSNL không hợp lệ: \"" + r.getBsnlType()
                        + "\" (Roda, Ngày mưa, Bổ túc, SC, BD, Khác, SPNT, Bùn)");
            }
            if (r.getRoundDigits() != null && (r.getRoundDigits() < 0 || r.getRoundDigits() > 6)) {
                throw new BadRequestException("Làm tròn phải từ 0 đến 6 chữ số thập phân");
            }
        }
        boolean convert = kind == FuelNormFactorKind.COAL_CONVERT;
        boolean usesConditions = kind == FuelNormFactorKind.COAL_CN_NK || kind == FuelNormFactorKind.BSNL || convert;
        FuelCoalCondition coalCondition = null;
        String areaGroup = null;
        String distanceOperator = null;
        java.math.BigDecimal distanceKm = null;
        if (kind == FuelNormFactorKind.COAL_CN_NK) {
            if (r.getAcceptanceProductId() == null) {
                throw new BadRequestException("SPNT/CN là bắt buộc");
            }
            if (blankToNull(r.getVehicleType()) == null) {
                throw new BadRequestException("Chủng loại xe là bắt buộc");
            }
            // Gộp 3 dạng thành một (2026-12-25): mọi điều kiện còn lại để trống = không xét, đã khai thì phải thoả TẤT CẢ
            if (blankToNull(r.getAreaGroup()) != null) {
                areaGroup = r.getAreaGroup().trim().toUpperCase(Locale.ROOT);
                if (!List.of("CS", "KC").contains(areaGroup)) {
                    throw new BadRequestException("Khu vực xúc chỉ nhận nhóm CS hoặc KC");
                }
            }
            if (r.getMaxDistanceKm() != null) {
                if (r.getMaxDistanceKm().signum() < 0) throw new BadRequestException("Cung độ toàn tuyến không được âm");
                distanceKm = r.getMaxDistanceKm();
                distanceOperator = normalizeOperator(r.getDistanceOperator());
            }
            coalCondition = blankToNull(r.getCargo()) != null || areaGroup != null ? FuelCoalCondition.AREA_CARGO_VEHICLE
                    : distanceKm != null ? FuelCoalCondition.DISTANCE_VEHICLE : FuelCoalCondition.VEHICLE;
        }

        if (season) {
            ensureNoSeasonMonthOverlap(seasonMonths, selfId);
        } else if (kind == FuelNormFactorKind.CAR_RENOVATION || kind == FuelNormFactorKind.VEHICLE_RANK) {
            ensureNoOverlap(kind, p, rank == null ? null : rank.getId(), selfId);
        }

        // Mùa không gắn năm: khoảng thời gian mở rộng toàn bộ (không dùng để lọc); các tháng nằm ở season_months
        e.setEffectiveFrom(season ? SEASON_FROM : p.from().atDay(1));
        e.setEffectiveTo(season ? SEASON_TO : p.to().atDay(1));
        e.setSeasonMonths(season ? joinMonths(seasonMonths) : null);
        e.setFactor(r.getFactor());
        e.setNote(r.getNote());
        e.setVehicleRank(rank);
        e.setAcceptanceProduct(kind == FuelNormFactorKind.COAL_CN_NK
                ? acceptanceProductRepository.findById(r.getAcceptanceProductId()).orElseThrow(
                        () -> new ResourceNotFoundException("Không tìm thấy SPNT/CN với id: " + r.getAcceptanceProductId()))
                : null);
        e.setBsnlType(bsnlType);
        // BSNL: mỗi loại chỉ có các trường phù hợp (xem FuelBsnlType.uses…); trường không thuộc loại đó bị xoá trắng
        boolean bsnl = kind == FuelNormFactorKind.BSNL;
        e.setVehicleType(usesConditions && !convert && (!bsnl || bsnlType.usesVehicleType()) ? blankToNull(r.getVehicleType()) : null);
        e.setVehicleCode(bsnl && bsnlType.usesVehicleCode() ? blankToNull(r.getVehicleCode()) : null);
        e.setCargo(usesConditions && (!bsnl || bsnlType.usesCargo()) ? blankToNull(r.getCargo()) : null);
        // HS Than: mỗi dạng điều kiện chỉ giữ trường của nó; thứ tự xét CHÍNH LÀ thứ tự các dạng (1 → 2 → 3)
        e.setCoalCondition(coalCondition);
        e.setAreaGroup(areaGroup);
        e.setMaxDistanceKm(distanceKm);
        e.setDistanceOperator(distanceOperator);
        if (coalCondition != null) {
            e.setCargo(blankToNull(r.getCargo()));
            // thứ tự xét: người dùng nhập thì theo đó; để trống thì như 3 dạng cũ (chỉ xe = 1, có khu vực/hàng = 2, có cung độ = 3)
            e.setPriority(r.getPriority() != null ? r.getPriority() : distanceKm != null ? 3 : coalCondition.getOrder());
        } else {
            Integer priority = null;
            if (usesConditions) {
                boolean keep = !bsnl || bsnlType.usesPriority();
                priority = keep && r.getPriority() != null ? r.getPriority() : Integer.valueOf(0);
            }
            e.setPriority(priority);
        }
        e.setRoundDigits(bsnl && bsnlType.usesRounding() ? r.getRoundDigits() : null);
    }

    private static final LocalDate SEASON_FROM = LocalDate.of(2000, 1, 1);
    private static final LocalDate SEASON_TO = LocalDate.of(2099, 12, 1);

    /** "6, 7;8" → {6,7,8}; bắt buộc có ít nhất một tháng, mỗi tháng 1..12. */
    static java.util.SortedSet<Integer> parseMonths(String text) {
        java.util.SortedSet<Integer> out = new java.util.TreeSet<>();
        for (String part : (text == null ? "" : text).split("[,;\\s]+")) {
            if (part.isBlank()) continue;
            int m;
            try {
                m = Integer.parseInt(part.trim());
            } catch (NumberFormatException ex) {
                throw new BadRequestException("Tháng không hợp lệ: \"" + part + "\" (chọn từ 1 đến 12)");
            }
            if (m < 1 || m > 12) throw new BadRequestException("Tháng không hợp lệ: " + m + " (chọn từ 1 đến 12)");
            out.add(m);
        }
        if (out.isEmpty()) throw new BadRequestException("Tháng là bắt buộc (chọn ít nhất một tháng)");
        return out;
    }

    static String joinMonths(java.util.Collection<Integer> months) {
        return months.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(", "));
    }

    /** Hai mùa không được cùng chứa một tháng — nếu không tháng đó có hai hệ số. */
    private void ensureNoSeasonMonthOverlap(java.util.SortedSet<Integer> months, Long selfId) {
        for (FuelNormFactor o : repository.findByKind(FuelNormFactorKind.SEASON)) {
            if (Objects.equals(o.getId(), selfId)) continue;
            java.util.Set<Integer> other = seasonMonthsOf(o);
            java.util.Set<Integer> common = new java.util.TreeSet<>(months);
            common.retainAll(other);
            if (!common.isEmpty()) {
                throw new BadRequestException("Tháng " + joinMonths(common) + " đã có trong dòng mùa khác (" + joinMonths(new java.util.TreeSet<>(other)) + ")");
            }
        }
    }

    /** Các tháng của một dòng mùa; dòng chưa chuyển (không có season_months) lấy theo khoảng thời gian cũ. */
    static java.util.SortedSet<Integer> seasonMonthsOf(FuelNormFactor e) {
        if (e.getSeasonMonths() != null && !e.getSeasonMonths().isBlank()) return parseMonths(e.getSeasonMonths());
        java.util.SortedSet<Integer> out = new java.util.TreeSet<>();
        for (YearMonth ym = YearMonth.from(e.getEffectiveFrom()), end = YearMonth.from(e.getEffectiveTo()); !ym.isAfter(end) && out.size() < 12; ym = ym.plusMonths(1)) {
            out.add(ym.getMonthValue());
        }
        return out;
    }

    private void ensureNoOverlap(FuelNormFactorKind kind, CoalCoefficientService.Period p, Long rankId, Long selfId) {
        LocalDate from = p.from().atDay(1);
        LocalDate to = p.to().atDay(1);
        repository.findByKind(kind).stream()
                .filter(o -> !Objects.equals(o.getId(), selfId))
                .filter(o -> kind != FuelNormFactorKind.VEHICLE_RANK
                        || (o.getVehicleRank() != null && Objects.equals(o.getVehicleRank().getId(), rankId)))
                .filter(o -> !o.getEffectiveFrom().isAfter(to) && !o.getEffectiveTo().isBefore(from))
                .findFirst()
                .ifPresent(o -> {
                    throw new BadRequestException("Thời gian " + CoalCoefficientService.format(p.from()) + " - "
                            + CoalCoefficientService.format(p.to()) + " chồng lấn với dòng đã có "
                            + CoalCoefficientService.format(YearMonth.from(o.getEffectiveFrom())) + " - "
                            + CoalCoefficientService.format(YearMonth.from(o.getEffectiveTo())));
                });
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    /** Dấu cung độ: < <= > >= (chấp nhận cả ≤ ≥); trống = "<" (dữ liệu cũ chỉ có "nhỏ hơn"). */
    static String normalizeOperator(String op) {
        String t = op == null ? "" : op.trim().replace("≤", "<=").replace("≥", ">=");
        if (t.isEmpty()) return "<";
        if (!List.of("<", "<=", ">", ">=").contains(t)) {
            throw new BadRequestException("Dấu cung độ không hợp lệ: \"" + op + "\" (<, <=, >, >=)");
        }
        return t;
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    private static String searchText(FuelNormFactorResponse r) {
        return String.join(" ",
                nz(r.getPeriod()), nz(r.getMonths()), nz(r.getBsnlType()), nz(r.getAcceptanceProductName()), nz(r.getVehicleRankName()), nz(r.getVehicleType()),
                nz(r.getVehicleCode()), nz(r.getCargo()), nz(r.getAreaGroup()), nz(r.getRankLetter()), nz(r.getClassification()), nz(r.getNote()))
                .toLowerCase(Locale.ROOT);
    }

    private static String nz(String v) {
        return v == null ? "" : v;
    }

    private FuelNormFactorResponse toResponse(FuelNormFactor e) {
        return FuelNormFactorResponse.builder()
                .id(e.getId())
                .period(e.getKind() == FuelNormFactorKind.SEASON ? null
                        : CoalCoefficientService.format(YearMonth.from(e.getEffectiveFrom())) + " - "
                        + CoalCoefficientService.format(YearMonth.from(e.getEffectiveTo())))
                .months(e.getKind() == FuelNormFactorKind.SEASON ? joinMonths(seasonMonthsOf(e)) : null)
                .bsnlType(e.getBsnlType() != null ? e.getBsnlType().getLabel() : null)
                .coalCondition(e.getCoalCondition() != null ? e.getCoalCondition().getLabel() : null)
                .acceptanceProductId(e.getAcceptanceProduct() != null ? e.getAcceptanceProduct().getId() : null)
                .acceptanceProductName(e.getAcceptanceProduct() != null ? e.getAcceptanceProduct().getName() : null)
                .vehicleRankId(e.getVehicleRank() != null ? e.getVehicleRank().getId() : null)
                .vehicleRankName(e.getVehicleRank() != null ? e.getVehicleRank().getCode() : null)
                .vehicleType(e.getVehicleType())
                .vehicleCode(e.getVehicleCode())
                .cargo(e.getCargo())
                .areaGroup(e.getAreaGroup())
                .maxDistanceKm(e.getMaxDistanceKm())
                .distanceOperator(e.getMaxDistanceKm() == null ? null : e.getDistanceOperator() == null ? "<" : e.getDistanceOperator())
                .priority(e.getPriority())
                .roundDigits(e.getRoundDigits())
                .factor(e.getFactor())
                .factorCs(e.getFactorCs())
                .classification(e.getClassification())
                .rankLetter(e.getRankLetter())
                .note(e.getNote())
                .createdAt(e.getCreatedAt())
                .updatedAt(e.getUpdatedAt())
                .build();
    }

    private FuelNormFactor find(FuelNormFactorKind kind, Long id) {
        FuelNormFactor f = repository.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy hệ số với id: " + id));
        if (f.getKind() != kind) {
            throw new ResourceNotFoundException("Không tìm thấy hệ số với id: " + id);
        }
        return f;
    }
}
