import { headingYear, NATION_LINES, ORG_LINES, placeLine, type HeadingInfo } from "@/lib/paperHeading";

/**
 * Đầu tờ báo cáo theo mẫu giấy Cao Sơn (lib/paperHeading.ts): Tập đoàn / Công ty / Đơn vị bên trái, Quốc hiệu / Tiêu ngữ / "Cửa Ông,
 * ngày …" bên phải (số hiệu mẫu ở trên), tiêu đề + kỳ ở giữa. Chữ Times New Roman, mực đen như tờ giấy.
 */
export function FormHeading({ unit, formCode, title, period, subtitle }: HeadingInfo) {
  return (
    <div className="text-black" style={{ fontFamily: "'Times New Roman', serif" }}>
      {formCode && <div className="text-right text-[13px] font-bold">{formCode}</div>}
      <div className="flex items-start justify-between gap-6 text-center text-[14px] leading-snug">
        <div>
          <div>{ORG_LINES[0]}</div>
          <div>{ORG_LINES[1]}</div>
          <div className="font-bold underline underline-offset-2">{ORG_LINES[2]}</div>
          {unit && <div className="font-bold">ĐƠN VỊ: {unit}</div>}
        </div>
        <div>
          <div className="font-bold">{NATION_LINES[0]}</div>
          <div className="font-bold underline underline-offset-2">{NATION_LINES[1]}</div>
          <div className="mt-2 italic">{placeLine(headingYear(period))}</div>
        </div>
      </div>
      <div className="my-4 text-center">
        <div className="text-lg font-bold uppercase">{title}</div>
        {period && <div className="font-bold">{period}</div>}
        {subtitle && <div className="italic">{subtitle}</div>}
      </div>
    </div>
  );
}
