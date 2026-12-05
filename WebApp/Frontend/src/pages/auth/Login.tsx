import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Box,
    Button,
    TextField,
    Typography,
    Container,
    Paper,
    IconButton,
    InputAdornment,
    useTheme,
} from '@mui/material';
import { darken } from '@mui/material/styles';
import { VisibilityOff, Visibility } from '@mui/icons-material';
import { useFormik } from 'formik';
import * as yup from 'yup';
import { useMutation } from '@tanstack/react-query';
import api from '../../config/api.config';
import { useAtom } from 'jotai';
import { userAtom } from '../../atoms/userAtoms';
import { showErrorAlert } from '../../components/Alert';
import { canUseWeb } from '../../permissions/access';
import { LEGACY_BACKEND } from '../../config/features';
import { useBranding } from '../../branding/BrandingProvider';

// Backend cũ (VITE_LEGACY_BACKEND): công nhân không vào web — giữ đúng thông báo của bản cũ (không nhắc "Phần mềm Thống kê")
const NO_WEB_ACCESS = LEGACY_BACKEND
    ? 'Bạn không có quyền truy cập hệ thống.'
    : 'Tài khoản nhân viên chưa được bật "Phần mềm Thống kê" — liên hệ quản trị để bật.';

const loginValidationSchema = yup.object({
    username: yup.string().required('Vui lòng nhập tên đăng nhập'),
    password: yup.string().required('Vui lòng nhập mật khẩu'),
});


