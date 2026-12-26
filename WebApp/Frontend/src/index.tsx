import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import AutoLoginGate from './components/AutoLoginGate';
import reportWebVitals from './reportWebVitals';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
// './fixLeafletIcon' (kéo cả leaflet + markercluster ~160 KB gzip) do chính các trang có bản đồ (Locations/Machine/Vehicles) tự import, không nạp ở gói khởi động
import './styles/calendar-design.css';
import './styles/excel-filter.css';
import { installGridKeyboard } from './lib/gridKeyboard';
import BrandingProvider from './branding/BrandingProvider';
import { installClientErrorReporter } from './utils/clientErrorReporter';
import { installChunkReload } from './utils/chunkReload';
import { installPwaPromptCapture } from './utils/pwaInstall';

installClientErrorReporter(); // lỗi JS của trình duyệt -> log máy chủ [WEB-ERR]
installChunkReload(); // sau triển khai: tab cũ không tải được file giao diện cũ -> tự tải lại trang 1 lần (đăng ký SAU để lỗi vẫn kịp gửi log)
installGridKeyboard();
installPwaPromptCapture(); // bắt sự kiện cài ứng dụng sớm để nút cài đặt cạnh chuông dùng được

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
const queryClient = new QueryClient();

// BrandingProvider vừa lấy cấu hình giao diện (logo, tên, màu chủ đạo) vừa dựng theme MUI + antd,
// nên phải nằm TRONG QueryClientProvider (trước đây ThemeProvider/ConfigProvider là theme cố định).
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrandingProvider>
        {/* mở từ menu phần mềm Điều phối (?tudong=1): đăng nhập xong mới dựng ứng dụng */}
        <AutoLoginGate>
          <App />
        </AutoLoginGate>
      </BrandingProvider>
    </QueryClientProvider>
  </React.StrictMode>
);

reportWebVitals();
