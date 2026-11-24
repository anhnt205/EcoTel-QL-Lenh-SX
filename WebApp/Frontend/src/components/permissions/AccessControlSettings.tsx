import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import AccessControlService, { AccessDepartment } from "../../services/accessControlService";
import PositionService from "../../services/positionService";
import { PermRow } from "../../permissions/access";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "../Alert";
import ModuleChecklist from "./ModuleChecklist";
import PermissionMatrix from "./PermissionMatrix";

// Cài đặt hệ thống -> Phân quyền (chỉ admin). Hai cấp:
//   Tab "Phòng ban": chọn các chức năng (menu) phòng ban được xem + chọn các chức danh thuộc phòng ban (chọn nhiều).
//   Tab "Chức danh":   chọn một chức danh -> hiện các phòng ban đã chọn chức danh đó, mỗi phòng ban một bảng tick
//                    Thêm / Xem / Sửa / Xoá theo từng chức năng của phòng ban.
// Cán bộ chọn phòng ban + chức danh khi tạo tài khoản sẽ tự ăn theo quyền của cặp (phòng ban, chức danh) đó.

const OVERVIEW_KEY = ["access-overview"];

interface NamedItem {
  _id: string;
  name: string;
  sub?: string;
  badge?: string;
}

/** Cột trái: danh sách có ô tìm kiếm để chọn phòng ban / chức danh. */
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

  // nạp lại bản nháp khi đổi phòng ban hoặc sau khi lưu (dữ liệu máy chủ đổi)
  const serverKey = dept ? JSON.stringify([dept._id, dept.allowedModules, dept.positions.map((p) => p.position)]) : "";
  useEffect(() => {
    if (!dept) return;
    setModules(dept.allowedModules);
    setPositionIds(dept.positions.map((p) => p.position));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);

  const dirty =
    !!dept &&
    (!sameModules(modules, dept.allowedModules) || !sameSet(positionIds, dept.positions.map((p) => p.position)));

  const save = useMutation({
    mutationFn: () => AccessControlService.saveDepartment(dept!._id, { allowedModules: modules, positionIds }),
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
        `Bỏ ${removed} chức danh đã được phân quyền khỏi phòng ban "${dept.name}"? Quyền đã tick của các chức danh này ở phòng ban này sẽ mất.`,
      );
      if (!r.isConfirmed) return;
    }
    save.mutate();
  };

  const posById = useMemo(() => Object.fromEntries(positions.map((p) => [p._id, p])), [positions]);
  const selectedPositions = positionIds.map((id) => posById[id]).filter(Boolean);
  const unconfigured = dept ? dept.positions.filter((p) => positionIds.includes(p.position) && !p.configured).length : 0;

  const items: NamedItem[] = departments.map((d) => ({
    _id: d._id,
    name: d.name,
    sub: d.code,
    badge: d.positions.length ? `${d.positions.length} chức danh` : undefined,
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
              <Button variant="contained" disabled={!dirty || save.isPending} onClick={confirmSave}>
                Lưu phòng ban
              </Button>
            </Box>

            <Typography fontWeight={700} sx={{ mt: 2 }}>
              1. Chức năng phòng ban được xem
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Chính là các mục menu mà người thuộc phòng ban nhìn thấy và thao tác được.
            </Typography>
            <ModuleChecklist value={modules} onChange={setModules} />

            <Typography fontWeight={700} sx={{ mt: 3, mb: 1 }}>
              2. Chức danh thuộc phòng ban
            </Typography>
            <Autocomplete
              multiple
              disableCloseOnSelect
              options={positions}
              value={selectedPositions}
              getOptionLabel={(o) => o.name}
              isOptionEqualToValue={(a, b) => a._id === b._id}
              onChange={(_, v) => setPositionIds(v.map((x) => x._id))}
              noOptionsText="Chưa có chức danh nào — tạo ở Danh mục → Chức danh"
              renderInput={(params) => <TextField {...params} size="small" placeholder="Chọn các chức danh (chọn nhiều)" />}
            />
            {unconfigured > 0 && (
              <Alert severity="info" sx={{ mt: 1.5 }}>
                {unconfigured} chức danh đã chọn nhưng chưa tick quyền — sang tab <b>Chức danh</b> để chỉnh Thêm/Xem/Sửa/Xoá.
                Trong lúc đó cán bộ ở chức danh này vẫn theo quyền vai trò cũ.
              </Alert>
            )}
          </>
        )}
      </Paper>
    </Box>
  );
};

// ───────────────────────── Tab 2: Chức danh ─────────────────────────
/** Một phòng ban của chức danh: bảng tick C/R/U/D theo các chức năng phòng ban được xem. */
const PositionInDepartment = ({ dept, positionId, positionName }: { dept: AccessDepartment; positionId: string; positionName: string }) => {
  const queryClient = useQueryClient();
  const grant = dept.positions.find((p) => p.position === positionId)!;
  const [rows, setRows] = useState<PermRow[]>(grant.permissions ?? []);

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
  const items: NamedItem[] = positions.map((p) => {
    const n = deptsOf(p._id).length;
    return { _id: p._id, name: p.name, badge: n ? `${n} phòng ban` : undefined };
  });
  const mine = position ? deptsOf(position._id) : [];

  return (
    <Box sx={{ display: "flex", gap: 2, flexDirection: { xs: "column", md: "row" }, alignItems: "stretch" }}>
      <PickList items={items} selectedId={selectedId} onSelect={setSelectedId} placeholder="Tìm chức danh…" />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {!position ? (
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography color="text.secondary">Chưa có chức danh nào. Hãy tạo ở Danh mục → Chức danh.</Typography>
          </Paper>
        ) : (
          <>
            <Typography variant="h6" fontWeight={700} sx={{ mb: 1 }}>
              {position.name}
            </Typography>
            {mine.length === 0 ? (
              <Alert severity="info">
                Chức danh này chưa được phòng ban nào chọn. Sang tab <b>Phòng ban</b>, chọn phòng ban rồi thêm chức danh này vào
                danh sách chức danh của phòng ban.
              </Alert>
            ) : (
              <>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                  Chức danh này đang được {mine.length} phòng ban chọn. Mỗi phòng ban tick quyền riêng; chỉ hiện các chức năng phòng
                  ban đó được xem.
                </Typography>
                {mine.map((d) => (
                  <PositionInDepartment key={d._id} dept={d} positionId={position._id} positionName={position.name} />
                ))}
              </>
            )}
          </>
        )}
      </Box>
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
  const { data: positions = [], isLoading: loadingPositions } = useQuery({
    queryKey: ["positions", ""],
    queryFn: () => PositionService.getAll({}),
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
        Hai cấp: <b>Phòng ban</b> chọn chức năng được xem và các chức danh; <b>Chức danh</b> tick Thêm/Xem/Sửa/Xoá cho từng chức
        năng. Cán bộ chọn phòng ban + chức danh khi tạo tài khoản sẽ tự được phân quyền theo đó (quản trị viên luôn toàn quyền).
      </Typography>
      <Tabs value={tab} onChange={(_, v: number) => setTab(v)} sx={{ mb: 2, borderBottom: "1px solid #e5e9f0" }}>
        <Tab label="Phòng ban" sx={{ textTransform: "none", fontWeight: 600 }} />
        <Tab label="Chức danh" sx={{ textTransform: "none", fontWeight: 600 }} />
      </Tabs>
      {tab === 0 && <DepartmentTab departments={departments} positions={posList} />}
      {tab === 1 && <PositionTab departments={departments} positions={posList} />}
    </Box>
  );
};

export default AccessControlSettings;
