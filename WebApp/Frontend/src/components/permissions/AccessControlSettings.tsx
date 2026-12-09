import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  LinearProgress,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import AccessControlService, { AccessDepartment, AccessUser } from "../../services/accessControlService";
import OfficialPositionService from "../../services/officialPositionService";
import { DATA_SCOPE_OPTIONS, DataScope, PermRow } from "../../permissions/access";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "../Alert";
import ModuleChecklist from "./ModuleChecklist";
import PermissionMatrix from "./PermissionMatrix";

// Cài đặt hệ thống -> Phân quyền (chỉ admin). Ba cấp (2026-11-30: cấp 2 theo CHỨC VỤ; thêm tab Tài khoản = cấp 3):
//   Tab "Phòng ban": chọn các chức năng (menu) phòng ban được xem + chọn các chức vụ thuộc phòng ban (chọn nhiều).
//   Tab "Chức vụ":   chọn một chức vụ -> hiện các phòng ban đã chọn chức vụ đó, mỗi phòng ban một bảng tick
//                    Thêm / Xem / Sửa / Xoá theo từng chức năng của phòng ban.
// Cán bộ chọn phòng ban + chức vụ khi tạo tài khoản sẽ tự ăn theo quyền của cặp (phòng ban, chức vụ) đó.

const OVERVIEW_KEY = ["access-overview"];

interface NamedItem {
  _id: string;
  name: string;
  sub?: string;
  badge?: string;
}

