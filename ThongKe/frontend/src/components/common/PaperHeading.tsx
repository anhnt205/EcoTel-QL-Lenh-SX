import { headingYear, NATION_LINES, ORG_LINES, placeLine, type HeadingInfo } from "@/lib/paperHeading";

/**
 * Đầu tờ báo cáo theo mẫu giấy Cao Sơn (lib/paperHeading.ts): Tập đoàn / Công ty / Đơn vị bên trái, Quốc hiệu / Tiêu ngữ / "Cửa Ông,
 * ngày …" bên phải (số hiệu mẫu ở trên), tiêu đề + kỳ ở giữa. Chữ Times New Roman, mực đen như tờ giấy. Cỡ chữ theo PT (đơn vị pt như giấy in):
 * Công ty 14, Đơn vị 12, Quốc hiệu 16, Tiêu ngữ 14, tiêu đề 16, kỳ (nội dung) 14, dòng kèm theo 12, còn lại 12.
 */
export function FormHeading({ unit, formCode, title, period, subtitle }: HeadingInfo) {
  return (
    <div className="text-black" style={{ fontFamily: "'Times New Roman', serif" }}>
      {formCode && <div className="text-right text-[12pt] font-bold">{formCode}</div>}
      <div className="flex items-start justify-between gap-6 text-center text-[12pt] leading-snug">
        <div>
          <div>{ORG_LINES[0]}</div>
          <div>{ORG_LINES[1]}</div>
          <div className="text-[14pt] font-bold underline underline-offset-2">{ORG_LINES[2]}</div>
          {unit && <div className="text-[12pt] font-bold">ĐƠN VỊ: {unit}</div>}
        </div>
        <div>
          <div className="text-[16pt] font-bold">{NATION_LINES[0]}</div>
          <div className="text-[14pt] font-bold underline underline-offset-2">{NATION_LINES[1]}</div>
          <div className="mt-2 text-[12pt] italic">{placeLine(headingYear(period))}</div>
        </div>
      </div>
      <div className="my-4 text-center">
        <div className="text-[16pt] font-bold uppercase">{title}</div>
        {period && <div className="text-[14pt] font-bold">{period}</div>}
        {subtitle && <div className="text-[12pt] italic">{subtitle}</div>}
      </div>
    </div>
  );
}
