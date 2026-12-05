import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FlatErrorPanel, jumpToRowEl, useFlatRowErrors } from "@/modules/dataentry/components/FlatRowErrors";
import type { RowErrors } from "@/modules/dataentry/shared/flatRowErrors";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import DepartmentService from "@/modules/departments/services/departmentService";
import { refLabel } from "@/modules/catalog/design/refLookup";
import PositionService from "./services/positionService";
import type { Position, PositionPermissionItem } from "@/types";
import {
  PermissionMatrixTable,
  emptyPermissionItem,
  type PermissionAction,
} from "@/components/permissions/PermissionMatrixTable";

interface Props {
  open: boolean;
  editing: Position | null;
  onClose: () => void;
  onSaved: () => void;
}

type PermissionMap = Record<string, PositionPermissionItem>;

// 2026-12-05 (chủ dự án: "làm tất cả các UI tạo mới luôn nếu có vấn đề"): lỗi theo TRƯỜNG báo theo mẫu chung của bảng nhập
// liệu — ô lỗi nền hồng nhạt + viền mảnh (không nháy), danh sách nhỏ "Tên trường: lỗi"; trường bắt buộc để trống chỉ báo khi bấm Lưu.
const fieldErr = (key: string, label: string, msg: string, missing: boolean): RowErrors => ({
  id: key,
  n: 0,
  where: "",
  label,
  problems: [{ keys: [key], msg, missing }],
});

export function PositionFormModal({ open, editing, onClose, onSaved }: Props) {
  const isEdit = editing !== null;
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [departmentId, setDepartmentId] = useState<string>("");
  const [permissionMap, setPermissionMap] = useState<PermissionMap>({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const rowErrors = useFlatRowErrors();

  const { data: departmentsPage } = useQuery({
    queryKey: ["departments-for-position-select"],
    queryFn: () => DepartmentService.getAll({ page: 0, size: 100, sort: "name,ASC" }),
    enabled: open,
    staleTime: 60 * 1000,
  });
  const departments = departmentsPage?.content ?? [];
  const selectedDepartment = departments.find((d) => String(d.id) === departmentId);
  const allowedResources = useMemo(
    () => new Set(selectedDepartment?.allowedResources ?? []),
    [selectedDepartment],
  );

  useEffect(() => {
    if (!open) return;
    setCode(editing?.code ?? "");
    setName(editing?.name ?? "");
    setDescription(editing?.description ?? "");
    setDepartmentId(editing?.departmentId ? String(editing.departmentId) : "");
    const map: PermissionMap = {};
    (editing?.permissions ?? []).forEach((p) => {
      map[p.resource] = p;
    });
    setPermissionMap(map);
    rowErrors.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing]);

  // Quy tắc giữ nguyên như cũ: bắt buộc Mã + Tên chức vụ + Phòng ban.
  const validate = (): RowErrors[] => {
    const errs: RowErrors[] = [];
    if (!code.trim()) errs.push(fieldErr("code", "Mã chức vụ", "chưa nhập", true));
    if (!name.trim()) errs.push(fieldErr("name", "Tên chức vụ", "chưa nhập", true));
    if (!departmentId) errs.push(fieldErr("departmentId", "Phòng ban", "chưa chọn", true));
    return errs;
  };
  // sau lần bấm Lưu đầu: sửa xong trường nào hết đỏ trường đó
  useEffect(() => {
    if (open) rowErrors.live(validate());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, name, departmentId]);
  // khung bọc ô nhập: "flex" để không hở dòng dưới ô; ô chọn dùng "w-fit" cho viền ôm sát ô
  const errBox = (key: string, layout = "flex") => {
    const ep = rowErrors.cellProps(key, key);
    return { ...ep, "data-row-id": key, className: `${layout} rounded-md ${ep.className}`.trim() };
  };

  // Đổi phòng ban thì bỏ luôn các quyền đã tick cho resource KHÔNG còn nằm
  // trong tập chức năng phòng ban mới cho phép — tránh gửi lên quyền vượt
  // trần, backend sẽ từ chối nếu không lọc trước ở đây.
  const handleDepartmentChange = (value: string) => {
    setDepartmentId(value);
    const dept = departments.find((d) => String(d.id) === value);
    const allowed = new Set(dept?.allowedResources ?? []);
    setPermissionMap((prev) => {
      const next: PermissionMap = {};
      Object.entries(prev).forEach(([resource, perm]) => {
        if (allowed.has(resource)) next[resource] = perm;
      });
      return next;
    });
  };

  const toggleAction = (resource: string, action: PermissionAction, checked: boolean) => {
    setPermissionMap((prev) => {
      const current = prev[resource] ?? emptyPermissionItem(resource);
      return { ...prev, [resource]: { ...current, [action]: checked } };
    });
  };

  const permissionsList = useMemo(
    () => Object.values(permissionMap).filter((p) => p.c || p.r || p.u || p.d || p.a),
    [permissionMap],
  );

  const handleSubmit = async () => {
    const errs = validate();
    rowErrors.submit(errs);
    if (errs.length) return;
    setSaving(true);
    try {
      const payload = {
        code: code.trim(),
        name: name.trim(),
        description: description.trim() || undefined,
        departmentId: Number(departmentId),
        permissions: permissionsList,
      };
      if (isEdit && editing?.id) {
        await PositionService.update(editing.id, payload);
        toast.success("Đã cập nhật chức vụ");
      } else {
        await PositionService.create(payload);
        toast.success("Đã thêm chức vụ");
      }
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Lưu chức vụ thất bại");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        ref={formRef}
        className="max-w-3xl"
        windowTitle={isEdit ? `Sửa chức vụ — ${editing?.name}` : "Thêm chức vụ"}
      >
        <DialogHeader>
          <DialogTitle>{isEdit ? "Sửa chức vụ" : "Thêm chức vụ"}</DialogTitle>
          <DialogDescription>
            Chỉ được set quyền trong đúng tập chức năng mà Phòng ban chủ quản đã cho phép.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="pos-code">Mã chức vụ *</Label>
            <div {...errBox("code")}>
              <Input id="pos-code" value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pos-name">Tên chức vụ *</Label>
            <div {...errBox("name")}>
              <Input id="pos-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Phòng ban *</Label>
            <div {...errBox("departmentId", "w-fit")}>
              <Select value={departmentId} onValueChange={handleDepartmentChange}>
                <SelectTrigger>
                  {/* 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã"): danh sách "mã - tên", ô hiện mã */}
                  <SelectValue placeholder="Chọn phòng ban…">{selectedDepartment ? selectedDepartment.code || selectedDepartment.name : undefined}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {departments.map((d) => (
                    <SelectItem key={d.id} value={String(d.id)}>
                      {refLabel(d.code, d.name)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pos-desc">Mô tả</Label>
            <Input id="pos-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Phân quyền theo chức năng</Label>
          {!departmentId ? (
            <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
              Chọn Phòng ban trước để hiện danh sách chức năng có thể phân quyền.
            </p>
          ) : (
            <PermissionMatrixTable
              allowedResources={allowedResources}
              permissionMap={permissionMap}
              onToggle={toggleAction}
              emptyMessage="Phòng ban này chưa được cho phép dùng chức năng nào — vào Danh mục Phòng ban để tick trước."
            />
          )}
        </div>

        <FlatErrorPanel errors={rowErrors} onJump={(id) => jumpToRowEl(formRef.current, id)} />

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Hủy bỏ
          </Button>
          <Button onClick={handleSubmit} disabled={saving}>
            {saving ? "Đang lưu…" : "Lưu"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