/** Cột trái: danh sách có ô tìm kiếm để chọn phòng ban / chức vụ. */
const PickList = ({
  items,
  selectedId,
  onSelect,
  placeholder,
}: {
  items: NamedItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  placeholder: string;
}) => {
  const [q, setQ] = useState("");
  const shown = items.filter((i) => `${i.name} ${i.sub || ""}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Paper variant="outlined" sx={{ width: { xs: "100%", md: 300 }, flex: "none", display: "flex", flexDirection: "column" }}>
      <TextField
        size="small"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        sx={{ m: 1 }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
        }}
      />
      <List dense sx={{ overflow: "auto", maxHeight: { xs: 220, md: "calc(100vh - 290px)" }, pt: 0 }}>
        {shown.map((i) => (
          <ListItemButton key={i._id} selected={i._id === selectedId} onClick={() => onSelect(i._id)}>
            <ListItemText
              primary={i.name}
              secondary={i.sub}
              primaryTypographyProps={{ fontWeight: i._id === selectedId ? 700 : 500, noWrap: true }}
              secondaryTypographyProps={{ noWrap: true }}
            />
            {i.badge && <Chip size="small" label={i.badge} sx={{ ml: 1 }} />}
          </ListItemButton>
        ))}
        {shown.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ p: 2 }}>
            Không có mục nào.
          </Typography>
        )}
      </List>
    </Paper>
  );
};

/**
 * Hộp chọn nguồn để SAO CHÉP phân quyền (2026-12-08, chủ dự án: "thêm tính năng copy phân quyền giữa các phòng ban và các
 * chức vụ").
 */
const CopyFromDialog = ({
  open,
  title,
  note,
  options,
  onClose,
  onPick,
  busy,
}: {
  open: boolean;
  title: string;
  note: React.ReactNode;
  options: { id: string; label: string; sub?: string }[];
  onClose: () => void;
  onPick: (id: string) => void;
  busy?: boolean;
}) => {
  const [picked, setPicked] = useState<{ id: string; label: string; sub?: string } | null>(null);
  useEffect(() => {
    if (open) setPicked(null);
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>{title}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {note}
        </Typography>
        <Autocomplete
          options={options}
          value={picked}
          onChange={(_, v) => setPicked(v)}
          getOptionLabel={(o) => (o.sub ? `${o.label} — ${o.sub}` : o.label)}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          noOptionsText="Không có nguồn nào để sao chép"
          renderInput={(params) => <TextField {...params} size="small" autoFocus placeholder="Chọn nguồn…" />}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Huỷ</Button>
        <Button variant="contained" disabled={!picked || busy} onClick={() => picked && onPick(picked.id)}>
          Sao chép
        </Button>
      </DialogActions>
    </Dialog>
  );
};

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const sameModules = (a: string[] | null, b: string[] | null) =>
  a === null || b === null ? a === b : sameSet(a, b);

// ───────────────────────── Tab 1: Phòng ban ─────────────────────────
const DepartmentTab = ({
  departments,
  positions,
}: {
  departments: AccessDepartment[];
  positions: { _id: string; name: string }[];
}) => {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(departments[0]?._id ?? null);
  const dept = departments.find((d) => d._id === selectedId) ?? null;

  const [modules, setModules] = useState<string[] | null>(null);
  const [positionIds, setPositionIds] = useState<string[]>([]);
  const [dataScope, setDataScope] = useState<DataScope | null>(null);

  // nạp lại bản nháp khi đổi phòng ban hoặc sau khi lưu (dữ liệu máy chủ đổi)
  const serverKey = dept ? JSON.stringify([dept._id, dept.allowedModules, dept.dataScope, dept.positions.map((p) => p.position)]) : "";
  useEffect(() => {
    if (!dept) return;
    setModules(dept.allowedModules);
    setPositionIds(dept.positions.map((p) => p.position));
    setDataScope(dept.dataScope ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);

  const dirty =
    !!dept &&
    (!sameModules(modules, dept.allowedModules) ||
      !sameSet(positionIds, dept.positions.map((p) => p.position)) ||
      dataScope !== (dept.dataScope ?? null));

  const save = useMutation({
    mutationFn: () => AccessControlService.saveDepartment(dept!._id, { allowedModules: modules, positionIds, dataScope }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      showSuccessAlert("Đã lưu phân quyền phòng ban");
    },
    onError: (e: any) => showErrorAlert(e?.response?.data?.message || e?.message || "Lưu thất bại"),
  });

  const confirmSave = async () => {
    if (!dept) return;
    const removed = dept.positions.filter((p) => !positionIds.includes(p.position) && p.configured).length;
    if (removed > 0) {
      const r = await showConfirmAlert(
        `Bỏ ${removed} chức vụ đã được phân quyền khỏi phòng ban "${dept.name}"? Quyền đã tick của các chức vụ này ở phòng ban này sẽ mất.`,
      );
      if (!r.isConfirmed) return;
    }
    save.mutate();
  };

  // Sao chép phân quyền từ phòng ban khác (2026-12-08)
  const [copyOpen, setCopyOpen] = useState(false);
  const copy = useMutation({
    mutationFn: (sourceId: string) => AccessControlService.copyDepartment(dept!._id, sourceId),
    onSuccess: (_, sourceId) => {
      setCopyOpen(false);
      queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      const src = departments.find((d) => d._id === sourceId);
      showSuccessAlert(`Đã sao chép phân quyền của "${src?.name ?? "phòng ban nguồn"}" sang "${dept?.name}"`);
    },
    onError: (e: any) => showErrorAlert(e?.response?.data?.message || e?.message || "Sao chép thất bại"),
  });
  const onCopy = async (sourceId: string) => {
    const src = departments.find((d) => d._id === sourceId);
    const r = await showConfirmAlert(
      `Thay TOÀN BỘ phân quyền của "${dept?.name}" bằng của "${src?.name}" (chức năng được xem, chức vụ, quyền đã tick và phạm vi dữ liệu)?`,
    );
    if (r.isConfirmed) copy.mutate(sourceId);
  };

  const posById = useMemo(() => Object.fromEntries(positions.map((p) => [p._id, p])), [positions]);
  const selectedPositions = positionIds.map((id) => posById[id]).filter(Boolean);
  const unconfigured = dept ? dept.positions.filter((p) => positionIds.includes(p.position) && !p.configured).length : 0;

  const items: NamedItem[] = departments.map((d) => ({
    _id: d._id,
    name: d.name,
    sub: d.code,
    badge: d.positions.length ? `${d.positions.length} chức vụ` : undefined,
  }));

  return (
    <Box sx={{ display: "flex", gap: 2, flexDirection: { xs: "column", md: "row" }, alignItems: "stretch" }}>
      <PickList items={items} selectedId={selectedId} onSelect={setSelectedId} placeholder="Tìm phòng ban…" />
      <Paper variant="outlined" sx={{ flex: 1, minWidth: 0, p: 2 }}>
        {!dept ? (
          <Typography color="text.secondary">Chưa có phòng ban nào. Hãy tạo phòng ban ở Danh mục → Phòng ban.</Typography>
        ) : (
          <>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
              <Typography variant="h6" fontWeight={700} sx={{ flex: 1 }}>
                {dept.name} <Typography component="span" color="text.secondary">({dept.code})</Typography>
              </Typography>
              {dirty && <Chip size="small" color="warning" label="Chưa lưu" />}
              <Button variant="outlined" startIcon={<ContentCopyIcon />} disabled={copy.isPending} onClick={() => setCopyOpen(true)}>
                Sao chép từ phòng ban…
              </Button>
              <Button variant="contained" disabled={!dirty || save.isPending} onClick={confirmSave}>
                Lưu phòng ban
              </Button>
            </Box>
            <CopyFromDialog
              open={copyOpen}
              title={`Sao chép phân quyền sang "${dept.name}"`}
              note={
                <>
                  Phòng ban <b>{dept.name}</b> sẽ nhận y hệt phân quyền của phòng ban được chọn: chức năng được xem, các chức vụ, quyền
                  Thêm/Xem/Sửa/Xoá và Phạm vi dữ liệu của từng chức vụ. Cấu hình hiện tại của {dept.name} bị thay hẳn.
                </>
              }
              options={departments
                .filter((d) => d._id !== dept._id)
                .map((d) => ({ id: d._id, label: d.name, sub: `${d.code} · ${d.positions.filter((p) => p.configured).length} chức vụ đã phân quyền` }))}
              onClose={() => setCopyOpen(false)}
              onPick={onCopy}
              busy={copy.isPending}
            />

            <Typography fontWeight={700} sx={{ mt: 2 }}>
              1. Chức năng phòng ban được xem
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Chính là các mục menu mà người thuộc phòng ban nhìn thấy và thao tác được.
            </Typography>
            <ModuleChecklist value={modules} onChange={setModules} />

            <Typography fontWeight={700} sx={{ mt: 3, mb: 1 }}>
              2. Chức vụ thuộc phòng ban
            </Typography>
            <Autocomplete
              multiple
              disableCloseOnSelect
              options={positions}
              value={selectedPositions}
              getOptionLabel={(o) => o.name}
              isOptionEqualToValue={(a, b) => a._id === b._id}
              onChange={(_, v) => setPositionIds(v.map((x) => x._id))}
              noOptionsText="Chưa có chức vụ nào — tạo ở Danh mục → Chức vụ"
              renderInput={(params) => <TextField {...params} size="small" placeholder="Chọn các chức vụ (chọn nhiều)" />}
            />
            {unconfigured > 0 && (
              <Alert severity="info" sx={{ mt: 1.5 }}>
                {unconfigured} chức vụ đã chọn nhưng chưa tick quyền — sang tab <b>Chức vụ</b> để chỉnh Thêm/Xem/Sửa/Xoá.
                Trong lúc đó cán bộ ở chức vụ này vẫn theo quyền vai trò cũ.
              </Alert>
            )}

            <Typography fontWeight={700} sx={{ mt: 3 }}>
              3. Phạm vi dữ liệu của phòng ban
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              Người trong phòng ban được XEM chuyến của ai (Nhập liệu, Đối chiếu, Báo chuyến). Chức vụ hoặc tài khoản đã chọn riêng
              ở bảng quyền thì theo lựa chọn riêng đó.
            </Typography>
            <TextField
              select
              size="small"
              sx={{ minWidth: 320 }}
              SelectProps={{ native: true }}
              inputProps={{ "aria-label": "Phạm vi dữ liệu của phòng ban" }}
              value={dataScope ?? ""}
              onChange={(e) => setDataScope((e.target.value || null) as DataScope | null)}
            >
              <option value="">Theo vai trò (Nhân viên: đơn vị mình, vai trò khác: toàn bộ)</option>
              {DATA_SCOPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </TextField>
          </>
        )}
      </Paper>
    </Box>
  );
};

// ───────────────────────── Tab 2: Chức vụ ─────────────────────────
/** Một phòng ban của chức vụ: bảng tick C/R/U/D theo các chức năng phòng ban được xem. */
const PositionInDepartment = ({
  dept,
  positionId,
  positionName,
  departments,
  posName,
}: {
  dept: AccessDepartment;
  positionId: string;
  positionName: string;
  departments: AccessDepartment[];
  posName: Record<string, string>;
}) => {
  const queryClient = useQueryClient();
  const grant = dept.positions.find((p) => p.position === positionId)!;
  const [rows, setRows] = useState<PermRow[]>(grant.permissions ?? []);

  // Sao chép quyền từ một chức vụ (ở phòng ban bất kỳ) vào bản nháp — xem lại rồi bấm Lưu (2026-12-08)
  const [copyOpen, setCopyOpen] = useState(false);
  const copySources = departments.flatMap((d) =>
    d.positions
      .filter((p) => p.configured && !(d._id === dept._id && p.position === positionId))
      .map((p) => ({ id: `${d._id}|${p.position}`, label: posName[p.position] ?? "?", sub: d.name, rows: p.permissions ?? [] })),
  );
  const onCopy = (id: string) => {
    const src = copySources.find((s) => s.id === id);
    if (!src) return;
    const allowed = dept.allowedModules;
    const next = src.rows.filter((r) => !Array.isArray(allowed) || allowed.includes(r.module)).map((r) => ({ ...r }));
    const dropped = src.rows.length - next.length;
    setRows(next);
    setCopyOpen(false);
    showSuccessAlert(
      `Đã chép quyền của "${src.label}" (${src.sub}) vào bản nháp${dropped ? ` — bỏ ${dropped} chức năng ${dept.name} không được xem` : ""}. Bấm Lưu để áp dụng.`,
    );
  };

  const serverKey = JSON.stringify([dept.allowedModules, grant.permissions]);
  useEffect(() => {
    setRows(grant.permissions ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);

  const dirty = JSON.stringify(sortRows(rows)) !== JSON.stringify(sortRows(grant.permissions ?? []));

  const save = useMutation({
    mutationFn: () => AccessControlService.savePositionPermissions(dept._id, positionId, rows),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      showSuccessAlert(`Đã lưu quyền của "${positionName}" ở ${dept.name}`);
    },
    onError: (e: any) => showErrorAlert(e?.response?.data?.message || e?.message || "Lưu thất bại"),
  });

  const onSave = async () => {
    if (rows.length === 0) {
      const r = await showConfirmAlert(
        `Lưu KHÔNG có quyền nào? Cán bộ "${positionName}" ở ${dept.name} sẽ không thấy chức năng nào (không còn theo vai trò cũ).`,
      );
      if (!r.isConfirmed) return;
    }
    save.mutate();
  };

  const noModules = Array.isArray(dept.allowedModules) && dept.allowedModules.length === 0;

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap", mb: 1 }}>
        <Typography fontWeight={700} sx={{ flex: 1 }}>
          Phòng ban: {dept.name}
        </Typography>
        <Chip
          size="small"
          color={grant.configured ? "success" : "default"}
          label={grant.configured ? "Đã phân quyền" : "Chưa phân quyền (theo vai trò cũ)"}
        />
        {dirty && <Chip size="small" color="warning" label="Chưa lưu" />}
        <Button size="small" startIcon={<ContentCopyIcon fontSize="small" />} disabled={noModules} onClick={() => setCopyOpen(true)}>
          Sao chép từ…
        </Button>
        <Button size="small" disabled={!dirty} onClick={() => setRows(grant.permissions ?? [])}>
          Hoàn tác
        </Button>
        <Button size="small" variant="contained" disabled={(!dirty && grant.configured) || save.isPending || noModules} onClick={onSave}>
          Lưu
        </Button>
      </Box>
      {noModules ? (
        <Alert severity="warning">Phòng ban này chưa được chọn chức năng nào — chọn ở tab Phòng ban trước.</Alert>
      ) : (
        <PermissionMatrix value={rows} onChange={setRows} allowedKeys={dept.allowedModules} maxHeight={460} />
      )}
      <CopyFromDialog
        open={copyOpen}
        title={`Sao chép quyền cho "${positionName}" ở ${dept.name}`}
        note={
          <>
            Chép quyền Thêm/Xem/Sửa/Xoá và Phạm vi dữ liệu của một chức vụ khác (ở phòng ban bất kỳ) vào bảng bên dưới. Chức năng mà{" "}
            {dept.name} không được xem sẽ bị bỏ. Xem lại rồi bấm <b>Lưu</b>.
          </>
        }
        options={copySources}
        onClose={() => setCopyOpen(false)}
        onPick={onCopy}
      />
    </Paper>
  );
};

const sortRows = (rows: PermRow[]) => [...rows].sort((a, b) => a.module.localeCompare(b.module));

const PositionTab = ({
  departments,
  positions,
}: {
  departments: AccessDepartment[];
  positions: { _id: string; name: string }[];
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(positions[0]?._id ?? null);
  const position = positions.find((p) => p._id === selectedId) ?? null;

  const deptsOf = (positionId: string) => departments.filter((d) => d.positions.some((p) => p.position === positionId));
  const posName = useMemo(() => Object.fromEntries(positions.map((p) => [p._id, p.name])), [positions]);
  const items: NamedItem[] = positions.map((p) => {
    const n = deptsOf(p._id).length;
    return { _id: p._id, name: p.name, badge: n ? `${n} phòng ban` : undefined };
  });
  const mine = position ? deptsOf(position._id) : [];

  return (
    <Box sx={{ display: "flex", gap: 2, flexDirection: { xs: "column", md: "row" }, alignItems: "stretch" }}>
      <PickList items={items} selectedId={selectedId} onSelect={setSelectedId} placeholder="Tìm chức vụ…" />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {!position ? (
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography color="text.secondary">Chưa có chức vụ nào. Hãy tạo ở Danh mục → Chức vụ.</Typography>
          </Paper>
        ) : (
          <>
            <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>
              {position.name}
            </Typography>
            {mine.length === 0 ? (
              <Alert severity="info">
                Chức vụ này chưa được phòng ban nào chọn. Sang tab <b>Phòng ban</b>, chọn phòng ban rồi thêm chức vụ này vào
                danh sách chức vụ của phòng ban.
              </Alert>
            ) : (
              <>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                  Chức vụ này đang được {mine.length} phòng ban chọn. Mỗi phòng ban tick quyền riêng; chỉ hiện các chức năng phòng
                  ban đó được xem.
                </Typography>
                {mine.map((d) => (
                  <PositionInDepartment
                    key={d._id}
                    dept={d}
                    positionId={position._id}
                    positionName={position.name}
                    departments={departments}
                    posName={posName}
                  />
                ))}
              </>
            )}
          </>
        )}
      </Box>
    </Box>
  );
};

// ───────────────────────── Tab 3: Tài khoản ─────────────────────────
/** Chi tiết 1 tài khoản: theo chức vụ (xem) hoặc quyền riêng (tick được). */
const AccountDetail = ({
  dept,
  account,
  positionName,
}: {
  dept: AccessDepartment;
  account: AccessUser;
  positionName: string | null;
}) => {
  const queryClient = useQueryClient();
  const grant = account.officialPosition ? dept.positions.find((p) => p.position === account.officialPosition) : undefined;
  const positionRows = grant?.permissions ?? null;
  // bản nháp: đang ở chế độ quyền riêng (đã lưu hoặc vừa bật) + các ô tick
  const [custom, setCustom] = useState(account.customPermissions);
  const [rows, setRows] = useState<PermRow[]>(account.permissions ?? positionRows ?? []);

  const serverKey = JSON.stringify([account._id, account.customPermissions, account.permissions, positionRows]);
  useEffect(() => {
    setCustom(account.customPermissions);
    setRows(account.permissions ?? positionRows ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);

  const usersKey = ["access-users", dept._id];
  const save = useMutation({
    mutationFn: () => AccessControlService.saveUserPermissions(account._id, rows),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: usersKey });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert(`Đã lưu quyền riêng của "${account.fullName}"`);
    },
    onError: (e: any) => showErrorAlert(e?.response?.data?.message || e?.message || "Lưu thất bại"),
  });
  const clear = useMutation({
    mutationFn: () => AccessControlService.clearUserPermissions(account._id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: usersKey });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      showSuccessAlert(`"${account.fullName}" đã quay về theo quyền của chức vụ`);
    },
    onError: (e: any) => showErrorAlert(e?.response?.data?.message || e?.message || "Thất bại"),
  });

  const onClear = async () => {
    if (!account.customPermissions) {
      setCustom(false);
      return;
    }
    const r = await showConfirmAlert(`Bỏ quyền riêng của "${account.fullName}"? Tài khoản sẽ ăn theo quyền của chức vụ.`);
    if (r.isConfirmed) clear.mutate();
  };

  const dirty =
    custom !== account.customPermissions ||
    (custom && JSON.stringify(sortRows(rows)) !== JSON.stringify(sortRows(account.permissions ?? [])));
  const noModules = Array.isArray(dept.allowedModules) && dept.allowedModules.length === 0;
  const isAdmin = account.role === "admin";

  let sourceNote: React.ReactNode;
  if (isAdmin) sourceNote = <Alert severity="info">Quản trị viên luôn toàn quyền — không cần phân quyền.</Alert>;
  else if (custom) sourceNote = null;
  else if (!account.officialPosition)
    sourceNote = (
      <Alert severity="warning">
        Chức danh của tài khoản ({account.positionName || "chưa chọn chức danh"}) chưa thuộc chức vụ nào — thêm chức danh vào chức vụ ở Danh mục → Chức vụ. Trong lúc đó tài khoản theo quyền vai trò cũ (hoặc
        đặt quyền riêng bên dưới).
      </Alert>
    );
  else if (!grant)
    sourceNote = (
      <Alert severity="warning">
        Phòng ban chưa chọn chức vụ "{positionName}" (tab Phòng ban) — tài khoản đang theo quyền vai trò cũ.
      </Alert>
    );
  else if (!grant.configured)
    sourceNote = (
      <Alert severity="warning">Chức vụ "{positionName}" chưa được tick quyền (tab Chức vụ) — tài khoản đang theo quyền vai trò cũ.</Alert>
    );
  else
    sourceNote = (
      <Alert severity="success">
        Đang ăn theo quyền của chức vụ "{positionName}" ở {dept.name}. Bật <b>Quyền riêng</b> nếu tài khoản này cần thao tác khác.
      </Alert>
    );

  return (
    <Paper variant="outlined" sx={{ flex: 1, minWidth: 0, p: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
        <Typography variant="h6" fontWeight={700} sx={{ flex: 1 }}>
          {account.fullName}{" "}
          <Typography component="span" color="text.secondary">
            ({account.username}
            {positionName ? ` · ${positionName}` : ""})
          </Typography>
        </Typography>
        {custom && <Chip size="small" color="secondary" label="Quyền riêng" />}
        {dirty && <Chip size="small" color="warning" label="Chưa lưu" />}
        {!isAdmin && !custom && (
          <Button
            variant="outlined"
            disabled={noModules}
            onClick={() => {
              setRows(positionRows ?? []);
              setCustom(true);
            }}
          >
            Quyền riêng
          </Button>
        )}
        {!isAdmin && custom && (
          <>
            <Button disabled={clear.isPending} onClick={onClear}>
              Theo chức vụ
            </Button>
            <Button variant="contained" disabled={!dirty || save.isPending || noModules} onClick={() => save.mutate()}>
              Lưu
            </Button>
          </>
        )}
      </Box>
      <Box sx={{ mt: 1.5 }}>{sourceNote}</Box>
      {!isAdmin &&
        (noModules ? (
          <Alert severity="warning" sx={{ mt: 1.5 }}>
            Phòng ban này chưa được chọn chức năng nào — chọn ở tab Phòng ban trước.
          </Alert>
        ) : custom ? (
          <>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, mb: 1 }}>
              Quyền riêng thay hẳn quyền của chức vụ cho riêng tài khoản này (vẫn trong các chức năng phòng ban được xem). Ban đầu
              chép từ quyền của chức vụ.
            </Typography>
            <PermissionMatrix value={rows} onChange={setRows} allowedKeys={dept.allowedModules} maxHeight={460} />
          </>
        ) : (
          positionRows && (
            <Box sx={{ mt: 1.5 }}>
              <PermissionMatrix value={positionRows} onChange={() => undefined} allowedKeys={dept.allowedModules} readOnly maxHeight={460} />
            </Box>
          )
        ))}
    </Paper>
  );
};

const AccountTab = ({
  departments,
  positions,
}: {
  departments: AccessDepartment[];
  positions: { _id: string; name: string }[];
}) => {
  const [deptId, setDeptId] = useState<string | null>(departments[0]?._id ?? null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [positionFilter, setPositionFilter] = useState<string>("");
  const dept = departments.find((d) => d._id === deptId) ?? null;

  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ["access-users", deptId],
    queryFn: () => AccessControlService.departmentUsers(deptId!),
    enabled: !!deptId,
  });
  const posName = useMemo(() => Object.fromEntries(positions.map((p) => [p._id, p.name])), [positions]);

  const shown = accounts.filter((a) =>
    positionFilter === "" ? true : positionFilter === "-" ? !a.officialPosition : a.officialPosition === positionFilter,
  );
  const account = accounts.find((a) => a._id === accountId) ?? null;
  // các chức vụ đang có tài khoản trong phòng ban (để lọc)
  const positionOptions = [...new Set(accounts.map((a) => a.officialPosition).filter(Boolean) as string[])];

  const deptItems: NamedItem[] = departments.map((d) => ({ _id: d._id, name: d.name, sub: d.code }));
  const accountItems: NamedItem[] = shown.map((a) => ({
    _id: a._id,
    name: a.fullName || a.username,
    sub: `${a.username}${a.positionName ? ` · ${a.positionName}` : ""} · ${a.officialPosition ? posName[a.officialPosition] ?? "?" : "chưa có chức vụ"}`,
    badge: a.role === "admin" ? "Quản trị" : a.customPermissions ? "Quyền riêng" : undefined,
  }));

  return (
    <Box sx={{ display: "flex", gap: 2, flexDirection: { xs: "column", md: "row" }, alignItems: "stretch" }}>
      <PickList
        items={deptItems}
        selectedId={deptId}
        onSelect={(id) => {
          setDeptId(id);
          setAccountId(null);
          setPositionFilter("");
        }}
        placeholder="Tìm phòng ban…"
      />
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
        <TextField
          select
          size="small"
          value={positionFilter}
          onChange={(e) => setPositionFilter(e.target.value)}
          SelectProps={{ native: true }}
          sx={{ width: { xs: "100%", md: 300 } }}
          inputProps={{ "aria-label": "Lọc theo chức vụ" }}
        >
          <option value="">{`Tất cả chức vụ (${accounts.length})`}</option>
          {positionOptions.map((id) => (
            <option key={id} value={id}>
              {posName[id] ?? id}
            </option>
          ))}
          <option value="-">Chưa có chức vụ</option>
        </TextField>
        {isLoading ? (
          <LinearProgress sx={{ width: 300 }} />
        ) : (
          <PickList items={accountItems} selectedId={accountId} onSelect={setAccountId} placeholder="Tìm tài khoản…" />
        )}
      </Box>
      {!dept || !account ? (
        <Paper variant="outlined" sx={{ flex: 1, minWidth: 0, p: 2 }}>
          <Typography color="text.secondary">
            Chọn phòng ban rồi chọn một tài khoản để xem quyền. Tài khoản cùng chức vụ nhưng cần thao tác khác thì bật{" "}
            <b>Quyền riêng</b> và tick lại.
          </Typography>
        </Paper>
      ) : (
        <AccountDetail
          key={account._id}
          dept={dept}
          account={account}
          positionName={account.officialPosition ? posName[account.officialPosition] ?? null : null}
        />
      )}
    </Box>
  );
};

// ───────────────────────── Tab gốc ─────────────────────────
const AccessControlSettings = () => {
  const [tab, setTab] = useState(0);
  const { data: departments, isLoading: loadingDepts, isError, error } = useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: AccessControlService.overview,
  });
  // Từ 2026-11-30 cấp 2 là CHỨC VỤ (danh mục Chức vụ), không còn là Chức danh
  const { data: positions = [], isLoading: loadingPositions } = useQuery({
    queryKey: ["official-positions"],
    queryFn: () => OfficialPositionService.getAll(),
  });

  if (loadingDepts || loadingPositions) return <LinearProgress />;
  if (isError || !departments)
    return <Alert severity="error">{(error as any)?.response?.data?.message || "Không tải được cấu hình phân quyền"}</Alert>;

  const posList = (positions as any[]).map((p) => ({ _id: p._id as string, name: p.name as string }));

  return (
    <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
      <Typography variant="h6" fontWeight={700}>
        Phân quyền
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Ba cấp: <b>Phòng ban</b> chọn các chức năng (module) được dùng, các chức vụ và Phạm vi dữ liệu; <b>Chức vụ</b> tick Thêm/Xem/Sửa/Xoá cho từng
        chức năng; <b>Tài khoản</b> chỉnh riêng cho người cùng chức vụ nhưng thao tác khác. Cán bộ chọn đơn vị + chức vụ ở Danh mục →
        Cán bộ nhân viên sẽ tự được phân quyền theo đó (quản trị viên luôn toàn quyền).
      </Typography>
      <Tabs value={tab} onChange={(_, v: number) => setTab(v)} sx={{ mb: 2, borderBottom: "1px solid #e5e9f0" }}>
        <Tab label="1. Phòng ban" sx={{ textTransform: "none", fontWeight: 600 }} />
        <Tab label="2. Chức vụ" sx={{ textTransform: "none", fontWeight: 600 }} />
        <Tab label="3. Tài khoản" sx={{ textTransform: "none", fontWeight: 600 }} />
      </Tabs>
      {tab === 0 && <DepartmentTab departments={departments} positions={posList} />}
      {tab === 1 && <PositionTab departments={departments} positions={posList} />}
      {tab === 2 && <AccountTab departments={departments} positions={posList} />}
    </Box>
  );
};

export default AccessControlSettings;
