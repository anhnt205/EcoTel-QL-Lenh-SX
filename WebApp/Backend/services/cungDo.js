// Chỉ tiêu "Cung độ" (bình quân, km) của Tổng quan / hộp Sản lượng (chủ dự án chọn 2026-12-06):
//   cung độ BQ = Σ Tkm / Σ tấn vận chuyển của các chuyến xe (cùng định nghĩa bảng Năng suất PXVT: Tkm ÷ tấn).
// Nhận 2 bản tổng hợp cùng dạng summariseVehicleOrdersAggFull (routes/analysic.routes.js) của chuyến xe — một cộng
// `totalProduction` (Tkm), một cộng `totalTonTransport` (tấn) — trả về cùng dạng với jobType 'CD'. Tỉ số tính trên tổng
// (không lấy trung bình các tỉ số); mẫu số 0 → 0.
const round2 = (x) => Math.round(x * 100) / 100;
const ratio = (num, den) => (den > 0 ? round2((num || 0) / den) : 0);

const shiftValue = (shifts, n) => ((shifts || []).find((s) => s.shift === n) || {}).production || 0;

function ratioDay(tkmDay, tonDay, date) {
  const tkm = tkmDay || { shifts: [], dayTotal: 0 };
  const ton = tonDay || { shifts: [], dayTotal: 0 };
  const shiftNos = [...new Set([...(tkm.shifts || []), ...(ton.shifts || [])].map((s) => s.shift).filter(Boolean))].sort();
  return {
    date: tkm.date || ton.date || date,
    shifts: shiftNos.map((n) => ({ shift: n, production: ratio(shiftValue(tkm.shifts, n), shiftValue(ton.shifts, n)) })),
    dayTotal: ratio(tkm.dayTotal, ton.dayTotal),
  };
}

function cungDoSummary(tkmSummary, tonSummary) {
  const tkm = tkmSummary || {};
  const ton = tonSummary || {};
  const tonByDate = new Map((ton.productionByDay || []).map((d) => [d.date, d]));
  const tkmByDate = new Map((tkm.productionByDay || []).map((d) => [d.date, d]));
  const dates = [...new Set([...tkmByDate.keys(), ...tonByDate.keys()])].sort();
  const tonByDevice = new Map((ton.deviceProductions || []).map((d) => [String(d.deviceId), d]));
  return {
    jobType: 'CD',
    productionByDay: dates.map((date) => ratioDay(tkmByDate.get(date), tonByDate.get(date), date)),
    cumulativeTotal: ratio(tkm.cumulativeTotal, ton.cumulativeTotal),
    selectedDay: ratioDay(tkm.selectedDay, ton.selectedDay, (tkm.selectedDay || ton.selectedDay || {}).date),
    deviceProductions: (tkm.deviceProductions || []).map((d) => ({
      deviceId: d.deviceId,
      code: d.code,
      totalProduction: ratio(d.totalProduction, (tonByDevice.get(String(d.deviceId)) || {}).totalProduction),
    })),
  };
}

module.exports = { cungDoSummary, ratio };
