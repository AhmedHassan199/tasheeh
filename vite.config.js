import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { assertRegistrationTarget } from './scripts/registration-target.mjs';

export default defineConfig(({ command, mode }) => {
  // WEB-REG-FIX: بناء الإنتاج يفشل صراحةً إن غابت وجهة إرسال الاستمارة،
  // بدل نشر استمارة لا تصل طلباتها لأي مكان.
  if (command === 'build' && mode === 'production') {
    assertRegistrationTarget(loadEnv(mode, process.cwd(), 'VITE_'));
  }

  return {
    plugins: [react()],
    server: {
      port: 5173,
      open: true,
    },
  };
});