const Login = () => {
    const navigate = useNavigate();
    const [, setUser] = useAtom(userAtom)
    const [showPassword, setShowPassword] = useState(false);
    // Logo, tên phần mềm, màu chủ đạo lấy từ Hệ thống > Cấu hình giao diện
    const theme = useTheme();
    const branding = useBranding();

    const handleTogglePassword = () => {
        setShowPassword((prev) => !prev);
    };
    const loginMutation = useMutation({
        mutationFn: (credentials: { username: string; password: string }) =>
            api.post('/auth/login', credentials).then(res => res.data),
        onSuccess: (data) => {
            if (!canUseWeb(data.data.user)) {
                showErrorAlert(NO_WEB_ACCESS);
                return;
            }
            localStorage.setItem('token', data.data.token);
            setUser(data.data.user)
            navigate('/');
        },
        onError: (error: any) => {
            showErrorAlert(error.response.data.message || error.message || 'Đăng nhập thất bại')
        }
    });

    // Đăng nhập một lần từ Portal: Portal mở phần mềm với `?code=<mã dùng 1 lần>`. Đổi mã lấy phiên Điều phối (backend: POST
    // /auth/portal/exchange-code). Mã chỉ dùng được 1 lần nên phải chặn gọi lặp (React StrictMode chạy effect 2 lần ở dev).
    const portalCodeHandled = useRef(false);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const code = params.get('code');
        if (!code || portalCodeHandled.current) return;
        portalCodeHandled.current = true;
        params.delete('code');
        const rest = params.toString();
        window.history.replaceState({}, '', window.location.pathname + (rest ? `?${rest}` : ''));
        api.post('/auth/portal/exchange-code', { code })
            .then(res => {
                const data = res.data;
                if (!canUseWeb(data.data.user)) {
                    showErrorAlert(NO_WEB_ACCESS);
                    return;
                }
                localStorage.setItem('token', data.data.token);
                setUser(data.data.user);
                navigate('/');
            })
            .catch((error: any) => {
                showErrorAlert(error?.response?.data?.message || error?.message || 'Đăng nhập qua Portal thất bại');
            });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const loginFormik = useFormik({
        initialValues: {
            username: '',
            password: '',
        },
        validationSchema: loginValidationSchema,
        onSubmit: (values) => {
            loginMutation.mutate(values);
        },
    });

    return (
        <Box
            sx={{
                backgroundImage: 'url("/image/background.png")',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat',
                display: 'flex',
                flexDirection: 'column', // Ensures children stack vertically (title then content)
                // alignItems: 'center', // This is still good for overall horizontal centering
                justifyContent: 'flex-start', // Start content from the top
                minHeight: '100vh',
            }}
        >
            <Box
                sx={{
                    // màu xanh giống ảnh; đã chọn màu chủ đạo riêng thì dùng màu đó (làm đậm nhẹ)
                    background: branding.hasCustomColor ? darken(theme.palette.primary.main, 0.1) : "#035bb4ff",
                    color: "white",
                    py: 2,
                    px: 3,
                }}
            >
                <Box display="flex" justifyContent='center' alignItems={'center'} gap={2}>
                    <Box>
                        <Typography variant="h6" sx={{
                            fontWeight: "bold",
                             fontSize: {
                                xl: 48,
                                lg: 28,
                                md: 24,
                                sm: 20,
                                xs: 14
                            },
                        }} textAlign={'center'}>{branding.loginTitle}</Typography>
                    </Box>
                </Box>
            </Box>

            {/* New wrapper Box for vertical centering the login form */}
            < Box
                sx={{
                    flexGrow: 1, // Allows this Box to consume the remaining vertical space
                    display: 'flex',
                    alignItems: 'center', // Centers the child (Container maxWidth="xs") vertically
                    justifyContent: 'center', // Centers the child (Container maxWidth="xs") horizontally
                    p: 2, // Optional: padding for a little space around the login form
                }}
            >
                {/* The login form container (maxWidth="xs") is now the element being centered */}
                < Container component="main" maxWidth="xs" >
                    <Box
                        sx={{
                            // Removed marginTop: 4 (no longer needed for vertical centering)
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                        }}
                    >
                        <Paper elevation={3} sx={{ p: 4, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                            <img src={branding.logoUrl} alt="logo" style={{ width: 150, height: 150, objectFit: 'contain' }} />
                            <Typography component="h1" variant="h5" align="center" gutterBottom>
                                Đăng nhập
                            </Typography>
                            <Box component="form" onSubmit={loginFormik.handleSubmit} sx={{ mt: 1 }}>
                                <TextField
                                    margin="normal"
                                    fullWidth
                                    id="username"
                                    name="username"
                                    label="Tên đăng nhập"
                                    value={loginFormik.values.username}
                                    onChange={loginFormik.handleChange}
                                    error={loginFormik.touched.username && Boolean(loginFormik.errors.username)}
                                    helperText={loginFormik.touched.username && loginFormik.errors.username}
                                />
                                <TextField
                                    margin="normal"
                                    fullWidth
                                    id="password"
                                    name="password"
                                    label="Mật khẩu"
                                    type={showPassword ? 'text' : 'password'}
                                    InputProps={{
                                        endAdornment: (
                                            <InputAdornment position="end">
                                                <IconButton onClick={handleTogglePassword} edge="end">
                                                    {showPassword ? <Visibility /> : <VisibilityOff />}
                                                </IconButton>
                                            </InputAdornment>
                                        )
                                    }}
                                    value={loginFormik.values.password}
                                    onChange={loginFormik.handleChange}
                                    error={loginFormik.touched.password && Boolean(loginFormik.errors.password)}
                                    helperText={loginFormik.touched.password && loginFormik.errors.password}
                                />
                                <Button
                                    type="submit"
                                    fullWidth
                                    variant="contained"
                                    sx={{ mt: 3, mb: 2 }}
                                    disabled={loginMutation.isPending}
                                >
                                    {loginMutation.isPending ? 'Đang đăng nhập...' : 'Đăng nhập'}
                                </Button>
                            </Box>
                        </Paper>
                    </Box>
                </Container >
            </Box >
            <Typography alignSelf={"flex-start"} padding={2} color="white">quanlyvadieuphoimaymocthietbi-Version: release_2.0.2</Typography>
        </Box >
    );
};

export default Login; 