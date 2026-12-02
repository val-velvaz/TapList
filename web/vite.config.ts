import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { searchForWorkspaceRoot } from 'vite';
import { defineConfig } from 'vitest/config';

// La regla del UID es la misma que usa la API (src/utils/uid.ts, sin
// dependencias): la web la importa en lugar de copiarla.
const UID_COMPARTIDO = fileURLToPath(new URL('../src/utils/uid.ts', import.meta.url));

// La cookie de sesión es httpOnly y SameSite=Strict, así que la web tiene que
// estar en el mismo origen que la API. En desarrollo, Vite reenvía /api al
// servidor de la API; en producción, Express sirve la web y la API juntas.
const API_DESARROLLO = process.env.TAPLIST_API_URL ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@compartido/uid': UID_COMPARTIDO },
  },
  server: {
    port: 5173,
    // Fuera de web/, el servidor de desarrollo solo puede leer ese archivo.
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), UID_COMPARTIDO] },
    proxy: {
      '/api': { target: API_DESARROLLO, changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/pruebas/preparar.ts'],
    restoreMocks: true,
  },
});
