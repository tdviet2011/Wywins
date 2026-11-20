// Trạng thái ngăn kéo menu trên điện thoại: AppShell giữ, nút ☰ ở thanh trên (PageFrame) mở/đóng, Sidebar đọc để hiện.
import { createContext, useContext } from 'react';

export interface Drawer { open: boolean; setOpen: (v: boolean) => void }
export const DrawerContext = createContext<Drawer>({ open: false, setOpen: () => undefined });
export const useDrawer = () => useContext(DrawerContext);
