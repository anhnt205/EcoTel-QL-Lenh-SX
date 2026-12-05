import api from "../config/api.config";
import { OfficialPosition } from "../types";

const OfficialPositionService = {
    getAll: async (params?: Record<string, any>): Promise<OfficialPosition[]> => {
        const res = await api.get('/official-positions', { params });
        return res.data.data
    },
    create: async (data: Partial<OfficialPosition>): Promise<any> => {
        const res = await api.post('/official-positions', data);
        return res.data
    },
    update: async (data: Partial<OfficialPosition>): Promise<any> => {
        const res = await api.put(`/official-positions/${data?._id}`, data);
        return res.data
    },
    delete: async (ids: string[]): Promise<any> => {
        const res = await api.delete(`/official-positions`, { data: { ids } });
        return res.data.message
    },
    importFile: async (
        formData: FormData,
        onProgress?: (percent: number) => void
    ) => {
        const res = await api.post("/official-positions/importFile", formData, {
            headers: { "Content-Type": "multipart/form-data" },
            onUploadProgress: (e) => {
                if (!onProgress) return;
                const total = e.total ?? 1;
                onProgress(Math.round((e.loaded * 100) / total));
            },
        });
        return res.data.message
    },
    exportFile: async () => {
        const res = await api.post('/official-positions/exportFile', {}, {
            responseType: 'blob',
        });
        const blob = new Blob([res.data], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `danh_sach_chuc_vu.xlsx`);
        document.body.appendChild(link);
        link.click();
        link.parentNode?.removeChild(link);
        window.URL.revokeObjectURL(url);
    }
};

export default OfficialPositionService;
